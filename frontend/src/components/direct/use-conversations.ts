import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { acquireSocket, releaseSocket, request, useLiveUpdates } from "@/lib/realtime";
import type { Conversation } from "@/lib/types";

// The list of people on the left, and who of them is online.
export function useConversations(workspaceId: string) {
  const [conversations, setConversations] = useState<Conversation[] | null>(null);
  const [online, setOnline] = useState<string[]>([]);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api<{ conversations: Conversation[] }>(`/workspaces/${workspaceId}/direct`)
      .then((data) => {
        setConversations(data.conversations);
        setError("");
      })
      .catch((err: ApiError) => {
        // removed from the workspace, or it was deleted
        if (err.status === 403 || err.status === 404) setConversations(null);
        setError(err.message);
      });
  }, [workspaceId]);

  useEffect(() => {
    const socket = acquireSocket();
    const onPresence = (event: { workspaceId: string; userIds: string[] }) => {
      if (event.workspaceId === workspaceId) setOnline(event.userIds);
    };
    const onConnect = () => {
      load();
      request<{ userIds: string[] }>(socket, "presence:get", { workspaceId })
        .then((data) => setOnline(data.userIds))
        .catch(() => undefined);
    };
    // a new message or a "read" changes the order and the numbers
    const events = ["dm:message", "dm:updated", "notifications:changed"];
    events.forEach((event) => socket.on(event, load));
    socket.on("presence", onPresence);
    socket.on("connect", onConnect);

    if (socket.connected) onConnect();
    else load();

    return () => {
      events.forEach((event) => socket.off(event, load));
      socket.off("presence", onPresence);
      socket.off("connect", onConnect);
      releaseSocket();
    };
  }, [workspaceId, load]);

  // members joined or left
  useLiveUpdates((changedId) => {
    if (!changedId || changedId === workspaceId) load();
  });

  return { conversations, online, error };
}
