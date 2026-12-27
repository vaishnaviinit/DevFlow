import { useEffect, useRef } from "react";
import { io, type Socket } from "socket.io-client";
import { api } from "./api";
import { getSession } from "./session";

// One connection for the whole tab, shared by every screen that listens.

const SERVER = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000/api").replace(/\/api\/?$/, "");

type Listener = (workspaceId: string | null) => void;

const listeners = new Set<Listener>();
let socket: Socket | null = null;

const tellEveryone = (workspaceId: string | null) =>
  listeners.forEach((listener) => listener(workspaceId));

const connect = () => {
  let connectedBefore = false;
  let retry: ReturnType<typeof setTimeout>;

  // a function, so every reconnect sends the newest token
  const s = io(SERVER, { auth: (send) => send({ token: getSession()?.token }) });

  s.on("changed", ({ workspaceId }: { workspaceId: string }) => tellEveryone(workspaceId));

  // after a break we may have missed changes, so load everything again
  s.on("connect", () => {
    if (connectedBefore) tellEveryone(null);
    connectedBefore = true;
  });

  // The token ran out (or the server refused it). A normal API call renews
  // the token, then we connect again.
  const reconnectWithNewToken = () => {
    clearTimeout(retry);
    retry = setTimeout(async () => {
      if (socket !== s || !getSession()) return;
      await api("/auth/me").catch(() => undefined);
      if (socket === s) s.connect();
    }, 3000);
  };
  s.on("connect_error", () => {
    if (!s.active) reconnectWithNewToken();
  });
  s.on("disconnect", (reason) => {
    if (reason === "io server disconnect") reconnectWithNewToken();
  });

  return s;
};

// Calls "onChange" when something changes in a workspace. workspaceId is null
// when we do not know what changed and everything should be loaded again.
export const useLiveUpdates = (onChange: Listener) => {
  // always call the newest version of the function
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  });

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let pending: string | null | undefined;

    // many changes close together cause only one reload
    const listener: Listener = (workspaceId) => {
      pending = pending === undefined || pending === workspaceId ? workspaceId : null;
      clearTimeout(timer);
      timer = setTimeout(() => {
        latest.current(pending ?? null);
        pending = undefined;
      }, 250);
    };

    listeners.add(listener);
    socket ??= connect();

    return () => {
      clearTimeout(timer);
      listeners.delete(listener);
      // nobody is listening any more (logged out or left the app pages)
      if (listeners.size === 0) {
        socket?.disconnect();
        socket = null;
      }
    };
  }, []);
};
