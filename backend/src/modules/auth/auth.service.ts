import bcrypt from "bcryptjs";
import { prisma } from "../../config/prisma";
import { env } from "../../config/env";
import { Conflict, Unauthorized, NotFound, BadRequest } from "../../utils/app-error";
import { sendVerificationEmail } from "./email-token.service";
import { generateUsername } from "../../utils/username";
import { startSession } from "./session.service";
import { publicUserSelect } from "./user.select";
import type {
  RegisterInput,
  LoginInput,
  UpdateProfileInput,
  ChangePasswordInput,
} from "./auth.validation";

// two people cannot have the same username
const ensureUsernameFree = async (username: string, myId?: string) => {
  const owner = await prisma.user.findUnique({ where: { username }, select: { id: true } });
  if (owner && owner.id !== myId) {
    throw Conflict("That username is taken");
  }
};

export const registerUser = async (
  { name, email, password, username }: RegisterInput,
  userAgent?: string
) => {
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

  const tokens = await startSession(user, userAgent);
  return { user, ...tokens };
};

export const loginUser = async ({ email, password }: LoginInput, userAgent?: string) => {
  const user = await prisma.user.findUnique({ where: { email } });

  // Always run bcrypt.compare even when the user is missing, using a dummy
  // hash, to keep response time constant and avoid a user-enumeration timing
  // side channel.
  const passwordHash =
    user?.passwordHash ??
    "$2a$12$0000000000000000000000000000000000000000000000000000";

  const valid = await bcrypt.compare(password, passwordHash);

  // accounts made with Google or GitHub have no password to check against
  if (!user || !user.passwordHash || !valid) {
    throw Unauthorized("Invalid email or password");
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  const tokens = await startSession(user, userAgent);

  // remove the secret column before sending the user back
  const { passwordHash: _hash, ...safeUser } = user;
  return { user: safeUser, ...tokens };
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
      emailNotifications: input.emailNotifications,
    },
    select: publicUserSelect,
  });
};

// Changes the password, logs out every device, and gives this browser a new
// session.
export const changePassword = async (
  userId: string,
  { currentPassword, newPassword }: ChangePasswordInput,
  userAgent?: string
) => {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (user && !user.passwordHash) {
    throw BadRequest("Your account has no password yet. Use \"Forgot password\" to set one.");
  }
  // 400 and not 401, because 401 makes the website think the login expired
  if (!user?.passwordHash || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw BadRequest("Current password is wrong");
  }

  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash: await bcrypt.hash(newPassword, env.BCRYPT_SALT_ROUNDS) },
  });
  await prisma.session.deleteMany({ where: { userId } });
  return startSession(user, userAgent);
};
