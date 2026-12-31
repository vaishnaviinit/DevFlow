import { randomBytes } from "crypto";
import express, { Router } from "express";
import rateLimit from "express-rate-limit";
import { prisma } from "../../config/prisma";
import { authenticate, AuthRequest } from "../../middleware/auth.middleware";
import { asyncHandler } from "../../utils/async-handler";
import { BadRequest, NotFound } from "../../utils/app-error";
import { sendSuccess } from "../../utils/response";
import { getFile, putFile, removeFile } from "../file/storage";
import { publicUserSelect } from "./user.select";

// Profile photos. The browser crops and shrinks the picture to a small JPEG
// before sending it, so we accept only that.

const MAX_BYTES = 300 * 1024;
// what we save in User.avatar, followed by 48 random characters
const PREFIX = "/avatars/";
const isKey = (key: string) => /^[0-9a-f]{48}$/.test(key);
const storageName = (key: string) => `avatar-${key}`;

// Saves the new address and deletes the photo it replaces.
const setAvatar = async (userId: string, avatar: string | null) => {
  const before = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { avatar: true } });
  const user = await prisma.user.update({ where: { id: userId }, data: { avatar }, select: publicUserSelect });
  // older accounts may still have a link to another website, nothing to delete then
  if (before.avatar?.startsWith(PREFIX)) {
    await removeFile(storageName(before.avatar.slice(PREFIX.length))).catch((error) =>
      console.error("Could not delete old photo:", error.message)
    );
  }
  return user;
};

const uploadLimit = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => (req as AuthRequest).user!.id,
  message: { success: false, message: "Too many uploads, try again later" },
});

// Mounted at /api/auth/me/avatar
export const myAvatarRoutes = Router();

myAvatarRoutes.post(
  "/",
  authenticate,
  uploadLimit,
  express.raw({ type: "application/octet-stream", limit: MAX_BYTES }),
  asyncHandler(async (req: AuthRequest, res) => {
    const data = req.body;
    const isJpeg = Buffer.isBuffer(data) && data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
    if (!isJpeg) throw BadRequest("Send the photo as a JPEG image");

    const key = randomBytes(24).toString("hex");
    await putFile(storageName(key), data, "image/jpeg");
    sendSuccess(res, { user: await setAvatar(req.user!.id, PREFIX + key) });
  })
);

myAvatarRoutes.delete(
  "/",
  authenticate,
  asyncHandler(async (req: AuthRequest, res) => {
    sendSuccess(res, { user: await setAvatar(req.user!.id, null) });
  })
);

// Mounted at /api/avatars. No login, because an <img> cannot send one. The
// address is long and random, so nobody can guess it.
export const avatarRoutes = Router();

avatarRoutes.get(
  "/:key",
  asyncHandler(async (req, res) => {
    const key = String(req.params.key);
    const data = isKey(key) ? await getFile(storageName(key)) : null;
    if (!data) throw NotFound("Photo not found");
    res.set({
      "Content-Type": "image/jpeg",
      // the website runs on another port, so it must be allowed to show this
      "Cross-Origin-Resource-Policy": "cross-origin",
      // a new photo gets a new address, so this one never changes
      "Cache-Control": "public, max-age=31536000, immutable",
    });
    res.send(data);
  })
);
