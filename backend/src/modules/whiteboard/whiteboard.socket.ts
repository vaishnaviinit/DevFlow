import type { Server, Socket } from "socket.io";
import { z, ZodError } from "zod";
import { prisma } from "../../config/prisma";
import { AppError, Forbidden } from "../../utils/app-error";
import * as boardService from "./whiteboard.service";
import {
  joinSchema,
  opsSchema,
  previewSchema,
  cursorSchema,
  selectionSchema,
} from "./whiteboard.validation";

// Live drawing. Everyone who has a board open is in that board's "room".
// A removed member is taken out of the room by notifyWorkspace().

export const boardRoom = (boardId: string) => `board:${boardId}`;

// who has the board open (one entry per tab)
const announceUsers = async (io: Server, boardId: string) => {
  const sockets = await io.in(boardRoom(boardId)).fetchSockets();
  io.to(boardRoom(boardId)).emit("board:users", {
    boardId,
    users: sockets.map((s) => ({ socketId: s.id, userId: s.data.userId, name: s.data.name, avatar: s.data.avatar })),
  });
};

export const registerBoardHandlers = (io: Server, socket: Socket) => {
  const userId: string = socket.data.userId;

  // same pattern as chat: check the data, run, answer
  const on = <T extends z.ZodType>(
    event: string,
    schema: T,
    handler: (input: z.output<T>) => Promise<unknown> | unknown
  ) => {
    socket.on(event, async (payload: unknown, ack: unknown) => {
      const reply = typeof ack === "function" ? ack : () => {};
      try {
        reply({ ok: true, data: await handler(schema.parse(payload)) });
      } catch (error) {
        if (error instanceof ZodError) return reply({ ok: false, message: "That change is not valid" });
        if (error instanceof AppError) return reply({ ok: false, message: error.message });
        console.error(`Board event ${event} failed:`, error);
        reply({ ok: false, message: "Something went wrong" });
      }
    });
  };

  // only for a board you have joined and are still in
  const joined = (boardId: string) => socket.rooms.has(boardRoom(boardId));
  const others = (boardId: string) => socket.to(boardRoom(boardId));

  const leave = async () => {
    const current: string | undefined = socket.data.board?.id;
    if (!current) return;
    socket.data.board = undefined;
    await socket.leave(boardRoom(current));
    await announceUsers(io, current);
  };

  on("board:join", joinSchema, async ({ boardId }) => {
    const board = await boardService.openBoard(boardId, userId);
    await leave(); // one board per tab

    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true, avatar: true } });
    socket.data.name = user.name;
    socket.data.avatar = user.avatar;
    socket.data.board = { id: boardId, workspaceId: board.workspaceId, canEdit: board.canEdit };
    await socket.join(boardRoom(boardId));
    await announceUsers(io, boardId);
    return { board, elements: await boardService.getElements(boardId) };
  });

  on("board:leave", z.object({}), leave);

  on("board:ops", opsSchema, async ({ boardId, elements }) => {
    const board = await boardService.openBoard(boardId, userId);
    if (!board.canEdit) throw Forbidden("You can only view this board");
    const result = await boardService.saveElements(board.workspaceId, boardId, userId, elements);
    if (result.accepted.length > 0) {
      others(boardId).emit("board:ops", { boardId, elements: result.accepted });
    }
    return { current: result.current };
  });

  // not saved: the shape while someone is still dragging it
  on("board:preview", previewSchema, ({ boardId, elements }) => {
    if (joined(boardId) && socket.data.board?.canEdit) others(boardId).volatile.emit("board:preview", { boardId, socketId: socket.id, elements });
  });

  on("board:cursor", cursorSchema, ({ boardId, x, y }) => {
    if (joined(boardId)) others(boardId).volatile.emit("board:cursor", { boardId, socketId: socket.id, x, y });
  });

  on("board:selection", selectionSchema, ({ boardId, ids }) => {
    if (joined(boardId)) others(boardId).emit("board:selection", { boardId, socketId: socket.id, ids });
  });

  socket.on("disconnect", () => {
    const current: string | undefined = socket.data.board?.id;
    if (current) announceUsers(io, current).catch((error) => console.error(error));
  });
};
