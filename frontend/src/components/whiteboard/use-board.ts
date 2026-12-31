import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import { acquireSocket, releaseSocket, request } from "@/lib/realtime";
import { downloadFile } from "@/lib/api";
import type { BoardElement, ElementData, Elements } from "./types";

// Everything about sharing the board: loading, saving, undo, and who is here.

export interface BoardInfo {
  id: string;
  workspaceId: string;
  title: string;
  canEdit: boolean;
  manages: boolean; // the creator, an admin or the owner
}

export interface Peer {
  socketId: string;
  userId: string;
  name: string;
  avatar?: string | null;
  cursor?: { x: number; y: number };
  selection?: string[];
}

// one thing you did, kept so you can undo it
interface Step {
  id: string;
  before: ElementData | null; // null = it did not exist
  after: ElementData | null; // null = deleted
  version: number; // version after your change
}

export const newId = () => crypto.randomUUID();

export function useBoard(boardId: string) {
  const [board, setBoard] = useState<BoardInfo | null>(null);
  const [elements, setElements] = useState<Elements>({});
  const [previews, setPreviews] = useState<Record<string, BoardElement[]>>({});
  const [peers, setPeers] = useState<Peer[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [connected, setConnected] = useState(false);
  const [history, setHistory] = useState<{ undo: Step[][]; redo: Step[][] }>({ undo: [], redo: [] });

  // refs always hold the newest value, also between two renders
  const items = useRef<Elements>({});
  const historyRef = useRef(history);
  const pending = useRef(new Map<string, BoardElement>()); // not yet confirmed
  const socketRef = useRef<Socket | null>(null);
  const flushing = useRef(false);
  const ready = useRef(false);
  const editable = useRef(false); // false: you may only look

  const put = useCallback((list: BoardElement[]) => {
    items.current = { ...items.current };
    for (const element of list) items.current[element.id] = element;
    setElements(items.current);
  }, []);

  // Sends everything not yet saved, a few at a time. If the connection is
  // gone the changes stay in "pending" and are sent after reconnecting.
  const flush = useCallback(async () => {
    const socket = socketRef.current;
    if (!socket?.connected || !ready.current || flushing.current) return;
    flushing.current = true;
    setSaving(true);
    try {
      while (pending.current.size > 0) {
        // keep each message well under the server's size limit
        const batch: BoardElement[] = [];
        let size = 0;
        for (const element of pending.current.values()) {
          size += JSON.stringify(element).length;
          if (batch.length > 0 && (size > 200_000 || batch.length >= 100)) break;
          batch.push(element);
        }
        const { current } = await request<{ current: BoardElement[] }>(socket, "board:ops", { boardId, elements: batch });
        for (const element of batch) {
          // you may have changed it again while we were waiting
          if (pending.current.get(element.id)?.version === element.version) pending.current.delete(element.id);
        }
        // someone else won: take the server's copy
        if (current.length) put(current);
      }
      setError("");
    } catch (err) {
      setError((err as Error).message);
    }
    flushing.current = false;
    setSaving(pending.current.size > 0);
  }, [boardId, put]);

  useEffect(() => {
    const socket = acquireSocket();
    socketRef.current = socket;

    const join = async () => {
      setConnected(true);
      try {
        const data = await request<{ board: BoardInfo; elements: BoardElement[] }>(socket, "board:join", { boardId });
        setBoard(data.board);
        editable.current = data.board.canEdit;
        // you may only look now, so unsaved changes are dropped
        if (!data.board.canEdit) pending.current.clear();
        const next: Elements = Object.fromEntries(data.elements.map((e) => [e.id, e]));
        // keep our unsaved changes if they are newer
        for (const mine of pending.current.values()) {
          if (!next[mine.id] || next[mine.id].version < mine.version) next[mine.id] = mine;
        }
        items.current = next;
        setElements(next);
        ready.current = true;
        setError("");
        flush();
      } catch (err) {
        setError((err as Error).message);
      }
    };

    const mine = (event: { boardId: string }) => event.boardId === boardId;

    const onOps = (event: { boardId: string; elements: BoardElement[] }) => {
      if (!mine(event)) return;
      put(event.elements.filter((e) => !items.current[e.id] || items.current[e.id].version < e.version));
      const ids = new Set(event.elements.map((e) => e.id));
      setPreviews((old) =>
        Object.fromEntries(Object.entries(old).map(([key, list]) => [key, list.filter((e) => !ids.has(e.id))]))
      );
    };
    const onPreview = (event: { boardId: string; socketId: string; elements: BoardElement[] }) => {
      if (mine(event)) setPreviews((old) => ({ ...old, [event.socketId]: event.elements }));
    };
    const onUsers = (event: { boardId: string; users: Peer[] }) => {
      if (!mine(event)) return;
      setPeers((old) =>
        event.users
          .filter((u) => u.socketId !== socket.id)
          .map((u) => ({ ...old.find((o) => o.socketId === u.socketId), ...u }))
      );
      const here = new Set(event.users.map((u) => u.socketId));
      setPreviews((old) => Object.fromEntries(Object.entries(old).filter(([key]) => here.has(key))));
    };
    const updatePeer = (socketId: string, changes: Partial<Peer>) =>
      setPeers((old) => old.map((p) => (p.socketId === socketId ? { ...p, ...changes } : p)));
    const onCursor = (e: { boardId: string; socketId: string; x: number; y: number }) => {
      if (mine(e)) updatePeer(e.socketId, { cursor: { x: e.x, y: e.y } });
    };
    const onSelection = (e: { boardId: string; socketId: string; ids: string[] }) => {
      if (mine(e)) updatePeer(e.socketId, { selection: e.ids });
    };
    const onDisconnect = () => {
      ready.current = false;
      setConnected(false);
    };
    // the board may have been deleted, or we were removed
    const onChanged = () => {
      request<{ board: BoardInfo }>(socket, "board:join", { boardId })
        .then((data) => {
          // who may draw can change while the board is open
          if (data.board.canEdit !== editable.current) join();
          else setBoard(data.board);
        })
        .catch((err: Error) => setError(err.message));
    };

    socket.on("connect", join);
    socket.on("disconnect", onDisconnect);
    socket.on("board:ops", onOps);
    socket.on("board:preview", onPreview);
    socket.on("board:users", onUsers);
    socket.on("board:cursor", onCursor);
    socket.on("board:selection", onSelection);
    socket.on("changed", onChanged);
    if (socket.connected) join();

    return () => {
      ready.current = false;
      if (socket.connected) socket.emit("board:leave", {});
      socket.off("connect", join);
      socket.off("disconnect", onDisconnect);
      socket.off("board:ops", onOps);
      socket.off("board:preview", onPreview);
      socket.off("board:users", onUsers);
      socket.off("board:cursor", onCursor);
      socket.off("board:selection", onSelection);
      socket.off("changed", onChanged);
      releaseSocket();
    };
  }, [boardId, flush, put]);

  // warn before closing the tab with unsaved work
  useEffect(() => {
    if (!saving) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saving]);

  const apply = useCallback(
    (changes: { id: string; data: ElementData | null }[]) => {
      if (!editable.current) return []; // view only
      const list = changes.flatMap(({ id, data }): BoardElement[] => {
        const old = items.current[id];
        if (!old && !data) return [];
        return [{ id, version: (old?.version ?? 0) + 1, deleted: !data, data: data ?? old.data }];
      });
      list.forEach((e) => pending.current.set(e.id, e));
      put(list);
      flush();
      return list;
    },
    [flush, put]
  );

  const setSteps = (next: { undo: Step[][]; redo: Step[][] }) => {
    historyRef.current = next;
    setHistory(next);
  };

  const currentData = (id: string) => {
    const element = items.current[id];
    return element && !element.deleted ? element.data : null;
  };

  // every change you make goes through here. data null means delete.
  const commit = (changes: { id: string; data: ElementData | null }[]) => {
    if (changes.length === 0) return;
    const before = new Map(changes.map((c) => [c.id, currentData(c.id)]));
    const saved = apply(changes);
    const step = saved.map((e) => ({
      id: e.id,
      before: before.get(e.id) ?? null,
      after: e.deleted ? null : e.data,
      version: e.version,
    }));
    setSteps({ undo: [...historyRef.current.undo.slice(-99), step], redo: [] });
  };

  // Undo only your own work. If a teammate changed that item after you,
  // we leave their version alone.
  const travel = (from: "undo" | "redo") => {
    const to = from === "undo" ? "redo" : "undo";
    const stack = [...historyRef.current[from]];
    const step = stack.pop();
    if (!step) return;
    const usable = step.filter((s) => items.current[s.id]?.version === s.version);
    const saved = apply(usable.map((s) => ({ id: s.id, data: from === "undo" ? s.before : s.after })));
    const versions = new Map(saved.map((e) => [e.id, e.version]));
    const moved = usable.map((s) => ({ ...s, version: versions.get(s.id) ?? s.version }));
    // other steps about the same items must now expect the new version
    const rest = stack.map((entries) =>
      entries.map((s) => ({ ...s, version: versions.get(s.id) ?? s.version }))
    );
    const next = { ...historyRef.current };
    next[from] = rest;
    if (moved.length) next[to] = [...next[to], moved];
    setSteps(next);
  };

  // live, not saved: what you are dragging, your mouse, your selection
  const send = useCallback(
    (event: "board:preview" | "board:cursor" | "board:selection", payload: object) => {
      const socket = socketRef.current;
      if (socket?.connected && ready.current) socket.emit(event, { boardId, ...payload });
    },
    [boardId]
  );

  const visible = useMemo(() => {
    const merged: Elements = { ...elements };
    for (const list of Object.values(previews)) for (const e of list) merged[e.id] = e;
    return merged;
  }, [elements, previews]);

  return {
    board,
    elements: visible,
    peers,
    error,
    setError,
    saving,
    connected,
    commit,
    undo: () => travel("undo"),
    redo: () => travel("redo"),
    canUndo: history.undo.length > 0,
    canRedo: history.redo.length > 0,
    send,
  };
}

// Pictures need the login to download, so we load them ourselves and keep
// them as data addresses (those also work in the exported image).
export function useImages(elements: Elements) {
  const [images, setImages] = useState<Record<string, string>>({});
  const asked = useRef(new Set<string>());

  useEffect(() => {
    for (const { data, deleted } of Object.values(elements)) {
      const id = data.fileId;
      if (!id || deleted || asked.current.has(id)) continue;
      asked.current.add(id);
      downloadFile(id)
        .then((blob) => {
          const reader = new FileReader();
          reader.onload = () => setImages((old) => ({ ...old, [id]: String(reader.result) }));
          reader.readAsDataURL(blob);
        })
        // try again on the next change
        .catch(() => setTimeout(() => asked.current.delete(id), 3000));
    }
  }, [elements]);

  return images;
}
