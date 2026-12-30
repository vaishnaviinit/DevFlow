import { api } from "./api";

// Turning push notifications on and off for this browser.

export type PushState = "unsupported" | "install-first" | "not-configured" | "blocked" | "off" | "on";

const supported = () =>
  "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

// An iPhone or iPad offers push only to a website added to the home screen.
// (A new iPad calls itself a Mac, but has a touch screen.)
const isApplePhone = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

// the browser wants the server's key as bytes
const toBytes = (base64: string) => {
  const padded = base64.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (base64.length % 4)) % 4);
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
};

const current = async () => {
  const registration = await navigator.serviceWorker.getRegistration("/");
  return registration?.pushManager.getSubscription() ?? null;
};

export const getPushState = async (): Promise<PushState> => {
  if (!supported()) {
    const installed = window.matchMedia("(display-mode: standalone)").matches;
    return isApplePhone() && !installed ? "install-first" : "unsupported";
  }
  const { publicKey } = await api<{ publicKey: string | null }>("/push/key");
  if (!publicKey) return "not-configured";
  if (Notification.permission === "denied") return "blocked";
  const subscription = await current();
  if (!subscription) return "off";
  // the browser may still be subscribed for an earlier login
  const { enabled } = await api<{ enabled: boolean }>("/push/status", {
    method: "POST",
    body: { endpoint: subscription.endpoint },
  });
  return enabled ? "on" : "off";
};

// call this from a click, or the browser will not ask for permission
export const enablePush = async (): Promise<PushState> => {
  if ((await Notification.requestPermission()) !== "granted") {
    return Notification.permission === "denied" ? "blocked" : "off";
  }
  const { publicKey } = await api<{ publicKey: string | null }>("/push/key");
  if (!publicKey) return "not-configured";

  await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  const registration = await navigator.serviceWorker.ready;
  // start fresh, an old subscription may use another key
  await (await registration.pushManager.getSubscription())?.unsubscribe();
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: toBytes(publicKey),
  });
  await api("/push/subscription", { method: "PUT", body: subscription.toJSON() });
  return "on";
};

export const disablePush = async (): Promise<PushState> => {
  const subscription = await current();
  if (subscription) {
    await api("/push/subscription", { method: "DELETE", body: { endpoint: subscription.endpoint } });
    await subscription.unsubscribe();
  }
  return "off";
};
