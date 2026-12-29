import type { Server } from "socket.io";
import { userRoom } from "./rooms";

// Lets any module send a small signal to one user, without importing the
// whole socket server (which would make files import each other in a circle).

let io: Server | null = null;

export const setIo = (server: Server) => {
  io = server;
};

export const sendToUser = (userId: string, event: string, data?: unknown) => {
  io?.to(userRoom(userId)).emit(event, data);
};

// everyone who has this board open
export const sendToBoard = (boardId: string, event: string, data: unknown) => {
  io?.to(`board:${boardId}`).emit(event, data);
};
