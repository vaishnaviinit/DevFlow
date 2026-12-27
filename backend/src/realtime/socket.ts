import type { Server as HttpServer } from "http";
import jwt from "jsonwebtoken";
import { Server } from "socket.io";
import { env } from "../config/env";
import { prisma } from "../config/prisma";
import { verifyAccessToken } from "../utils/jwt";

// Live updates. The server only says "something changed in this workspace".
// The website then loads the data again with the normal API, so the usual
// permission checks still apply and no task data travels over the socket.
//
// Note: this works for one backend server. With more than one we would need
// the Redis adapter.

let io: Server | null = null;

const userRoom = (userId: string) => `user:${userId}`;
const workspaceRoom = (workspaceId: string) => `workspace:${workspaceId}`;

export const startRealtime = (server: HttpServer) => {
  io = new Server(server, { cors: { origin: env.corsOrigins } });

  // only logged in users may connect
  io.use((socket, next) => {
    try {
      const token = String(socket.handshake.auth.token ?? "");
      socket.data.userId = verifyAccessToken(token).sub;
      socket.data.expiresAt = (jwt.decode(token) as { exp: number }).exp * 1000;
      next();
    } catch {
      next(new Error("unauthorized"));
    }
  });

  io.on("connection", async (socket) => {
    const userId: string = socket.data.userId;

    // cut the connection when the token ends, the website connects again
    // with a new one
    const timer = setTimeout(() => socket.disconnect(true), socket.data.expiresAt - Date.now());
    socket.on("disconnect", () => clearTimeout(timer));

    // the server decides the rooms, the browser cannot ask to join one
    const memberships = await prisma.workspaceMember.findMany({ where: { userId } });
    socket.join([userRoom(userId), ...memberships.map((m) => workspaceRoom(m.workspaceId))]);
  });
};

// Tells everyone in a workspace that something changed.
export const notifyWorkspace = async (workspaceId: string) => {
  if (!io) return;
  const members = await prisma.workspaceMember.findMany({
    where: { workspaceId },
    select: { userId: true },
  });
  const memberIds = new Set(members.map((m) => m.userId));
  const room = workspaceRoom(workspaceId);

  // someone who just joined is not in the room yet
  if (memberIds.size > 0) {
    io.in([...memberIds].map(userRoom)).socketsJoin(room);
  }

  // someone who was just removed still gets this one message, so their screen
  // updates, and then we take them out of the room
  io.to(room).emit("changed", { workspaceId });

  for (const socket of await io.in(room).fetchSockets()) {
    if (!memberIds.has(socket.data.userId)) socket.leave(room);
  }
};
