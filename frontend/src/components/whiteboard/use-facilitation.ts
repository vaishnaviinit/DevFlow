import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { acquireSocket, releaseSocket } from "@/lib/realtime";

// The shared timer and voting of one board. Like comments: the server says
// "it changed" and we load it again.

export interface Voting {
  open: boolean;
  perPerson: number;
  used: number;
  mine: Record<string, number>; // item id -> my votes
  voters: number;
  totals: Record<string, number> | null; // only after the vote has ended
}

export function useFacilitation(workspaceId: string, boardId: string) {
  const [voting, setVoting] = useState<Voting | null>(null);
  const [endsAt, setEndsAt] = useState<number | null>(null); // on this computer's clock
  const [error, setError] = useState("");
  const base = `/workspaces/${workspaceId}/boards/${boardId}/session`;

  const load = useCallback(() => {
    api<{ timerMs: number | null; voting: Voting | null }>(base)
      .then((data) => {
        setVoting(data.voting);
        setEndsAt(data.timerMs === null ? null : Date.now() + data.timerMs);
      })
      .catch((err: ApiError) => setError(err.message));
  }, [base]);

  useEffect(() => {
    const socket = acquireSocket();
    const onChanged = (event: { boardId: string }) => {
      if (event.boardId === boardId) load();
    };
    socket.on("board:session", onChanged);
    socket.on("connect", load); // we may have missed some
    load();
    return () => {
      socket.off("board:session", onChanged);
      socket.off("connect", load);
      releaseSocket();
    };
  }, [boardId, load]);

  const send = async (path: string, method: string, body?: object) => {
    setError("");
    try {
      await api(base + path, { method, body });
    } catch (err) {
      setError((err as ApiError).message);
    }
    load();
  };

  return {
    voting,
    endsAt,
    error,
    setTimer: (seconds: number) => send("/timer", "PUT", { seconds }),
    startVoting: (votesPerPerson: number) => send("/voting", "POST", { votesPerPerson }),
    endVoting: () => send("/voting/end", "POST"),
    clearVoting: () => send("/voting", "DELETE"),
    vote: (elementId: string, delta: 1 | -1) => send("/votes", "POST", { elementId, delta }),
  };
}
