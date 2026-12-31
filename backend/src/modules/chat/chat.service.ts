import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { BadRequest, Conflict, Forbidden, NotFound } from "../../utils/app-error";
import { attachmentSelect, deleteFilesOfMessage } from "../file/file.service";
import { notifyMentions, removeNotifications } from "../notification/notification.service";
import { accessChat } from "./channel.service";
import type { SendInput } from "./chat.validation";

// Every function checks membership itself, because socket events do not go
// through the route guards.

const PAGE_SIZE = 30;

const messageSelect = {
  id: true,
  workspaceId: true,
  channelId: true,
  clientId: true,
  body: true,
  createdAt: true,
  editedAt: true,
  deletedAt: true,
  sender: { select: { id: true, name: true, username: true, avatar: true } },
  attachments: { select: attachmentSelect },
} satisfies Prisma.MessageSelect;

// the text and files of a deleted message are never sent out again
const hideDeleted = <T extends { body: string; deletedAt: Date | null; attachments: unknown[] }>(
  message: T
) => (message.deletedAt ? { ...message, body: "", attachments: [] } : message);

// Newest page first. "before" is the id of the oldest message you already have.
export const getMessages = async (
  workspaceId: string,
  userId: string,
  channelId: string | null,
  before?: string
) => {
  await accessChat(workspaceId, userId, channelId);
  const rows = await prisma.message.findMany({
    where: { workspaceId, channelId },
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
  await accessChat(input.workspaceId, userId, input.channelId);

  try {
    // the message and its files are saved together or not at all
    const message = await prisma.$transaction(async (tx) => {
      const { id } = await tx.message.create({
        data: {
          workspaceId: input.workspaceId,
          channelId: input.channelId,
          senderId: userId,
          clientId: input.clientId,
          body: input.body,
        },
      });

      // only your own unsent files from this workspace can be attached
      const attached = await tx.attachment.updateMany({
        where: {
          id: { in: input.attachmentIds },
          uploaderId: userId,
          workspaceId: input.workspaceId,
          messageId: null,
          boardId: null,
          directMessageId: null,
        },
        data: { messageId: id },
      });
      if (attached.count !== input.attachmentIds.length) {
        throw BadRequest("A file could not be attached, please add it again");
      }

      return tx.message.findUniqueOrThrow({ where: { id }, select: messageSelect });
    });

    // the message is saved, a failed notification must not undo that
    notifyMentions({ ...message, senderId: userId }).catch((error) =>
      console.error("Could not notify mentions:", error)
    );
    return message;
  } catch (error) {
    // P2002: we already saved this one, the browser just sent it again
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const existing = await prisma.message.findUniqueOrThrow({
        where: { senderId_clientId: { senderId: userId, clientId: input.clientId } },
        select: messageSelect,
      });
      if (existing.workspaceId !== input.workspaceId || existing.channelId !== input.channelId) {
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
  // also stops someone who left a group from changing what they wrote there
  const { membership } = await accessChat(message.workspaceId, userId, message.channelId);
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
  await deleteFilesOfMessage({ messageId });
  await removeNotifications({ messageId });
  return hideDeleted(deleted);
};
