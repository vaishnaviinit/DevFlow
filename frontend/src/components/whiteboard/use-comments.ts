import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { acquireSocket, releaseSocket } from "@/lib/realtime";
import type { BoardComment } from "@/lib/types";

// The comments of one board. The server only says "they changed", then we
// load them again.

// where a new thread will be pinned
export interface CommentSpot {
  x: number;
  y: number;
  elementId?: string;
  dx: number;
  dy: number;
}

export function useComments(workspaceId: string, boardId: string) {
  const [comments, setComments] = useState<BoardComment[]>([]);
  const [error, setError] = useState("");
  const base = `/workspaces/${workspaceId}/boards/${boardId}/comments`;

  const load = useCallback(() => {
    api<{ comments: BoardComment[] }>(base)
      .then((data) => setComments(data.comments))
      .catch((err: ApiError) => setError(err.message));
  }, [base]);

  useEffect(() => {
    const socket = acquireSocket();
    const onChanged = (event: { boardId: string }) => {
      if (event.boardId === boardId) load();
    };
    socket.on("board:comments", onChanged);
    socket.on("connect", load); // we may have missed some
    load();
    return () => {
      socket.off("board:comments", onChanged);
      socket.off("connect", load);
      releaseSocket();
    };
  }, [boardId, load]);

  // gives back the answer, or null when it failed (the error is shown)
  const send = async (path: string, method: string, body?: object) => {
    setError("");
    try {
      const data = await api<{ comment?: BoardComment }>(base + path, { method, body });
      load();
      return data;
    } catch (err) {
      setError((err as ApiError).message);
      return null;
    }
  };

  return {
    comments,
    error,
    start: (body: string, spot: CommentSpot) => send("", "POST", { body, ...spot }),
    reply: (parentId: string, body: string) => send("", "POST", { body, parentId }),
    edit: (id: string, body: string) => send(`/${id}`, "PATCH", { body }),
    resolve: (id: string, resolved: boolean) => send(`/${id}/resolved`, "PUT", { resolved }),
    remove: (id: string) => send(`/${id}`, "DELETE"),
  };
}
