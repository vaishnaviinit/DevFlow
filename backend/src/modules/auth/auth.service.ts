import bcrypt from "bcryptjs";
import { prisma } from "../../config/prisma";
import { env } from "../../config/env";
import { signAccessToken } from "../../utils/jwt";
import {
  createRefreshToken,
  hashRefreshToken,
  refreshTokenExpiry,
} from "../../utils/refresh-token";
import { Conflict, Unauthorized, NotFound, BadRequest } from "../../utils/app-error";
import { sendVerificationEmail } from "./email-token.service";
import { generateUsername } from "../../utils/username";
import type {
  RegisterInput,
  LoginInput,
  RefreshTokenInput,
  UpdateProfileInput,
  ChangePasswordInput,
} from "./auth.validation";

/**
 * Fields safe to return to the client. Using a Prisma `select` guarantees the
 * password hash (and any future secret column) can never leak, even if the
 * model grows new sensitive fields.
 */
const publicUserSelect = {
  id: true,
  name: true,
  username: true,
  email: true,
  avatar: true,
  bio: true,
  githubUrl: true,
  linkedinUrl: true,
  isActive: true,
  emailVerifiedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

// Gives the user a new pair of tokens. Saving the new hash replaces the old
// one, so a user can be logged in on only one device at a time.
const startSession = async (user: { id: string; email: string }) => {
  const refreshToken = createRefreshToken();

  await prisma.user.update({
    where: { id: user.id },
    data: {
      refreshToken: hashRefreshToken(refreshToken),
      refreshTokenExpiresAt: refreshTokenExpiry(),
    },
  });

  const token = signAccessToken({ sub: user.id, email: user.email });
  return { token, refreshToken };
};

// two people cannot have the same username
const ensureUsernameFree = async (username: string, myId?: string) => {
  const owner = await prisma.user.findUnique({ where: { username }, select: { id: true } });
  if (owner && owner.id !== myId) {
    throw Conflict("That username is taken");
  }
};

export const registerUser = async ({ name, email, password, username }: RegisterInput) => {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw Conflict("An account with this email already exists");
  }

  if (username) await ensureUsernameFree(username);

  const passwordHash = await bcrypt.hash(password, env.BCRYPT_SALT_ROUNDS);

  const user = await prisma.user.create({
    data: {
      name,
      email,
      passwordHash,
      username: username ?? (await generateUsername(name)),
    },
    select: publicUserSelect,
  });

  // not awaited: a slow or broken mail server must not stop the signup
  sendVerificationEmail(user.id).catch((error) =>
    console.error("Could not send verification email:", error)
  );

  const tokens = await startSession(user);
  return { user, ...tokens };
};

export const loginUser = async ({ email, password }: LoginInput) => {
  const user = await prisma.user.findUnique({ where: { email } });

  // Always run bcrypt.compare even when the user is missing, using a dummy
  // hash, to keep response time constant and avoid a user-enumeration timing
  // side channel.
  const passwordHash =
    user?.passwordHash ??
    "$2a$12$0000000000000000000000000000000000000000000000000000";

  const valid = await bcrypt.compare(password, passwordHash);

  if (!user || !valid) {
    throw Unauthorized("Invalid email or password");
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  const tokens = await startSession(user);

  // remove the secret columns before sending the user back
  const {
    passwordHash: _hash,
    refreshToken: _rt,
    refreshTokenExpiresAt: _rtExpiry,
    ...safeUser
  } = user;
  return { user: safeUser, ...tokens };
};

// Swaps a refresh token for a new pair. The old one stops working right away.
export const refreshSession = async ({ refreshToken }: RefreshTokenInput) => {
  const invalid = () => Unauthorized("Invalid or expired refresh token");
  const oldHash = hashRefreshToken(refreshToken);

  const user = await prisma.user.findUnique({ where: { refreshToken: oldHash } });
  if (
    !user ||
    !user.isActive ||
    !user.refreshTokenExpiresAt ||
    user.refreshTokenExpiresAt < new Date()
  ) {
    throw invalid();
  }

  const newToken = createRefreshToken();

  // The update only works if the old hash is still there. So if two requests
  // use the same token at the same moment, only one of them wins.
  const result = await prisma.user.updateMany({
    where: { id: user.id, refreshToken: oldHash },
    data: {
      refreshToken: hashRefreshToken(newToken),
      refreshTokenExpiresAt: refreshTokenExpiry(),
    },
  });
  if (result.count === 0) {
    throw invalid();
  }

  const token = signAccessToken({ sub: user.id, email: user.email });
  return { token, refreshToken: newToken };
};

// Forgets the refresh token. An unknown token is not an error, because the
// user wanted to be logged out and they are.
export const logoutUser = async ({ refreshToken }: RefreshTokenInput) => {
  await prisma.user.updateMany({
    where: { refreshToken: hashRefreshToken(refreshToken) },
    data: { refreshToken: null, refreshTokenExpiresAt: null },
  });
  return { loggedOut: true };
};

export const getUserById = async (id: string) => {
  const user = await prisma.user.findUnique({
    where: { id },
    select: publicUserSelect,
  });
  if (!user) {
    throw NotFound("User not found");
  }
  return user;
};

export const updateProfile = async (userId: string, input: UpdateProfileInput) => {
  if (input.username) await ensureUsernameFree(input.username, userId);

  // Prisma skips fields that are undefined and clears fields that are null
  return prisma.user.update({
    where: { id: userId },
    data: {
      name: input.name,
      username: input.username,
      bio: input.bio,
      avatar: input.avatar,
      githubUrl: input.githubUrl,
      linkedinUrl: input.linkedinUrl,
    },
    select: publicUserSelect,
  });
};

// Changes the password and gives this browser new tokens. Because the refresh
// token is replaced, any other device is logged out.
export const changePassword = async (
  userId: string,
  { currentPassword, newPassword }: ChangePasswordInput
) => {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  // 400 and not 401, because 401 makes the website think the login expired
  if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw BadRequest("Current password is wrong");
  }

  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash: await bcrypt.hash(newPassword, env.BCRYPT_SALT_ROUNDS) },
  });
  return startSession(user);
};
