import { randomBytes } from "crypto";
import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { env } from "../../config/env";
import { BadRequest, NotFound } from "../../utils/app-error";
import { loadMembership } from "../workspace/workspace.service";
import { fileTypes } from "./file.types";

// Files are saved in a folder on the server. On a real server this should be
// cloud storage (like S3), because many hosts delete local files on restart.

const folder = path.resolve(env.UPLOAD_DIR);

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
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, storageKey), data);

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
    include: { message: { select: { deletedAt: true } } },
  });
  const shared = file?.messageId || file?.boardId;
  if (!file || file.message?.deletedAt || (!shared && file.uploaderId !== userId)) {
    throw NotFound("File not found");
  }
  await loadMembership(file.workspaceId, userId);

  return { file, location: path.join(folder, file.storageKey) };
};

export const deleteFilesOfMessage = async (messageId: string) => {
  const files = await prisma.attachment.findMany({ where: { messageId } });
  await prisma.attachment.deleteMany({ where: { messageId } });
  await Promise.all(
    files.map((f) => unlink(path.join(folder, f.storageKey)).catch(() => undefined))
  );
};
