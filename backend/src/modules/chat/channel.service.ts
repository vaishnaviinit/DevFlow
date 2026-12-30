import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { BadRequest, Conflict, Forbidden, NotFound } from "../../utils/app-error";
import { removeFile } from "../file/storage";
import { loadMembership } from "../workspace/workspace.service";
import type { ChannelInput } from "./chat.validation";

// Extra channels and group conversations. A channel id of null always means
// the General chat.
//
// A public channel is open to every member of the workspace. A private one (a
// group) is only for its members. Owners and admins get no extra rights there:
// they cannot see a group they are not in.

// the channels this person may see
export const visibleTo = (userId: string): Prisma.ChannelWhereInput => ({
  OR: [{ isPrivate: false }, { members: { some: { userId } } }],
});

// Checks that this person may use this chat. Used by every message action.
export const accessChat = async (workspaceId: string, userId: string, channelId: string | null) => {
  const { membership } = await loadMembership(workspaceId, userId);
  if (!channelId) return { membership, channel: null };

  const channel = await prisma.channel.findFirst({
    where: { id: channelId, workspaceId, ...visibleTo(userId) },
  });
  // "not found", so outsiders learn nothing about a group
  if (!channel) throw NotFound("Channel not found");
  return { membership, channel };
};

// everyone who may see messages of this chat right now
export const audience = async (workspaceId: string, channelId: string | null) => {
  const inGroup = channelId
    ? await prisma.channel.findUnique({
        where: { id: channelId },
        select: { isPrivate: true, members: { select: { userId: true } } },
      })
    : null;
  const members = await prisma.workspaceMember.findMany({
    where: {
      workspaceId,
      ...(inGroup?.isPrivate ? { userId: { in: inGroup.members.map((m) => m.userId) } } : {}),
    },
    select: { userId: true },
  });
  return members.map((m) => m.userId);
};

// how many messages of each channel this person has not read
export const unreadByChannel = async (workspaceId: string, userId: string, joinedAt: Date) => {
  const channels = await prisma.channel.findMany({
    where: { workspaceId, ...visibleTo(userId) },
    select: { id: true, members: { where: { userId }, select: { lastReadAt: true } } },
  });
  const counts = await Promise.all(
    channels.map(async ({ id, members }) => {
      const count = await prisma.message.count({
        where: {
          channelId: id,
          // never opened: count from the day you joined the workspace
          createdAt: { gt: members[0]?.lastReadAt ?? joinedAt },
          senderId: { not: userId },
          deletedAt: null,
        },
      });
      return [id, count] as const;
    })
  );
  return Object.fromEntries(counts);
};

export const listChannels = async (workspaceId: string, me: string, joinedAt: Date) => {
  const [channels, unread, general] = await Promise.all([
    prisma.channel.findMany({
      where: { workspaceId, ...visibleTo(me) },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        isPrivate: true,
        createdBy: true,
        members: { select: { userId: true } },
      },
    }),
    unreadByChannel(workspaceId, me, joinedAt),
    prisma.message.count({
      where: {
        workspaceId,
        channelId: null,
        deletedAt: null,
        senderId: { not: me },
        createdAt: {
          gt: (
            await prisma.workspaceMember.findUniqueOrThrow({
              where: { workspaceId_userId: { workspaceId, userId: me } },
            })
          ).lastReadAt,
        },
      },
    }),
  ]);

  return {
    generalUnread: general,
    channels: channels.map(({ members, ...channel }) => ({
      ...channel,
      // for a public channel the rows are only "read up to here" marks
      memberIds: channel.isPrivate ? members.map((m) => m.userId) : [],
      unread: unread[channel.id] ?? 0,
    })),
  };
};

// only people who are in the workspace can be put in a group
const workspaceUsers = async (workspaceId: string, userIds: string[]) => {
  const found = await prisma.workspaceMember.findMany({
    where: { workspaceId, userId: { in: userIds } },
    select: { userId: true },
  });
  if (found.length !== new Set(userIds).size) {
    throw BadRequest("Some of these people are not in the workspace");
  }
  return found.map((m) => m.userId);
};

// Two public channels may not share a name. Group names are not checked,
// because an error would tell you that a hidden group exists.
const checkName = async (workspaceId: string, name: string, ownId?: string) => {
  const taken = await prisma.channel.findFirst({
    where: {
      workspaceId,
      isPrivate: false,
      name: { equals: name, mode: "insensitive" },
      ...(ownId ? { id: { not: ownId } } : {}),
    },
  });
  if (taken || name.toLowerCase() === "general") {
    throw Conflict("A channel with this name already exists");
  }
};

export const createChannel = async (workspaceId: string, me: string, input: ChannelInput) => {
  let memberIds: string[] = [];
  if (input.isPrivate) {
    memberIds = await workspaceUsers(workspaceId, [...new Set([me, ...input.memberIds])]);
    if (memberIds.length < 2) throw BadRequest("Pick at least one other person");
  } else {
    await checkName(workspaceId, input.name);
  }

  return prisma.channel.create({
    data: {
      workspaceId,
      createdBy: me,
      name: input.name,
      isPrivate: input.isPrivate,
      members: { create: memberIds.map((userId) => ({ userId })) },
    },
    select: { id: true, name: true, isPrivate: true },
  });
};

export const renameChannel = async (workspaceId: string, me: string, channelId: string, name: string) => {
  const { channel, membership } = await accessChat(workspaceId, me, channelId);
  // anyone in a group may rename it, a public channel needs more
  if (!channel!.isPrivate) {
    if (channel!.createdBy !== me && membership.role === "MEMBER") {
      throw Forbidden("Only its creator, an owner or an admin can rename this channel");
    }
    await checkName(workspaceId, name, channelId);
  }
  await prisma.channel.update({ where: { id: channelId }, data: { name } });
};

// Deletes the channel with its messages, files and notifications.
const destroy = async (channelId: string) => {
  const files = await prisma.attachment.findMany({
    where: { message: { channelId }, boardId: null },
    select: { id: true, storageKey: true },
  });
  await prisma.$transaction([
    prisma.notification.deleteMany({ where: { channelId } }),
    prisma.attachment.deleteMany({ where: { id: { in: files.map((f) => f.id) } } }),
    prisma.channel.delete({ where: { id: channelId } }),
  ]);
  await Promise.all(
    files.map((f) => removeFile(f.storageKey).catch((e) => console.error("could not delete file", e.message)))
  );
};

export const deleteChannel = async (workspaceId: string, me: string, channelId: string) => {
  const { channel, membership } = await accessChat(workspaceId, me, channelId);
  const creator = channel!.createdBy === me;
  if (!creator && (channel!.isPrivate || membership.role === "MEMBER")) {
    throw Forbidden(
      channel!.isPrivate
        ? "Only the person who made this group can delete it"
        : "Only its creator, an owner or an admin can delete this channel"
    );
  }
  await destroy(channelId);
};

const group = async (workspaceId: string, me: string, channelId: string) => {
  const { channel } = await accessChat(workspaceId, me, channelId);
  if (!channel!.isPrivate) throw BadRequest("Everyone is already in a public channel");
  return channel!;
};

export const addMembers = async (workspaceId: string, me: string, channelId: string, userIds: string[]) => {
  await group(workspaceId, me, channelId);
  const valid = await workspaceUsers(workspaceId, userIds);
  await prisma.channelMember.createMany({
    data: valid.map((userId) => ({ channelId, userId })),
    skipDuplicates: true,
  });
};

// leaving a group, or the creator taking someone out
export const removeMember = async (workspaceId: string, me: string, channelId: string, userId: string) => {
  const channel = await group(workspaceId, me, channelId);
  if (userId !== me && channel.createdBy !== me) {
    throw Forbidden("Only the person who made this group can remove others");
  }
  await prisma.$transaction([
    prisma.channelMember.deleteMany({ where: { channelId, userId } }),
    // they must not keep reading it through an old notification
    prisma.notification.deleteMany({ where: { channelId, userId } }),
  ]);
  // nobody left, so nobody could ever open it again
  if ((await prisma.channelMember.count({ where: { channelId } })) === 0) await destroy(channelId);
};
