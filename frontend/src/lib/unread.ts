import { useEffect, useState } from "react";
import { api } from "./api";
import { acquireSocket, releaseSocket } from "./realtime";

// The numbers on the bell and on each workspace chat.

export interface Unread {
  notifications: number;
  chat: Record<string, number>; // workspace id -> unread messages
  direct: Record<string, number>; // workspace id -> unread private messages
}

export const useUnread = () => {
  const [unread, setUnread] = useState<Unread>({ notifications: 0, chat: {}, direct: {} });

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let active = true;
    let latest = 0;

    // wait a moment, so many messages cause only one request
    const load = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const mine = ++latest;
        api<Unread>("/notifications/unread")
          .then((data) => active && mine === latest && setUnread(data))
          .catch(() => undefined); // a badge is not worth an error message
      }, 200);
    };

    const socket = acquireSocket();
    const events = ["connect", "notifications:changed", "chat:message", "chat:updated", "dm:message", "dm:updated"];
    events.forEach((event) => socket.on(event, load));
    load();

    return () => {
      active = false;
      clearTimeout(timer);
      events.forEach((event) => socket.off(event, load));
      releaseSocket();
    };
  }, []);

  return unread;
};
