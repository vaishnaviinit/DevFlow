import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { BadRequest, Conflict, Forbidden, NotFound } from "../../utils/app-error";
import { sendToUser } from "../../realtime/emit";
import { attachmentSelect, deleteFilesOfMessage } from "../file/file.service";
import { sendPush } from "../push/push.service";
import type { DirectSendInput } from "./direct.validation";

// Private messages. Every query is limited to the two people involved. Owners
// and admins have no extra rights here: they cannot read or delete them.
// The route guard already checked that "me" is in the workspace.

const PAGE_SIZE = 30;

const select = {
  id: true,
  workspaceId: true,
  clientId: true,
  recipientId: true,
  body: true,
  createdAt: true,
  editedAt: true,
  deletedAt: true,
  sender: { select: { id: true, name: true, username: true, avatar: true } },
  attachments: { select: attachmentSelect },
} satisfies Prisma.DirectMessageSelect;

type Row = Prisma.DirectMessageGetPayload<{ select: typeof select }>;

// the text and files of a deleted message are never sent out again
const hideDeleted = (message: Row) =>
  message.deletedAt ? { ...message, body: "", attachments: [] } : message;

const between = (workspaceId: string, me: string, other: string) => ({
  workspaceId,
  OR: [
    { senderId: me, recipientId: other },
    { senderId: other, recipientId: me },
  ],
});

// shows the change on both people's open tabs
const announce = (message: Row, event: "dm:message" | "dm:updated") => {
  sendToUser(message.sender.id, event, message);
  sendToUser(message.recipientId, event, message);
};

const isMember = async (workspaceId: string, userId: string) =>
  Boolean(
    await prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
    })
  );

// Everyone you can write to, the ones you talked to last first.
export const listConversations = async (workspaceId: string, me: string) => {
  const [members, unread] = await Promise.all([
    prisma.workspaceMember.findMany({
      where: { workspaceId, userId: { not: me } },
      select: { user: { select: { id: true, name: true, username: true, avatar: true } } },
    }),
    prisma.directMessage.groupBy({
      by: ["senderId"],
      where: { workspaceId, recipientId: me, readAt: null, deletedAt: null },
      _count: true,
    }),
  ]);
  const counts = new Map(unread.map((u) => [u.senderId, u._count]));

  const list = await Promise.all(
    members.map(async ({ user }) => {
      const last = await prisma.directMessage.findFirst({
        where: between(workspaceId, me, user.id),
        orderBy: { createdAt: "desc" },
        select: { body: true, createdAt: true, deletedAt: true, senderId: true },
      });
      return {
        user,
        unread: counts.get(user.id) ?? 0,
        last: last && {
          text: last.deletedAt ? "Message deleted" : last.body.slice(0, 80) || "Sent a file",
          mine: last.senderId === me,
          createdAt: last.createdAt,
        },
      };
    })
  );

  return list.sort(
    (a, b) =>
      (b.last?.createdAt.getTime() ?? 0) - (a.last?.createdAt.getTime() ?? 0) ||
      a.user.name.localeCompare(b.user.name)
  );
};

// Newest page first. "before" is the id of the oldest message you already have.
export const getMessages = async (workspaceId: string, me: string, other: string, before?: string) => {
  const rows = await prisma.directMessage.findMany({
    where: between(workspaceId, me, other),
    select,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PAGE_SIZE + 1, // one extra tells us if there are older ones
    ...(before ? { cursor: { id: before }, skip: 1 } : {}),
  });
  return {
    hasMore: rows.length > PAGE_SIZE,
    messages: rows.slice(0, PAGE_SIZE).reverse().map(hideDeleted),
  };
};

export const sendMessage = async (
  workspaceId: string,
  me: string,
  other: string,
  input: DirectSendInput
) => {
  if (other === me) throw BadRequest("You cannot message yourself");
  if (!(await isMember(workspaceId, other))) {
    throw NotFound("This person is not in the workspace");
  }

  try {
    // the message and its files are saved together or not at all
    const message = await prisma.$transaction(async (tx) => {
      const { id } = await tx.directMessage.create({
        data: { workspaceId, senderId: me, recipientId: other, clientId: input.clientId, body: input.body },
      });

      // only your own unsent files from this workspace can be attached
      const attached = await tx.attachment.updateMany({
        where: {
          id: { in: input.attachmentIds },
          uploaderId: me,
          workspaceId,
          messageId: null,
          boardId: null,
          directMessageId: null,
        },
        data: { directMessageId: id },
      });
      if (attached.count !== input.attachmentIds.length) {
        throw BadRequest("A file could not be attached, please add it again");
      }
      return tx.directMessage.findUniqueOrThrow({ where: { id }, select });
    });

    announce(message, "dm:message");
    // not awaited: a slow push service must not slow down the message
    sendPush([other], {
      title: message.sender.name,
      body: message.body || "Sent a file",
      url: `/dashboard/messages/${workspaceId}/${me}`,
      tag: `dm:${workspaceId}:${me}`,
    }).catch((error) => console.error("Could not send push notification:", error));
    return message;
  } catch (error) {
    // P2002: we already saved this one, the browser just sent it again
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const existing = await prisma.directMessage.findUniqueOrThrow({
        where: { senderId_clientId: { senderId: me, clientId: input.clientId } },
        select,
      });
      if (existing.workspaceId !== workspaceId || existing.recipientId !== other) {
        throw Conflict("This message id was already used");
      }
      return hideDeleted(existing);
    }
    throw error;
  }
};

// only the person who wrote a message may change it
const findOwn = async (workspaceId: string, me: string, messageId: string) => {
  const message = await prisma.directMessage.findFirst({
    where: { id: messageId, workspaceId, deletedAt: null },
  });
  // "not found" for other people, so they learn nothing about it
  if (!message || (message.senderId !== me && message.recipientId !== me)) {
    throw NotFound("Message not found");
  }
  if (message.senderId !== me) throw Forbidden("You can only change your own messages");
  return message;
};

export const editMessage = async (workspaceId: string, me: string, messageId: string, body: string) => {
  await findOwn(workspaceId, me, messageId);
  const message = await prisma.directMessage.update({
    where: { id: messageId },
    data: { body, editedAt: new Date() },
    select,
  });
  announce(message, "dm:updated");
  return message;
};

export const deleteMessage = async (workspaceId: string, me: string, messageId: string) => {
  await findOwn(workspaceId, me, messageId);
  const message = await prisma.directMessage.update({
    where: { id: messageId },
    data: { deletedAt: new Date() },
    select,
  });
  await deleteFilesOfMessage({ directMessageId: messageId });
  const hidden = hideDeleted(message);
  announce(hidden, "dm:updated");
  return hidden;
};

export const markRead = async (workspaceId: string, me: string, other: string) => {
  const result = await prisma.directMessage.updateMany({
    where: { workspaceId, senderId: other, recipientId: me, readAt: null },
    data: { readAt: new Date() },
  });
  // lets your other tabs update their badges
  if (result.count > 0) sendToUser(me, "notifications:changed");
  return { read: result.count };
};
