import { useMemo, useSyncExternalStore } from "react";
import type { User } from "./types";

// Who is logged in. We keep it in localStorage so a page reload does not
// log you out. (A cookie set by the server would be safer against bad
// scripts, we can move to that later.)

export interface Session {
  token: string;
  refreshToken: string;
  user: User;
}

const KEY = "devflow.session";
const CHANGED = "devflow-session-changed";

const readRaw = () => window.localStorage.getItem(KEY);

const parse = (raw: string | null): Session | null => {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Session;
  } catch {
    return null;
  }
};

export const getSession = () => parse(readRaw());

export const saveSession = (session: Session) => {
  window.localStorage.setItem(KEY, JSON.stringify(session));
  window.dispatchEvent(new Event(CHANGED));
};

// keep the same tokens, only refresh the saved name, email and so on
export const updateUser = (user: User) => {
  const session = getSession();
  if (session) saveSession({ ...session, user });
};

export const clearSession = () => {
  window.localStorage.removeItem(KEY);
  window.dispatchEvent(new Event(CHANGED));
};

// "storage" tells us when another tab logs in or out
const subscribe = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGED, onChange);
  };
};

// Gives undefined while the page is still loading (the server cannot see
// localStorage), null when logged out, or the session.
export const useSession = (): Session | null | undefined => {
  const raw = useSyncExternalStore(subscribe, readRaw, () => undefined);
  return useMemo(() => (raw === undefined ? undefined : parse(raw)), [raw]);
};
