import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { OAuthProvider, Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { env } from "../../config/env";
import { AppError, BadRequest, Conflict, Forbidden } from "../../utils/app-error";
import { generateUsername } from "../../utils/username";
import { startSession } from "./session.service";
import { authorizeUrl, fetchProfile, isProviderConfigured, type Profile, type Provider } from "./oauth.client";
import { publicUserSelect } from "./user.select";

export const getProviders = () => ({
  google: isProviderConfigured("google"),
  github: isProviderConfigured("github"),
});

const ensureConfigured = (provider: Provider) => {
  if (!isProviderConfigured(provider)) {
    throw new AppError("This sign in method is not set up on this server", 503);
  }
};

// "state" goes to the provider and comes back. It is signed, and the website
// also checks that it is the one it started with. Together this stops someone
// from logging you into THEIR account.
const sign = (text: string) =>
  createHmac("sha256", env.JWT_SECRET).update(`oauth-login:${text}`).digest("base64url");

export const getLoginUrl = (provider: Provider) => {
  ensureConfigured(provider);
  const payload = `login.${provider}.${Date.now() + 10 * 60 * 1000}.${randomBytes(16).toString("hex")}`;
  const state = `${payload}.${sign(payload)}`;
  return { url: authorizeUrl(provider, state), state };
};

const checkState = (state: string, provider: Provider) => {
  const [kind, name, expires, , signature = ""] = state.split(".");
  const expected = Buffer.from(sign(state.slice(0, state.lastIndexOf("."))));
  const given = Buffer.from(signature);
  const ok =
    given.length === expected.length &&
    timingSafeEqual(given, expected) &&
    kind === "login" &&
    name === provider &&
    Number(expires) > Date.now();
  if (!ok) throw BadRequest("This sign in has expired, please start again");
};

// Finds the DevFlow user for a Google or GitHub account, or makes one.
const findOrCreateUser = async (provider: OAuthProvider, profile: Profile) => {
  const link = await prisma.oAuthAccount.findUnique({
    where: { provider_providerId: { provider, providerId: profile.providerId } },
    include: { user: true },
  });
  if (link) return link.user;

  const email = profile.email.trim().toLowerCase();
  const account = { provider, providerId: profile.providerId };
  const existing = await prisma.user.findUnique({ where: { email } });

  if (!existing) {
    const name = (profile.name.trim() || email.split("@")[0]).slice(0, 60);
    return prisma.user.create({
      data: {
        name,
        email,
        username: await generateUsername(name),
        emailVerifiedAt: new Date(), // the provider already confirmed it
        oauthAccounts: { create: account },
      },
    });
  }

  if (existing.emailVerifiedAt) {
    await prisma.oAuthAccount.create({ data: { ...account, userId: existing.id } });
    return existing;
  }

  // Someone made an account with this address but never confirmed it. It may
  // not have been the owner of the address, so whatever they could use to get
  // back in is removed: password, devices, email links and GitHub connection.
  const [, , , user] = await prisma.$transaction([
    prisma.session.deleteMany({ where: { userId: existing.id } }),
    prisma.emailToken.deleteMany({ where: { userId: existing.id } }),
    prisma.githubConnection.deleteMany({ where: { userId: existing.id } }),
    prisma.user.update({
      where: { id: existing.id },
      data: {
        passwordHash: null,
        emailVerifiedAt: new Date(),
        oauthAccounts: { create: account },
      },
    }),
  ]);
  return user;
};

export const finishLogin = async (
  provider: Provider,
  { code, state }: { code: string; state: string },
  userAgent?: string
) => {
  ensureConfigured(provider);
  checkState(state, provider);
  const profile = await fetchProfile(provider, code);

  let user;
  try {
    user = await findOrCreateUser(provider === "google" ? "GOOGLE" : "GITHUB", profile);
  } catch (error) {
    // P2002: this email is already linked to another account of this provider
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw Conflict("This email is already linked to a different account of this provider");
    }
    throw error;
  }
  if (!user.isActive) throw Forbidden("This account is turned off");

  const safeUser = await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
    select: publicUserSelect,
  });
  return { user: safeUser, ...(await startSession(user, userAgent)) };
};
