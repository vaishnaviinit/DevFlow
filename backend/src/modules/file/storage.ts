import { mkdir, readFile, readdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { env } from "../../config/env";

// Where the bytes of shared files are kept. With S3_BUCKET set they go to
// cloud storage (any S3 compatible service), otherwise to a folder on disk.

const folder = path.resolve(env.UPLOAD_DIR);
const diskPath = (key: string) => path.join(folder, key);

const bucket = env.S3_BUCKET;
const s3 = bucket
  ? new S3Client({
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      forcePathStyle: true,
      credentials: {
        accessKeyId: env.S3_ACCESS_KEY_ID!,
        secretAccessKey: env.S3_SECRET_ACCESS_KEY!,
      },
    })
  : null;

export const usesCloud = Boolean(s3);

export const putFile = async (key: string, data: Buffer, mimeType: string) => {
  if (s3) {
    await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: data, ContentType: mimeType }));
    return;
  }
  await mkdir(folder, { recursive: true });
  await writeFile(diskPath(key), data);
};

const readDisk = (key: string) =>
  readFile(diskPath(key)).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });

// null means the file does not exist
export const getFile = async (key: string): Promise<Buffer | null> => {
  if (!s3) return readDisk(key);
  try {
    const result = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    return Buffer.from(await result.Body!.transformToByteArray());
  } catch (error) {
    // files shared before cloud storage was switched on are still on disk
    if ((error as Error).name === "NoSuchKey") return readDisk(key);
    throw error;
  }
};

export const removeFile = async (key: string) => {
  await s3?.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  await unlink(diskPath(key)).catch(() => undefined);
};

export const listDiskFiles = () => readdir(folder).catch(() => [] as string[]);
