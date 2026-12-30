import { NotificationType, Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { sendToUser } from "../../realtime/emit";
import { audience, unreadByChannel } from "../chat/channel.service";
import { emailNotification } from "./notification.email";
import { pushNotification } from "./notification.push";

const PREVIEW_LENGTH = 140;

// you only see notifications of workspaces you still belong to
const visibleTo = (userId: string): Prisma.NotificationWhereInput => ({
  userId,
  workspace: { deletedAt: null, members: { some: { userId } } },
});

// tells the user's open tabs to load the counts again
const changed = (userId: string) => sendToUser(userId, "notifications:changed");

interface NewNotification {
  type: NotificationType;
  actorId: string;
  workspaceId: string;
  preview: string;
  messageId?: string;
  taskId?: string;
  projectId?: string;
  boardId?: string;
  commentId?: string;
  channelId?: string;
}

const create = async (userIds: string[], data: NewNotification) => {
  // nobody needs a notification about what they did themselves
  const receivers = userIds.filter((id) => id !== data.actorId);
  if (receivers.length === 0) return;

  await prisma.notification.createMany({
    data: receivers.map((userId) => ({
      ...data,
      userId,
      preview: data.preview.slice(0, PREVIEW_LENGTH),
    })),
  });
  receivers.forEach(changed);

  // not awaited: a slow mail server must not slow down chat or tasks
  emailNotification(receivers, data).catch((error) =>
    console.error("Could not send notification email:", error)
  );
  pushNotification(receivers, data).catch((error) =>
    console.error("Could not send push notification:", error)
  );
};

// the members named with @username in a text
const mentionedIn = async (workspaceId: string, body: string) => {
  const names = [...body.matchAll(/@([a-z0-9_]{3,20})/gi)].map((m) => m[1].toLowerCase());
  if (names.length === 0) return [];
  const members = await prisma.workspaceMember.findMany({
    where: { workspaceId, user: { username: { in: names } } },
    select: { userId: true },
  });
  return members.map((m) => m.userId);
};

export const notifyCommentMentions = async (
  comment: { id: string; boardId: string; authorId: string; body: string },
  workspaceId: string
) => {
  await create(await mentionedIn(workspaceId, comment.body), {
    type: "MENTION",
    actorId: comment.authorId,
    workspaceId,
    preview: comment.body,
    boardId: comment.boardId,
    commentId: comment.id,
  });
};

// finds the @usernames in a chat message and tells those members
export const notifyMentions = async (message: {
  id: string;
  workspaceId: string;
  channelId: string | null;
  senderId: string;
  body: string;
}) => {
  // naming someone who is not in a group must not show them its messages
  const allowed = new Set(await audience(message.workspaceId, message.channelId));
  const mentioned = await mentionedIn(message.workspaceId, message.body);
  await create(mentioned.filter((id) => allowed.has(id)), {
    type: "MENTION",
    actorId: message.senderId,
    workspaceId: message.workspaceId,
    preview: message.body,
    messageId: message.id,
    channelId: message.channelId ?? undefined,
  });
};

export const notifyTaskAssigned = async (
  actorId: string,
  workspaceId: string,
  task: { id: string; projectId: string; title: string; assigneeId: string | null }
) => {
  if (!task.assigneeId) return;
  await create([task.assigneeId], {
    type: "TASK_ASSIGNED",
    actorId,
    workspaceId,
    preview: task.title,
    taskId: task.id,
    projectId: task.projectId,
  });
};

// a deleted message or task must not live on inside a notification
export const removeNotifications = async (
  where: { messageId: string } | { taskId: string } | { boardId: string } | { commentId: { in: string[] } }
) => {
  const rows = await prisma.notification.findMany({ where, select: { userId: true } });
  if (rows.length === 0) return;
  await prisma.notification.deleteMany({ where });
  rows.forEach((row) => changed(row.userId));
};

export const getNotifications = async (userId: string) =>
  prisma.notification.findMany({
    where: visibleTo(userId),
    orderBy: { createdAt: "desc" },
    take: 30,
    select: {
      id: true,
      type: true,
      preview: true,
      readAt: true,
      createdAt: true,
      workspaceId: true,
      projectId: true,
      boardId: true,
      commentId: true,
      channelId: true,
      actor: { select: { name: true } },
      workspace: { select: { name: true } },
    },
  });

// the numbers for the bell and for each workspace chat
export const getUnreadCounts = async (userId: string) => {
  const memberships = await prisma.workspaceMember.findMany({
    where: { userId, workspace: { deletedAt: null } },
    select: { workspaceId: true, lastReadAt: true, joinedAt: true },
  });

  const chat: Record<string, number> = {};
  await Promise.all(
    memberships.map(async ({ workspaceId, lastReadAt, joinedAt }) => {
      const general = await prisma.message.count({
        where: {
          workspaceId,
          channelId: null,
          createdAt: { gt: lastReadAt },
          senderId: { not: userId },
          deletedAt: null,
        },
      });
      // the badge counts General and every channel you can see
      const channels = Object.values(await unreadByChannel(workspaceId, userId, joinedAt));
      chat[workspaceId] = channels.reduce((sum, count) => sum + count, general);
    })
  );

  // unread private messages, per workspace
  const direct: Record<string, number> = {};
  const unread = await prisma.directMessage.groupBy({
    by: ["workspaceId"],
    where: {
      recipientId: userId,
      readAt: null,
      deletedAt: null,
      workspaceId: { in: memberships.map((m) => m.workspaceId) },
    },
    _count: true,
  });
  for (const row of unread) direct[row.workspaceId] = row._count;

  const notifications = await prisma.notification.count({
    where: { ...visibleTo(userId), readAt: null },
  });
  return { notifications, chat, direct };
};

// without an id, everything is marked as read
export const markRead = async (userId: string, id?: string) => {
  await prisma.notification.updateMany({
    where: { userId, readAt: null, ...(id ? { id } : {}) },
    data: { readAt: new Date() },
  });
  changed(userId);
};

// opening a chat reads its messages, and the mentions in it
export const markChatRead = async (userId: string, workspaceId: string, channelId: string | null) => {
  const now = new Date();
  await prisma.$transaction([
    channelId
      ? prisma.channelMember.upsert({
          where: { channelId_userId: { channelId, userId } },
          create: { channelId, userId, lastReadAt: now },
          update: { lastReadAt: now },
        })
      : prisma.workspaceMember.update({
          where: { workspaceId_userId: { workspaceId, userId } },
          data: { lastReadAt: now },
        }),
    prisma.notification.updateMany({
      // not the ones from whiteboard comments
      where: { userId, workspaceId, type: "MENTION", boardId: null, channelId, readAt: null },
      data: { readAt: now },
    }),
  ]);
  changed(userId);
};
