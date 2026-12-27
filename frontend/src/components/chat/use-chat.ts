import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import { api, ApiError } from "@/lib/api";
import { acquireSocket, releaseSocket, request, useLiveUpdates } from "@/lib/realtime";
import type { Attachment, ChatMessage, Member, Role, Workspace } from "@/lib/types";

// All the chat logic. The screen (chat.tsx) only draws what this returns.

interface Page {
  messages: ChatMessage[];
  hasMore: boolean;
}

// a message you sent that the server has not confirmed yet
export interface Outgoing {
  clientId: string;
  body: string;
  attachments: Attachment[];
  error?: string;
}

const byTime = (a: ChatMessage, b: ChatMessage) =>
  a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);

// join two lists, the newer copy of a message wins
const merge = (old: ChatMessage[], incoming: ChatMessage[]) =>
  [...new Map([...old, ...incoming].map((m) => [m.id, m])).values()].sort(byTime);

export function useChat(workspaceId: string) {
  const socketRef = useRef<Socket | null>(null);
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [outgoing, setOutgoing] = useState<Outgoing[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [workspace, setWorkspace] = useState<(Workspace & { role: Role }) | null>(null);
  const [online, setOnline] = useState<string[]>([]);
  const [typing, setTyping] = useState<string[]>([]); // user ids
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState("");

  const base = `/workspaces/${workspaceId}`;

  const fail = useCallback((err: ApiError) => {
    // removed from the workspace, or it was deleted
    if (err.status === 403 || err.status === 404) setMessages(null);
    setError(err.message);
  }, []);

  const loadPeople = useCallback(() => {
    Promise.all([
      api<{ workspace: Workspace }>(base),
      api<{ members: Member[] }>(`${base}/members`),
    ])
      .then(([w, m]) => {
        setWorkspace(w.workspace);
        setMembers(m.members);
      })
      .catch(fail);
  }, [base, fail]);

  // newest messages. Also used after a reconnect to get what we missed.
  const loadLatest = useCallback(() => {
    api<Page>(`${base}/messages`)
      .then((page) => {
        setMessages((old) => {
          // if too much was missed there is a hole, so start again
          const overlaps = old?.some((m) => page.messages.some((n) => n.id === m.id));
          if (!old || !overlaps) {
            setHasMore(page.hasMore);
            return page.messages;
          }
          return merge(old, page.messages);
        });
      })
      .catch(fail);
  }, [base, fail]);

  const loadOlder = async () => {
    if (!messages?.length) return;
    try {
      const page = await api<Page>(`${base}/messages?before=${messages[0].id}`);
      setMessages((old) => merge(page.messages, old ?? []));
      setHasMore(page.hasMore);
    } catch (err) {
      setError((err as ApiError).message);
    }
  };

  useEffect(() => {
    const socket = acquireSocket();
    socketRef.current = socket;
    const typingTimers = new Map<string, ReturnType<typeof setTimeout>>();

    const stopTyping = (userId: string) => {
      clearTimeout(typingTimers.get(userId));
      setTyping((old) => old.filter((id) => id !== userId));
    };

    const onMessage = (message: ChatMessage) => {
      if (message.workspaceId !== workspaceId) return;
      setMessages((old) => old && merge(old, [message]));
      setOutgoing((old) => old.filter((o) => o.clientId !== message.clientId));
      stopTyping(message.sender.id);
    };

    const onUpdated = (message: ChatMessage) => {
      // only change messages we already show
      setMessages((old) => old && old.map((m) => (m.id === message.id ? message : m)));
    };

    const onTyping = (event: { workspaceId: string; userId: string; isTyping: boolean }) => {
      if (event.workspaceId !== workspaceId) return;
      stopTyping(event.userId);
      if (!event.isTyping) return;
      setTyping((old) => [...old, event.userId]);
      // forget it if "stopped typing" never arrives
      typingTimers.set(event.userId, setTimeout(() => stopTyping(event.userId), 4000));
    };

    const onPresence = (event: { workspaceId: string; userIds: string[] }) => {
      if (event.workspaceId === workspaceId) setOnline(event.userIds);
    };

    const onConnect = () => {
      setConnected(true);
      loadLatest();
      request<{ userIds: string[] }>(socket, "presence:get", { workspaceId })
        .then((data) => setOnline(data.userIds))
        .catch(() => undefined);
    };
    const onDisconnect = () => setConnected(false);

    socket.on("chat:message", onMessage);
    socket.on("chat:updated", onUpdated);
    socket.on("chat:typing", onTyping);
    socket.on("presence", onPresence);
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);

    // history shows even if the socket is slow to connect
    loadPeople();
    if (socket.connected) onConnect();
    else loadLatest();

    return () => {
      socket.off("chat:message", onMessage);
      socket.off("chat:updated", onUpdated);
      socket.off("chat:typing", onTyping);
      socket.off("presence", onPresence);
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      typingTimers.forEach(clearTimeout);
      releaseSocket();
    };
  }, [workspaceId, loadPeople, loadLatest]);

  // While the chat is open on screen, new messages count as read.
  const newestId = messages?.at(-1)?.id;
  const readUpTo = useRef<string | undefined>(undefined);
  useEffect(() => {
    const markRead = () => {
      if (!newestId || newestId === readUpTo.current || document.hidden) return;
      readUpTo.current = newestId;
      api(`${base}/messages/read`, { method: "POST" }).catch(() => {
        readUpTo.current = undefined; // try again next time
      });
    };
    markRead();
    document.addEventListener("visibilitychange", markRead);
    return () => document.removeEventListener("visibilitychange", markRead);
  }, [newestId, base]);

  // members joined, left or changed role
  useLiveUpdates((changedId) => {
    if (!changedId || changedId === workspaceId) loadPeople();
  });

  // Shows the message right away, then waits for the server. Trying again
  // uses the same clientId, so it can never be saved twice.
  const deliver = async ({ clientId, body, attachments }: Outgoing) => {
    const socket = socketRef.current!;
    setOutgoing((old) => [...old.filter((o) => o.clientId !== clientId), { clientId, body, attachments }]);
    try {
      const message = await request<ChatMessage>(socket, "chat:send", {
        workspaceId,
        clientId,
        body,
        attachmentIds: attachments.map((a) => a.id),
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
  const change = async (event: "chat:edit" | "chat:delete", payload: object) => {
    setError("");
    try {
      const message = await request<ChatMessage>(socketRef.current!, event, payload);
      setMessages((old) => old && old.map((m) => (m.id === message.id ? message : m)));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const sendTyping = (isTyping: boolean) => {
    // no point sending this while offline
    if (socketRef.current?.connected) {
      socketRef.current.emit("chat:typing", { workspaceId, isTyping });
    }
  };

  return {
    workspace,
    members,
    messages,
    hasMore,
    outgoing,
    online,
    typing,
    connected,
    error,
    loadOlder,
    send: (body: string, attachments: Attachment[]) =>
      deliver({ clientId: crypto.randomUUID(), body, attachments }),
    retry: (o: Outgoing) => deliver(o),
    edit: (messageId: string, body: string) => change("chat:edit", { messageId, body }),
    remove: (messageId: string) => change("chat:delete", { messageId }),
    sendTyping,
  };
}
