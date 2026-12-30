import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { acquireSocket, releaseSocket, useLiveUpdates } from "@/lib/realtime";
import type { Channel, Member, Role, Workspace } from "@/lib/types";

// The workspace, its people and the list of channels beside the chat.

export function useChannels(workspaceId: string) {
  const [workspace, setWorkspace] = useState<(Workspace & { role: Role }) | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [generalUnread, setGeneralUnread] = useState(0);
  const [error, setError] = useState("");

  const base = `/workspaces/${workspaceId}`;

  const loadChannels = useCallback(
    () =>
      api<{ channels: Channel[]; generalUnread: number }>(`${base}/channels`)
        .then((data) => {
          setChannels(data.channels);
          setGeneralUnread(data.generalUnread);
        })
        .catch((err: ApiError) => setError(err.message)),
    [base]
  );

  const load = useCallback(() => {
    Promise.all([
      api<{ workspace: Workspace & { role: Role } }>(base),
      api<{ members: Member[] }>(`${base}/members`),
    ])
      .then(([w, m]) => {
        setWorkspace(w.workspace);
        setMembers(m.members);
      })
      .catch((err: ApiError) => setError(err.message));
    loadChannels();
  }, [base, loadChannels]);

  useEffect(() => {
    load();

    // the unread numbers change with new messages and when you read them
    let timer: ReturnType<typeof setTimeout>;
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(loadChannels, 300);
    };
    const events = ["connect", "chat:message", "chat:updated", "notifications:changed"];
    const socket = acquireSocket();
    events.forEach((event) => socket.on(event, later));
    return () => {
      clearTimeout(timer);
      events.forEach((event) => socket.off(event, later));
      releaseSocket();
    };
  }, [load, loadChannels]);

  // someone joined or left, or a channel was added, renamed or removed
  useLiveUpdates((changedId) => {
    if (!changedId || changedId === workspaceId) load();
  });

  return { workspace, members, channels, generalUnread, error, reload: loadChannels };
}
