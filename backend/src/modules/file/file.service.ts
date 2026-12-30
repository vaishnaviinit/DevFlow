import { randomBytes } from "crypto";
import path from "path";
import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { BadRequest, NotFound } from "../../utils/app-error";
import { loadMembership } from "../workspace/workspace.service";
import { fileTypes } from "./file.types";
import { scanFile } from "./scan";
import { env } from "../../config/env";
import { getFile, putFile, removeFile } from "./storage";

export const attachmentSelect = {
  id: true,
  fileName: true,
  mimeType: true,
  size: true,
  kind: true,
} satisfies Prisma.AttachmentSelect;

const LIMIT = Math.round(env.STORAGE_LIMIT_MB * 1024 * 1024);

export const getUsage = async (workspaceId: string) => {
  const sum = await prisma.attachment.aggregate({ where: { workspaceId }, _sum: { size: true } });
  return { used: sum._sum.size ?? 0, limit: LIMIT };
};

export const saveUpload = async (
  workspaceId: string,
  uploaderId: string,
  originalName: string,
  data: Buffer
) => {
  // keep the name only for showing it, never use it as a path on disk
  const fileName = path.basename(originalName).replace(/[\x00-\x1f"\\/]/g, "").slice(-120);
  const extension = path.extname(fileName).slice(1).toLowerCase();
  const type = Object.hasOwn(fileTypes, extension) ? fileTypes[extension] : undefined;

  if (!type) throw BadRequest("This type of file is not allowed");
  if (data.length === 0) throw BadRequest("The file is empty");
  if (!type.matches(data)) throw BadRequest("The file does not match its extension");

  await scanFile(data, extension);

  const storageKey = randomBytes(24).toString("hex");
  // the space is taken first, so many uploads at once cannot pass the limit
  const attachment = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Workspace" WHERE id = ${workspaceId} FOR UPDATE`;
    const sum = await tx.attachment.aggregate({ where: { workspaceId }, _sum: { size: true } });
    if ((sum._sum.size ?? 0) + data.length > LIMIT) {
      throw BadRequest("This workspace is out of file space. Delete some old files first");
    }
    return tx.attachment.create({
      data: {
        workspaceId,
        uploaderId,
        fileName,
        mimeType: type.mimeType,
        kind: type.kind,
        size: data.length,
        storageKey,
      },
      select: attachmentSelect,
    });
  });

  try {
    await putFile(storageKey, data, type.mimeType);
  } catch (error) {
    await prisma.attachment.delete({ where: { id: attachment.id } });
    throw error;
  }
  return attachment;
};

// Who may download: members of the workspace. A file that is not sent yet
// can only be seen by the person who uploaded it.
export const getDownload = async (fileId: string, userId: string) => {
  const file = await prisma.attachment.findUnique({
    where: { id: fileId },
    include: {
      message: {
        select: {
          deletedAt: true,
          channel: { select: { isPrivate: true, members: { where: { userId }, select: { userId: true } } } },
        },
      },
      directMessage: { select: { deletedAt: true, senderId: true, recipientId: true } },
    },
  });
  const shared = file?.messageId || file?.boardId;
  const direct = file?.directMessage;
  // a private file is only for the two people in that conversation
  // a file sent in a group is only for the people in it
  const channel = file?.message?.channel;
  const outsideGroup = Boolean(channel?.isPrivate && channel.members.length === 0);
  const allowed = direct
    ? !direct.deletedAt && [direct.senderId, direct.recipientId].includes(userId)
    : shared || file?.uploaderId === userId;
  if (!file || file.message?.deletedAt || !allowed || outsideGroup) {
    throw NotFound("File not found");
  }
  await loadMembership(file.workspaceId, userId);

  const data = await getFile(file.storageKey);
  if (!data) throw NotFound("File not found");
  return { file, data };
};

export const deleteFilesOfMessage = async (
  where: { messageId: string } | { directMessageId: string }
) => {
  const files = await prisma.attachment.findMany({ where });
  await prisma.attachment.deleteMany({ where });
  // the message is already gone, so a storage problem must not fail the request
  await Promise.all(
    files.map((f) => removeFile(f.storageKey).catch((e) => console.error("could not delete file", e.message)))
  );
};
