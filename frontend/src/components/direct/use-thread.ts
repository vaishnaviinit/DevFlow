import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { acquireSocket, releaseSocket } from "@/lib/realtime";
import type { Attachment, DirectMessage } from "@/lib/types";

// One private conversation. Messages are sent with normal requests, the
// socket only tells us about new and changed ones.

interface Page {
  messages: DirectMessage[];
  hasMore: boolean;
}

// a message you sent that the server has not confirmed yet
export interface Outgoing {
  clientId: string;
  body: string;
  attachments: Attachment[];
  error?: string;
}

const byTime = (a: DirectMessage, b: DirectMessage) =>
  a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);

// join two lists, the newer copy of a message wins
const merge = (old: DirectMessage[], incoming: DirectMessage[]) =>
  [...new Map([...old, ...incoming].map((m) => [m.id, m])).values()].sort(byTime);

export function useThread(workspaceId: string, myId: string, partnerId: string) {
  const [messages, setMessages] = useState<DirectMessage[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [outgoing, setOutgoing] = useState<Outgoing[]>([]);
  const [error, setError] = useState("");

  const base = `/workspaces/${workspaceId}/direct`;

  // newest messages. Also used after a reconnect to get what we missed.
  const loadLatest = useCallback(() => {
    api<Page>(`${base}/${partnerId}`)
      .then((page) => {
        setMessages((old) => {
          // if too much was missed there is a hole, so start again
          const overlaps = old?.some((m) => page.messages.some((n) => n.id === m.id));
          if (!old || !overlaps) {
            setHasMore(page.hasMore);
            // this answer may be older than a message we just sent or received,
            // so keep anything newer than what it holds
            const last = page.messages.at(-1);
            return merge(old?.filter((m) => !last || byTime(m, last) > 0) ?? [], page.messages);
          }
          return merge(old, page.messages);
        });
      })
      .catch((err: ApiError) => setError(err.message));
  }, [base, partnerId]);

  const loadOlder = async () => {
    if (!messages?.length) return;
    try {
      const page = await api<Page>(`${base}/${partnerId}?before=${messages[0].id}`);
      setMessages((old) => merge(page.messages, old ?? []));
      setHasMore(page.hasMore);
    } catch (err) {
      setError((err as ApiError).message);
    }
  };

  useEffect(() => {
    const socket = acquireSocket();

    // the server also sends messages of your other conversations
    const belongsHere = (m: DirectMessage) =>
      m.workspaceId === workspaceId &&
      ((m.sender.id === myId && m.recipientId === partnerId) ||
        (m.sender.id === partnerId && m.recipientId === myId));

    const onMessage = (message: DirectMessage) => {
      if (!belongsHere(message)) return;
      setMessages((old) => old && merge(old, [message]));
      setOutgoing((old) => old.filter((o) => o.clientId !== message.clientId));
    };
    const onUpdated = (message: DirectMessage) => {
      // only change messages we already show
      setMessages((old) => old && old.map((m) => (m.id === message.id ? message : m)));
    };

    socket.on("dm:message", onMessage);
    socket.on("dm:updated", onUpdated);
    socket.on("connect", loadLatest);
    loadLatest();

    return () => {
      socket.off("dm:message", onMessage);
      socket.off("dm:updated", onUpdated);
      socket.off("connect", loadLatest);
      releaseSocket();
    };
  }, [workspaceId, myId, partnerId, loadLatest]);

  // Messages from the other person count as read once they are on screen.
  const newestFromThem = messages?.findLast((m) => m.sender.id === partnerId)?.id;
  const readUpTo = useRef<string | undefined>(undefined);
  useEffect(() => {
    const markRead = () => {
      if (!newestFromThem || newestFromThem === readUpTo.current || document.hidden) return;
      readUpTo.current = newestFromThem;
      api(`${base}/${partnerId}/read`, { method: "POST" }).catch(() => {
        readUpTo.current = undefined; // try again next time
      });
    };
    markRead();
    document.addEventListener("visibilitychange", markRead);
    return () => document.removeEventListener("visibilitychange", markRead);
  }, [newestFromThem, base, partnerId]);

  // Shows the message right away, then waits for the server. Trying again
  // uses the same clientId, so it can never be saved twice.
  const deliver = async ({ clientId, body, attachments }: Outgoing) => {
    setOutgoing((old) => [...old.filter((o) => o.clientId !== clientId), { clientId, body, attachments }]);
    try {
      const { message } = await api<{ message: DirectMessage }>(`${base}/${partnerId}`, {
        method: "POST",
        body: { clientId, body, attachmentIds: attachments.map((a) => a.id) },
      });
      setMessages((old) => old && merge(old, [message]));
      setOutgoing((old) => old.filter((o) => o.clientId !== clientId));
    } catch (err) {
      setOutgoing((old) =>
        old.map((o) => (o.clientId === clientId ? { ...o, error: (err as Error).message } : o))
      );
    }
  };

  // edit and delete: errors are shown at the top
  const change = async (messageId: string, method: "PATCH" | "DELETE", body?: object) => {
    setError("");
    try {
      const { message } = await api<{ message: DirectMessage }>(`${base}/messages/${messageId}`, {
        method,
        body,
      });
      setMessages((old) => old && old.map((m) => (m.id === message.id ? message : m)));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return {
    messages,
    hasMore,
    outgoing,
    error,
    loadOlder,
    send: (body: string, attachments: Attachment[]) =>
      deliver({ clientId: crypto.randomUUID(), body, attachments }),
    retry: (o: Outgoing) => deliver(o),
    edit: (messageId: string, body: string) => change(messageId, "PATCH", { body }),
    remove: (messageId: string) => change(messageId, "DELETE"),
  };
}
