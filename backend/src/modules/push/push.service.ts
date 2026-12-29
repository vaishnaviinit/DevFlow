import webpush from "web-push";
import { prisma } from "../../config/prisma";
import { env } from "../../config/env";
import { AppError, BadRequest } from "../../utils/app-error";

// Web push: the browser gives us an address at its push service (Google,
// Mozilla, Apple or Microsoft). We send an encrypted message there, and the
// browser shows it even when DevFlow is closed.

const MAX_PER_USER = 20;

// We post to the address the browser gave us, so only known push services are
// accepted. Otherwise someone could make our server call any address.
const hosts = [
  "fcm.googleapis.com",
  "push.services.mozilla.com",
  "push.apple.com",
  "notify.windows.com",
  ...env.PUSH_ALLOWED_HOSTS.split(",").map((h) => h.trim()).filter(Boolean),
];

const isPushService = (endpoint: string) => {
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && hosts.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`));
  } catch {
    return false;
  }
};

export const isConfigured = () => Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);

export const getPublicKey = () => ({ publicKey: isConfigured() ? env.VAPID_PUBLIC_KEY! : null });

export const hasSubscription = async (sessionId: string, endpoint: string) => ({
  enabled: Boolean(await prisma.pushSubscription.findFirst({ where: { endpoint, sessionId } })),
});

export const subscribe = async (
  userId: string,
  sessionId: string,
  input: { endpoint: string; keys: { p256dh: string; auth: string } }
) => {
  if (!isConfigured()) throw new AppError("Push notifications are not set up on this server", 503);
  if (!isPushService(input.endpoint)) throw BadRequest("This push service is not supported");
  // the session may have been ended on another device
  if (!(await prisma.session.findFirst({ where: { id: sessionId, userId } }))) {
    throw new AppError("Please log in again", 401);
  }

  const data = { userId, sessionId, p256dh: input.keys.p256dh, auth: input.keys.auth };
  // one browser has one address: if someone else used it before, it is yours now
  await prisma.pushSubscription.upsert({
    where: { endpoint: input.endpoint },
    create: { endpoint: input.endpoint, ...data },
    update: data,
  });

  const extra = await prisma.pushSubscription.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    skip: MAX_PER_USER,
    select: { id: true },
  });
  await prisma.pushSubscription.deleteMany({ where: { id: { in: extra.map((s) => s.id) } } });
  return { enabled: true };
};

export const unsubscribe = async (userId: string, endpoint: string) => {
  await prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
  return { enabled: false };
};

export interface PushMessage {
  title: string;
  body: string;
  url: string; // a page of the website, starting with "/"
  tag: string; // a newer message with the same tag replaces the older one
}

export const sendPush = async (userIds: string[], message: PushMessage) => {
  if (!isConfigured() || userIds.length === 0) return;

  const subscriptions = await prisma.pushSubscription.findMany({
    // not to a device whose login has run out
    where: { userId: { in: userIds }, session: { expiresAt: { gt: new Date() } } },
  });
  const payload = JSON.stringify({ ...message, body: message.body.slice(0, 140) });

  await Promise.all(
    subscriptions.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          payload,
          {
            vapidDetails: {
              subject: env.VAPID_SUBJECT,
              publicKey: env.VAPID_PUBLIC_KEY!,
              privateKey: env.VAPID_PRIVATE_KEY!,
            },
            TTL: 24 * 60 * 60, // keep trying for a day if the device is off
            timeout: 10_000,
          }
        );
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        // the browser cancelled it, so forget this address
        if (status === 404 || status === 410) {
          await prisma.pushSubscription.deleteMany({ where: { id: s.id } });
        } else {
          console.error("Push failed:", status ?? (error as Error).message);
        }
      }
    })
  );
};
