import { prisma } from "../../config/prisma";
import { signAccessToken } from "../../utils/jwt";
import { createRefreshToken, hashRefreshToken, refreshTokenExpiry } from "../../utils/refresh-token";
import { NotFound, Unauthorized } from "../../utils/app-error";

// Every login makes its own session, so you can stay logged in on many
// devices. Ending a session stops its refresh token. An access token that was
// already given out keeps working until it expires (15 minutes by default).

// a person cannot pile up endless sessions, the oldest ones go first
const MAX_SESSIONS = 20;

export const startSession = async (user: { id: string; email: string }, userAgent?: string) => {
  const refreshToken = createRefreshToken();

  const session = await prisma.session.create({
    data: {
      userId: user.id,
      tokenHash: hashRefreshToken(refreshToken),
      userAgent: userAgent?.slice(0, 300),
      expiresAt: refreshTokenExpiry(),
    },
  });

  // clean up: expired sessions, and anything over the limit
  const extra = await prisma.session.findMany({
    where: { userId: user.id },
    orderBy: { lastUsedAt: "desc" },
    skip: MAX_SESSIONS,
    select: { id: true },
  });
  await prisma.session.deleteMany({
    where: {
      userId: user.id,
      OR: [{ expiresAt: { lt: new Date() } }, { id: { in: extra.map((s) => s.id) } }],
    },
  });

  const token = signAccessToken({ sub: user.id, email: user.email, sid: session.id });
  return { token, refreshToken };
};

// Swaps a refresh token for a new pair. The old one stops working right away.
export const refreshSession = async ({ refreshToken }: { refreshToken: string }) => {
  const invalid = () => Unauthorized("Invalid or expired refresh token");
  const oldHash = hashRefreshToken(refreshToken);

  const session = await prisma.session.findUnique({
    where: { tokenHash: oldHash },
    include: { user: { select: { id: true, email: true, isActive: true } } },
  });
  if (!session || !session.user.isActive || session.expiresAt < new Date()) {
    throw invalid();
  }

  const newToken = createRefreshToken();

  // The update only works if the old hash is still there. So if two requests
  // use the same token at the same moment, only one of them wins.
  const result = await prisma.session.updateMany({
    where: { id: session.id, tokenHash: oldHash },
    data: {
      tokenHash: hashRefreshToken(newToken),
      lastUsedAt: new Date(),
      expiresAt: refreshTokenExpiry(),
    },
  });
  if (result.count === 0) {
    throw invalid();
  }

  const { user } = session;
  const token = signAccessToken({ sub: user.id, email: user.email, sid: session.id });
  return { token, refreshToken: newToken };
};

// Logs out this device only. An unknown token is not an error, because the
// user wanted to be logged out and they are.
export const logoutSession = async ({ refreshToken }: { refreshToken: string }) => {
  await prisma.session.deleteMany({ where: { tokenHash: hashRefreshToken(refreshToken) } });
  return { loggedOut: true };
};

export const listSessions = async (userId: string, currentId?: string) => {
  const sessions = await prisma.session.findMany({
    where: { userId, expiresAt: { gt: new Date() } },
    orderBy: { lastUsedAt: "desc" },
    select: { id: true, userAgent: true, createdAt: true, lastUsedAt: true },
  });
  return sessions.map((s) => ({ ...s, current: s.id === currentId }));
};

export const endSession = async (userId: string, sessionId: string) => {
  // the userId in "where" means you can only end your own
  const result = await prisma.session.deleteMany({ where: { id: sessionId, userId } });
  if (result.count === 0) throw NotFound("Session not found");
  return { id: sessionId };
};

// keeps only the session you are using now
export const endOtherSessions = async (userId: string, currentId?: string) => {
  const result = await prisma.session.deleteMany({
    where: { userId, ...(currentId ? { id: { not: currentId } } : {}) },
  });
  return { ended: result.count };
};
