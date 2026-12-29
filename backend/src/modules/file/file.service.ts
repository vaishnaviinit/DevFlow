import { randomBytes } from "crypto";
import path from "path";
import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { BadRequest, NotFound } from "../../utils/app-error";
import { loadMembership } from "../workspace/workspace.service";
import { fileTypes } from "./file.types";
import { getFile, putFile, removeFile } from "./storage";

export const attachmentSelect = {
  id: true,
  fileName: true,
  mimeType: true,
  size: true,
  kind: true,
} satisfies Prisma.AttachmentSelect;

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

  const storageKey = randomBytes(24).toString("hex");
  await putFile(storageKey, data, type.mimeType);

  return prisma.attachment.create({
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
};

// Who may download: members of the workspace. A file that is not sent yet
// can only be seen by the person who uploaded it.
export const getDownload = async (fileId: string, userId: string) => {
  const file = await prisma.attachment.findUnique({
    where: { id: fileId },
    include: {
      message: { select: { deletedAt: true } },
      directMessage: { select: { deletedAt: true, senderId: true, recipientId: true } },
    },
  });
  const shared = file?.messageId || file?.boardId;
  const direct = file?.directMessage;
  // a private file is only for the two people in that conversation
  const allowed = direct
    ? !direct.deletedAt && [direct.senderId, direct.recipientId].includes(userId)
    : shared || file?.uploaderId === userId;
  if (!file || file.message?.deletedAt || !allowed) {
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
