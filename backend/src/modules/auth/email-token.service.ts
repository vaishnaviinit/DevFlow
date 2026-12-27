import { createHash, randomBytes } from "crypto";
import bcrypt from "bcryptjs";
import { EmailTokenType } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { env } from "../../config/env";
import { BadRequest } from "../../utils/app-error";
import { sendMail } from "../../utils/mailer";
import type { ResetPasswordInput } from "./auth.validation";

// Email verification and password reset both work the same way:
// we email a random token, and the link with that token works only once.

const HOUR = 60 * 60 * 1000;

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

const invalidLink = () => BadRequest("This link is not valid or has expired");

const createToken = async (userId: string, type: EmailTokenType, lifetime: number) => {
  const token = randomBytes(32).toString("hex");

  // only the newest link should work, so older unused ones are removed
  await prisma.$transaction([
    prisma.emailToken.deleteMany({ where: { userId, type, usedAt: null } }),
    prisma.emailToken.create({
      data: { userId, type, tokenHash: hash(token), expiresAt: new Date(Date.now() + lifetime) },
    }),
  ]);
  return token;
};

// Marks the token as used and says whose it was. The "where" makes sure that
// two clicks at the same moment cannot both succeed.
const useToken = async (token: string, type: EmailTokenType) => {
  const tokenHash = hash(token);
  const result = await prisma.emailToken.updateMany({
    where: { tokenHash, type, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  });
  if (result.count === 0) {
    throw invalidLink();
  }
  const row = await prisma.emailToken.findUniqueOrThrow({ where: { tokenHash } });
  return row.userId;
};

export const sendVerificationEmail = async (userId: string) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (user.emailVerifiedAt) return; // nothing to do

  const token = await createToken(userId, "VERIFY_EMAIL", 24 * HOUR);
  await sendMail(
    user.email,
    "Confirm your DevFlow email",
    `Hi ${user.name},\n\nOpen this link to confirm your email:\n${env.APP_URL}/verify-email/${token}\n\nIt works for 24 hours.`
  );
};

export const verifyEmail = async (token: string) => {
  const userId = await useToken(token, "VERIFY_EMAIL");
  await prisma.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
};

export const sendPasswordResetEmail = async (email: string) => {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.isActive) return; // say nothing, see the controller

  const token = await createToken(user.id, "RESET_PASSWORD", HOUR);
  await sendMail(
    user.email,
    "Reset your DevFlow password",
    `Hi ${user.name},\n\nOpen this link to choose a new password:\n${env.APP_URL}/reset-password/${token}\n\nIt works for 1 hour. If you did not ask for this, ignore this email.`
  );
};

export const resetPassword = async ({ token, password }: ResetPasswordInput) => {
  const userId = await useToken(token, "RESET_PASSWORD");
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });

  await prisma.user.update({
    where: { id: userId },
    data: {
      passwordHash: await bcrypt.hash(password, env.BCRYPT_SALT_ROUNDS),
      // log out every device, in case someone else knew the old password
      refreshToken: null,
      refreshTokenExpiresAt: null,
      // they opened our email, so the address is theirs
      emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
    },
  });
};
