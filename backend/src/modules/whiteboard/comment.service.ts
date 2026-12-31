import { Prisma, WorkspaceRole } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { BadRequest, Forbidden, NotFound } from "../../utils/app-error";
import { sendToBoard } from "../../realtime/emit";
import { notifyCommentMentions, removeNotifications } from "../notification/notification.service";
import { managesBoard } from "./whiteboard.service";
import type { CommentInput } from "./whiteboard.validation";

// Comments on a board. Every member may comment, also people who can only
// view: a comment does not change the drawing.

const MAX_COMMENTS = 2000; // per board

const select = {
  id: true,
  parentId: true,
  body: true,
  x: true,
  y: true,
  elementId: true,
  dx: true,
  dy: true,
  createdAt: true,
  editedAt: true,
  resolvedAt: true,
  author: { select: { id: true, name: true, username: true, avatar: true } },
} satisfies Prisma.BoardCommentSelect;

interface Who {
  workspaceId: string;
  boardId: string;
  userId: string;
  role: WorkspaceRole;
}

// the board, but only if it belongs to the workspace you were checked for
const findBoard = async ({ workspaceId, boardId }: Who) => {
  const board = await prisma.whiteboard.findFirst({
    where: { id: boardId, workspaceId, deletedAt: null },
  });
  if (!board) throw NotFound("Board not found");
  return board;
};

const findComment = async (who: Who, commentId: string) => {
  const board = await findBoard(who);
  const comment = await prisma.boardComment.findFirst({ where: { id: commentId, boardId: board.id } });
  if (!comment) throw NotFound("Comment not found");
  return { board, comment };
};

// open screens of this board load the comments again
const changed = (boardId: string) => sendToBoard(boardId, "board:comments", { boardId });

export const listComments = async (who: Who) => {
  await findBoard(who);
  return prisma.boardComment.findMany({
    where: { boardId: who.boardId },
    select,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
};

export const addComment = async (who: Who, input: CommentInput) => {
  await findBoard(who);
  if ((await prisma.boardComment.count({ where: { boardId: who.boardId } })) >= MAX_COMMENTS) {
    throw BadRequest("This board has too many comments, delete some first");
  }

  const { parentId, body, ...position } = input;
  if (parentId) {
    // replies are one level deep
    const parent = await prisma.boardComment.findFirst({
      where: { id: parentId, boardId: who.boardId, parentId: null },
    });
    if (!parent) throw NotFound("This thread was deleted");
  }

  const comment = await prisma.boardComment.create({
    data: { boardId: who.boardId, authorId: who.userId, body, ...(parentId ? { parentId } : position) },
    select,
  });
  // a reply opens a resolved thread again
  if (parentId) {
    await prisma.boardComment.update({ where: { id: parentId }, data: { resolvedAt: null } });
  }
  changed(who.boardId);

  notifyCommentMentions(
    { id: comment.id, boardId: who.boardId, authorId: who.userId, body },
    who.workspaceId
  ).catch((error) => console.error("Could not notify mentions:", error));
  return comment;
};

export const editComment = async (who: Who, commentId: string, body: string) => {
  const { comment } = await findComment(who, commentId);
  if (comment.authorId !== who.userId) throw Forbidden("You can only edit your own comments");
  const updated = await prisma.boardComment.update({
    where: { id: commentId },
    data: { body, editedAt: new Date() },
    select,
  });
  changed(who.boardId);
  return updated;
};

// the person who started it, or anyone who may draw on the board
export const resolveThread = async (who: Who, commentId: string, resolved: boolean) => {
  const { board, comment } = await findComment(who, commentId);
  if (comment.parentId) throw BadRequest("Only a whole thread can be resolved");
  const canDraw = managesBoard(board, who.userId, who.role) || !board.viewOnlyIds.includes(who.userId);
  if (!canDraw && comment.authorId !== who.userId) {
    throw Forbidden("You cannot resolve this thread");
  }
  const updated = await prisma.boardComment.update({
    where: { id: commentId },
    data: { resolvedAt: resolved ? new Date() : null },
    select,
  });
  changed(who.boardId);
  return updated;
};

// your own comment, or any comment if you manage the board
export const deleteComment = async (who: Who, commentId: string) => {
  const { board, comment } = await findComment(who, commentId);
  if (comment.authorId !== who.userId && !managesBoard(board, who.userId, who.role)) {
    throw Forbidden("You can only delete your own comments");
  }
  // deleting the first comment also deletes the replies
  const replies = await prisma.boardComment.findMany({
    where: { parentId: commentId },
    select: { id: true },
  });
  await prisma.boardComment.delete({ where: { id: commentId } });
  await removeNotifications({ commentId: { in: [commentId, ...replies.map((r) => r.id)] } });
  changed(who.boardId);
  return { id: commentId };
};
