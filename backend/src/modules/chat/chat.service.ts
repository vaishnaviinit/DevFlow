import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { Conflict, Forbidden, NotFound } from "../../utils/app-error";
import { loadMembership } from "../workspace/workspace.service";
import type { SendInput } from "./chat.validation";

// Every function checks membership itself, because socket events do not go
// through the route guards.

const PAGE_SIZE = 30;

const messageSelect = {
  id: true,
  workspaceId: true,
  clientId: true,
  body: true,
  createdAt: true,
  editedAt: true,
  deletedAt: true,
  sender: { select: { id: true, name: true, username: true } },
} satisfies Prisma.MessageSelect;

// the text of a deleted message is never sent out again
const hideDeleted = <T extends { body: string; deletedAt: Date | null }>(message: T) =>
  message.deletedAt ? { ...message, body: "" } : message;

// Newest page first. "before" is the id of the oldest message you already have.
export const getMessages = async (workspaceId: string, before?: string) => {
  const rows = await prisma.message.findMany({
    where: { workspaceId },
    select: messageSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PAGE_SIZE + 1, // one extra tells us if there are older ones
    ...(before ? { cursor: { id: before }, skip: 1 } : {}),
  });

  return {
    hasMore: rows.length > PAGE_SIZE,
    messages: rows.slice(0, PAGE_SIZE).reverse().map(hideDeleted),
  };
};

export const createMessage = async (userId: string, input: SendInput) => {
  await loadMembership(input.workspaceId, userId);

  try {
    return await prisma.message.create({
      data: {
        workspaceId: input.workspaceId,
        senderId: userId,
        clientId: input.clientId,
        body: input.body,
      },
      select: messageSelect,
    });
  } catch (error) {
    // P2002: we already saved this one, the browser just sent it again
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const existing = await prisma.message.findUniqueOrThrow({
        where: { senderId_clientId: { senderId: userId, clientId: input.clientId } },
        select: messageSelect,
      });
      if (existing.workspaceId !== input.workspaceId) {
        throw Conflict("This message id was already used");
      }
      return hideDeleted(existing);
    }
    throw error;
  }
};

// Loads a live message and the caller's role in its workspace.
const findMessage = async (userId: string, messageId: string) => {
  const message = await prisma.message.findFirst({
    where: { id: messageId, deletedAt: null },
  });
  if (!message) {
    throw NotFound("Message not found");
  }
  const { membership } = await loadMembership(message.workspaceId, userId);
  return { message, role: membership.role };
};

export const editMessage = async (userId: string, messageId: string, body: string) => {
  const { message } = await findMessage(userId, messageId);
  if (message.senderId !== userId) {
    throw Forbidden("You can only edit your own messages");
  }
  return prisma.message.update({
    where: { id: messageId },
    data: { body, editedAt: new Date() },
    select: messageSelect,
  });
};

export const deleteMessage = async (userId: string, messageId: string) => {
  const { message, role } = await findMessage(userId, messageId);
  // your own message, or any message if you are owner or admin
  if (message.senderId !== userId && role === "MEMBER") {
    throw Forbidden("You can only delete your own messages");
  }
  const deleted = await prisma.message.update({
    where: { id: messageId },
    data: { deletedAt: new Date() },
    select: messageSelect,
  });
  return hideDeleted(deleted);
};
