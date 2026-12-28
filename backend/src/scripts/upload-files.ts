// Copies files that are still on disk into cloud storage. The local copies are
// kept. Safe to run again. Use: npm run files:upload
import { readFile } from "fs/promises";
import path from "path";
import { env } from "../config/env";
import { prisma } from "../config/prisma";
import { listDiskFiles, putFile, usesCloud } from "../modules/file/storage";

const main = async () => {
  if (!usesCloud) throw new Error("Set S3_BUCKET and the other S3_ values in backend/.env first");

  const onDisk = new Set(await listDiskFiles());
  const files = await prisma.attachment.findMany({ select: { storageKey: true, mimeType: true } });
  let copied = 0;
  for (const file of files) {
    if (!onDisk.has(file.storageKey)) continue;
    const data = await readFile(path.resolve(env.UPLOAD_DIR, file.storageKey));
    await putFile(file.storageKey, data, file.mimeType);
    copied += 1;
  }
  console.log(`Copied ${copied} of ${files.length} files to cloud storage`);
};

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
