"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, ApiError } from "@/lib/api";
import { useLiveUpdates } from "@/lib/realtime";
import type { Role } from "@/lib/types";
import { AppNav } from "../app-nav";
import { Button, ErrorNote, Field, Modal } from "../ui";
import { AccessDialog } from "./access-dialog";
import { toast } from "@/components/toast";

// All whiteboards of one workspace.

interface Board {
  id: string;
  title: string;
  createdBy: string;
  viewOnlyIds: string[];
  updatedAt: string;
}

export function BoardList({ workspaceId, userId }: { workspaceId: string; userId: string }) {
  const [boards, setBoards] = useState<Board[] | null>(null);
  const [workspace, setWorkspace] = useState<{ name: string; role: Role } | null>(null);
  const [error, setError] = useState("");
  // the popup: a new board, renaming one, or closed
  const [editing, setEditing] = useState<Board | "new" | null>(null);
  const [confirmId, setConfirmId] = useState("");
  const [sharing, setSharing] = useState<Board | null>(null);

  // the same rules as the server
  const manages = (board: Board) => workspace?.role !== "MEMBER" || board.createdBy === userId;
  const viewOnly = (board: Board) => !manages(board) && board.viewOnlyIds.includes(userId);
  const base = `/workspaces/${workspaceId}/boards`;

  const load = () => {
    Promise.all([
      api<{ boards: Board[] }>(base),
      api<{ workspace: { name: string; role: Role } }>(`/workspaces/${workspaceId}`),
    ])
      .then(([b, w]) => {
        setBoards(b.boards);
        setWorkspace(w.workspace);
      })
      .catch((err: ApiError) => setError(err.message));
  };

  useEffect(load, [base, workspaceId]);
  useLiveUpdates((id) => {
    if (!id || id === workspaceId) load();
  });

  const run = async (action: () => Promise<unknown>, done: string) => {
    setError("");
    try {
      await action();
      toast.success(done);
      setEditing(null);
      load();
    } catch (err) {
      setError((err as ApiError).message);
    }
  };

  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = { title: new FormData(event.currentTarget).get("title") };
    run(
      () =>
        editing === "new"
          ? api(base, { method: "POST", body })
          : api(`${base}/${(editing as Board).id}`, { method: "PATCH", body }),
      editing === "new" ? "Board created" : "Board renamed"
    );
  };

  return (
    <div className="min-h-screen">
      <AppNav />
      <main className="mx-auto max-w-5xl p-5 sm:p-8">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-muted">{workspace?.name}</p>
            <h1 className="font-display text-3xl font-semibold">Whiteboards</h1>
          </div>
          <Button onClick={() => setEditing("new")}>New board</Button>
        </header>

        {error && <div className="mb-4"><ErrorNote>{error}</ErrorNote></div>}
        {!boards && !error && <p className="text-muted">Loading...</p>}
        {boards?.length === 0 && (
          <p className="rounded-2xl border border-dashed border-line p-12 text-center text-muted">
            No boards yet. Create one and draw together.
          </p>
        )}

        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {boards?.map((board) => (
            <li key={board.id} className="overflow-hidden rounded-2xl border border-line bg-card">
              <Link
                href={`/dashboard/boards/${workspaceId}/${board.id}`}
                className="block h-32 bg-[radial-gradient(#c9c1ae_1px,transparent_1px)] [background-size:16px_16px] hover:bg-moss/15"
                aria-label={`Open ${board.title}`}
              />
              <div className="border-t border-line p-4">
                <Link href={`/dashboard/boards/${workspaceId}/${board.id}`} className="block truncate font-semibold hover:text-forest">
                  {board.title}
                </Link>
                <p className="mt-1 text-xs text-muted">
                  Changed {new Date(board.updatedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                  {viewOnly(board) && " · View only"}
                </p>
                <div className="mt-3 flex gap-4 text-xs font-semibold">
                  {!viewOnly(board) && (
                    <button onClick={() => setEditing(board)} className="cursor-pointer text-forest hover:underline">Rename</button>
                  )}
                  {manages(board) && (
                    <button onClick={() => setSharing(board)} className="cursor-pointer text-forest hover:underline">Access</button>
                  )}
                  {manages(board) && (
                    <button
                      onClick={() => (confirmId === board.id ? run(() => api(`${base}/${board.id}`, { method: "DELETE" }), "Board deleted") : setConfirmId(board.id))}
                      className="cursor-pointer text-clay hover:underline"
                    >
                      {confirmId === board.id ? "Click again to delete" : "Delete"}
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>

        {sharing && (
          <AccessDialog
            workspaceId={workspaceId}
            board={sharing}
            onClose={() => setSharing(null)}
            onSaved={() => {
              setSharing(null);
              load();
            }}
          />
        )}

        {editing && (
          <Modal title={editing === "new" ? "New board" : "Rename board"} onClose={() => setEditing(null)}>
            <form onSubmit={save} className="space-y-4">
              <Field label="Name" name="title" defaultValue={editing === "new" ? "" : editing.title} placeholder="Sprint planning" maxLength={80} required />
              <Button type="submit" className="w-full">{editing === "new" ? "Create board" : "Save"}</Button>
            </form>
          </Modal>
        )}
      </main>
    </div>
  );
}
