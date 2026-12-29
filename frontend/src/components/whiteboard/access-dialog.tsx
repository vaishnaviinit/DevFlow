"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { Member } from "@/lib/types";
import { Button, ErrorNote, Modal } from "../ui";

// Choose who may only look at a board.

export function AccessDialog({
  workspaceId,
  board,
  onClose,
  onSaved,
}: {
  workspaceId: string;
  board: { id: string; title: string; createdBy: string; viewOnlyIds: string[] };
  onClose: () => void;
  onSaved: () => void;
}) {
  const [members, setMembers] = useState<Member[] | null>(null);
  const [viewOnly, setViewOnly] = useState(board.viewOnlyIds);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ members: Member[] }>(`/workspaces/${workspaceId}/members`)
      .then((data) => setMembers(data.members))
      .catch((err: ApiError) => setError(err.message));
  }, [workspaceId]);

  // owners, admins and the maker of the board can always draw
  const limitable = members?.filter((m) => m.role === "MEMBER" && m.user.id !== board.createdBy);

  const toggle = (id: string) =>
    setViewOnly((old) => (old.includes(id) ? old.filter((x) => x !== id) : [...old, id]));

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await api(`/workspaces/${workspaceId}/boards/${board.id}/access`, {
        method: "PUT",
        body: { viewOnlyIds: viewOnly },
      });
      onSaved();
    } catch (err) {
      setError((err as ApiError).message);
      setBusy(false);
    }
  };

  return (
    <Modal title={`Who can draw on ${board.title}`} onClose={onClose}>
      <p className="mb-3 text-sm text-muted">Tick the people who may only look.</p>
      {error && <ErrorNote>{error}</ErrorNote>}
      {!members && !error && <p className="text-muted">Loading...</p>}
      {limitable?.length === 0 && (
        <p className="text-sm text-muted">Everyone here is an owner, admin or the maker of this board, so all can draw.</p>
      )}
      <ul className="max-h-[50dvh] overflow-y-auto">
        {limitable?.map((m) => (
          <li key={m.id}>
            <label className="flex cursor-pointer items-center gap-3 py-2 text-sm">
              <input type="checkbox" checked={viewOnly.includes(m.user.id)} onChange={() => toggle(m.user.id)} />
              {m.user.name} <span className="text-muted">@{m.user.username}</span>
            </label>
          </li>
        ))}
      </ul>
      <Button onClick={save} disabled={busy || !members} className="mt-4 w-full">
        {busy ? "Saving..." : "Save"}
      </Button>
    </Modal>
  );
}
