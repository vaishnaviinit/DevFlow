import { prisma } from "../../config/prisma";
import { removeFile } from "./storage";

// Files that were uploaded but never sent (or put on a board) are deleted
// after a day. Nobody except the uploader could ever see them.

const KEEP_FOR = 24 * 60 * 60 * 1000;
const EVERY = 60 * 60 * 1000;

export const cleanUnsentFiles = async () => {
  const unused = { messageId: null, boardId: null, directMessageId: null };
  const old = await prisma.attachment.findMany({
    where: { ...unused, createdAt: { lt: new Date(Date.now() - KEEP_FOR) } },
    select: { id: true, storageKey: true },
    take: 200,
  });

  let removed = 0;
  for (const file of old) {
    // extra care: keep anything a whiteboard still points to
    const onBoard = await prisma.boardElement.findFirst({
      where: { data: { path: ["fileId"], equals: file.id } },
      select: { id: true },
    });
    if (onBoard) continue;

    // "unused" again: it may have been sent a moment ago
    const result = await prisma.attachment.deleteMany({ where: { id: file.id, ...unused } });
    if (result.count === 0) continue;
    await removeFile(file.storageKey).catch((error) =>
      console.error("Could not delete file from storage:", error.message)
    );
    removed += 1;
  }
  if (removed) console.log(`Removed ${removed} files that were never sent`);
  return removed;
};

export const startFileCleanup = () => {
  const run = () => cleanUnsentFiles().catch((error) => console.error("File cleanup failed:", error));
  run();
  setInterval(run, EVERY).unref();
};
