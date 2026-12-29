import { Prisma, WorkspaceRole } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { BadRequest, Forbidden, NotFound } from "../../utils/app-error";
import { loadMembership } from "../workspace/workspace.service";
import { removeNotifications } from "../notification/notification.service";
import type { BoardElementInput } from "./whiteboard.validation";

const MAX_ELEMENTS = 5000;

const boardSelect = {
  id: true,
  workspaceId: true,
  title: true,
  createdBy: true,
  viewOnlyIds: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.WhiteboardSelect;

export const listBoards = (workspaceId: string) =>
  prisma.whiteboard.findMany({
    where: { workspaceId, deletedAt: null },
    select: boardSelect,
    orderBy: { updatedAt: "desc" },
  });

export const createBoard = (workspaceId: string, createdBy: string, title: string) =>
  prisma.whiteboard.create({ data: { workspaceId, createdBy, title }, select: boardSelect });

// the board, but only if it belongs to this workspace
const findInWorkspace = async (workspaceId: string, boardId: string) => {
  const board = await prisma.whiteboard.findFirst({
    where: { id: boardId, workspaceId, deletedAt: null },
    select: boardSelect,
  });
  if (!board) throw NotFound("Board not found");
  return board;
};

// The maker, the owner and admins decide who may draw, and can always draw.
export const managesBoard = (board: { createdBy: string }, userId: string, role: WorkspaceRole) =>
  role !== "MEMBER" || board.createdBy === userId;

export const canEdit = (
  board: { createdBy: string; viewOnlyIds: string[] },
  userId: string,
  role: WorkspaceRole
) => managesBoard(board, userId, role) || !board.viewOnlyIds.includes(userId);

const ensureCanEdit = (...args: Parameters<typeof canEdit>) => {
  if (!canEdit(...args)) throw Forbidden("You can only view this board");
};

export const setViewOnly = async (
  workspaceId: string,
  boardId: string,
  userId: string,
  role: WorkspaceRole,
  viewOnlyIds: string[]
) => {
  const board = await findInWorkspace(workspaceId, boardId);
  if (!managesBoard(board, userId, role)) {
    throw Forbidden("Only the creator, an admin or the owner can change who may draw");
  }
  // keep only real members who can be limited
  const members = await prisma.workspaceMember.findMany({
    where: { workspaceId, userId: { in: viewOnlyIds }, role: "MEMBER" },
    select: { userId: true },
  });
  return prisma.whiteboard.update({
    where: { id: boardId },
    data: { viewOnlyIds: members.map((m) => m.userId).filter((id) => id !== board.createdBy) },
    select: boardSelect,
  });
};

export const renameBoard = async (
  workspaceId: string,
  boardId: string,
  title: string,
  userId: string,
  role: WorkspaceRole
) => {
  ensureCanEdit(await findInWorkspace(workspaceId, boardId), userId, role);
  return prisma.whiteboard.update({ where: { id: boardId }, data: { title }, select: boardSelect });
};

// Everyone can draw, but only the maker, owner or admin can delete a board.
export const deleteBoard = async (
  workspaceId: string,
  boardId: string,
  userId: string,
  role: WorkspaceRole
) => {
  const board = await findInWorkspace(workspaceId, boardId);
  if (role === "MEMBER" && board.createdBy !== userId) {
    throw Forbidden("Only the creator, an admin or the owner can delete this board");
  }
  await prisma.whiteboard.update({ where: { id: boardId }, data: { deletedAt: new Date() } });
  await removeNotifications({ boardId });
  return { id: boardId };
};

// Socket events only give a board id, so we find its workspace and check you.
export const openBoard = async (boardId: string, userId: string) => {
  const board = await prisma.whiteboard.findFirst({
    where: { id: boardId, deletedAt: null },
    select: boardSelect,
  });
  if (!board) throw NotFound("Board not found");
  const { membership } = await loadMembership(board.workspaceId, userId);
  return {
    ...board,
    canEdit: canEdit(board, userId, membership.role),
    manages: managesBoard(board, userId, membership.role),
  };
};

export const getElements = (boardId: string) =>
  prisma.boardElement.findMany({
    where: { boardId },
    select: { id: true, data: true, version: true, deleted: true },
  });

// Saves changes. A change is accepted only if its version is newer than what
// we have. If two people change the same thing, one wins, and the other gets
// our copy back so both screens end up the same.
export const saveElements = async (
  workspaceId: string,
  boardId: string,
  userId: string,
  elements: BoardElementInput[]
) => {
  const accepted: BoardElementInput[] = [];
  const rejected: string[] = [];

  let total = await prisma.boardElement.count({ where: { boardId } });

  for (const element of elements) {
    const { id, version, deleted, data } = element;
    // the "version less than" check and the write happen in one step
    const updated = await prisma.boardElement.updateMany({
      where: { boardId, id, version: { lt: version } },
      data: { version, deleted, data },
    });
    if (updated.count > 0) {
      accepted.push(element);
      continue;
    }

    if (total >= MAX_ELEMENTS) throw BadRequest("This board is full");
    const created = await prisma.boardElement.createMany({
      data: [{ boardId, id, version, deleted, data }],
      skipDuplicates: true,
    });
    if (created.count > 0) {
      total += 1;
      accepted.push(element);
    } else {
      rejected.push(id);
    }
  }

  // a picture placed on the board can now be seen by the whole workspace
  const fileIds = accepted.flatMap((e) => (e.data.fileId ? [e.data.fileId] : []));
  if (fileIds.length > 0) {
    await prisma.attachment.updateMany({
      where: { id: { in: fileIds }, workspaceId, uploaderId: userId, messageId: null, boardId: null, directMessageId: null },
      data: { boardId },
    });
  }

  if (accepted.length > 0) {
    await prisma.whiteboard.update({ where: { id: boardId }, data: { updatedAt: new Date() } });
  }

  const current = rejected.length
    ? await prisma.boardElement.findMany({
        where: { boardId, id: { in: rejected } },
        select: { id: true, data: true, version: true, deleted: true },
      })
    : [];

  return { accepted, current };
};
