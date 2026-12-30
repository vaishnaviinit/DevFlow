import type { Server, Socket } from "socket.io";
import { z, ZodError } from "zod";
import { prisma } from "../../config/prisma";
import { AppError } from "../../utils/app-error";
import { userRoom } from "../../realtime/rooms";
import { loadMembership } from "../workspace/workspace.service";
import * as chatService from "./chat.service";
import { accessChat, audience } from "./channel.service";
import {
  sendSchema,
  editSchema,
  deleteSchema,
  typingSchema,
  presenceSchema,
} from "./chat.validation";

// Live chat events.

// Sends to the people who are members right now. We read this from the
// database each time, so a removed person can never receive a new message.
const memberRooms = async (workspaceId: string) => {
  const members = await prisma.workspaceMember.findMany({
    where: { workspaceId },
    select: { userId: true },
  });
  return members.map((m) => userRoom(m.userId));
};

const toMembers = async (io: Server, workspaceId: string, event: string, data: unknown) => {
  const rooms = await memberRooms(workspaceId);
  if (rooms.length > 0) io.to(rooms).emit(event, data);
};

// only the people who may see this chat
const toChat = async (
  io: Server,
  message: { workspaceId: string; channelId: string | null },
  event: string
) => {
  const rooms = (await audience(message.workspaceId, message.channelId)).map(userRoom);
  if (rooms.length > 0) io.to(rooms).emit(event, message);
};

// at most 10 messages in 10 seconds for one person
const recent = new Map<string, number[]>();
const tooFast = (userId: string) => {
  const now = Date.now();
  const times = (recent.get(userId) ?? []).filter((t) => now - t < 10_000);
  times.push(now);
  recent.set(userId, times);
  return times.length > 10;
};

// who of this workspace has at least one tab open
export const onlineMembers = async (io: Server, workspaceId: string) => {
  const rooms = await memberRooms(workspaceId);
  const online = rooms.filter((room) => io.sockets.adapter.rooms.has(room));
  return online.map((room) => room.replace("user:", ""));
};

// tells every workspace of this user that they came or went
export const announcePresence = async (io: Server, userId: string) => {
  const memberships = await prisma.workspaceMember.findMany({ where: { userId } });
  for (const { workspaceId } of memberships) {
    const userIds = await onlineMembers(io, workspaceId);
    await toMembers(io, workspaceId, "presence", { workspaceId, userIds });
  }
};

export const registerChatHandlers = (io: Server, socket: Socket) => {
  const userId: string = socket.data.userId;

  // Checks the data, runs the handler, and always answers the browser
  // with { ok: true, data } or { ok: false, message }.
  const on = <T extends z.ZodType>(
    event: string,
    schema: T,
    handler: (input: z.output<T>) => Promise<unknown>
  ) => {
    socket.on(event, async (payload: unknown, ack: unknown) => {
      const reply = typeof ack === "function" ? ack : () => {};
      try {
        reply({ ok: true, data: await handler(schema.parse(payload)) });
      } catch (error) {
        if (error instanceof ZodError) return reply({ ok: false, message: error.issues[0].message });
        if (error instanceof AppError) return reply({ ok: false, message: error.message });
        console.error(`Chat event ${event} failed:`, error);
        reply({ ok: false, message: "Something went wrong" });
      }
    });
  };

  on("chat:send", sendSchema, async (input) => {
    if (tooFast(userId)) throw new AppError("You are sending too fast, wait a moment", 429);
    const message = await chatService.createMessage(userId, input);
    await toChat(io, message, "chat:message");
    return message;
  });

  on("chat:edit", editSchema, async ({ messageId, body }) => {
    const message = await chatService.editMessage(userId, messageId, body);
    await toChat(io, message, "chat:updated");
    return message;
  });

  on("chat:delete", deleteSchema, async ({ messageId }) => {
    const message = await chatService.deleteMessage(userId, messageId);
    await toChat(io, message, "chat:updated");
    return message;
  });

  // "... is typing". Nothing is saved.
  let lastTyping = 0;
  on("chat:typing", typingSchema, async ({ workspaceId, channelId, isTyping }) => {
    // ignore floods, but always let "stopped typing" through
    if (isTyping && Date.now() - lastTyping < 1000) return;
    lastTyping = isTyping ? Date.now() : 0;
    await accessChat(workspaceId, userId, channelId);
    const rooms = (await audience(workspaceId, channelId)).map(userRoom);
    socket
      .to(rooms)
      .except(userRoom(userId))
      .emit("chat:typing", { workspaceId, channelId, userId, isTyping });
  });

  on("presence:get", presenceSchema, async ({ workspaceId }) => {
    await loadMembership(workspaceId, userId);
    return { userIds: await onlineMembers(io, workspaceId) };
  });
};
