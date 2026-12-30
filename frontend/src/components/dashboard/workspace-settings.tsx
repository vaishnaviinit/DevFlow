"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { Member, Workspace } from "@/lib/types";
import { Button, ErrorNote, Field, Modal } from "../ui";
import { sizeText } from "../chat/attachment-view";
import { toast } from "@/components/toast";

// Rename, transfer, leave or delete a workspace.
// What you see depends on your role.

const section = "mt-6 border-t border-line pt-4";

export function WorkspaceSettings({
  workspace,
  onClose,
  onUpdated,
  onTransferred,
  onGone,
}: {
  workspace: Workspace;
  onClose: () => void;
  onUpdated: (changes: Partial<Workspace>) => void;
  onTransferred: () => void;
  onGone: () => void; // left or deleted
}) {
  const [members, setMembers] = useState<Member[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [newOwner, setNewOwner] = useState("");
  const [confirm, setConfirm] = useState(""); // which button was clicked once
  const [typedName, setTypedName] = useState("");
  const [usage, setUsage] = useState<{ used: number; limit: number } | null>(null);

  const isOwner = workspace.role === "OWNER";
  const canEdit = workspace.role !== "MEMBER";
  const base = `/workspaces/${workspace.id}`;

  useEffect(() => {
    api<{ members: Member[] }>(`/workspaces/${workspace.id}/members`)
      .then((data) => setMembers(data.members.filter((m) => m.role !== "OWNER")))
      .catch((err: ApiError) => setError(err.message));
    api<{ used: number; limit: number }>(`/workspaces/${workspace.id}/files/usage`)
      .then(setUsage)
      .catch(() => undefined); // the settings still work without it
  }, [workspace.id]);

  const run = async (action: () => Promise<unknown>, after: () => void, done: string) => {
    setBusy(true);
    setError("");
    try {
      await action();
      after();
      toast.success(done);
    } catch (err) {
      setError((err as ApiError).message);
      setBusy(false);
    }
  };

  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const changes = {
      name: String(form.get("name")).trim(),
      description: String(form.get("description")).trim(),
    };
    run(
      () => api(base, { method: "PATCH", body: changes }),
      () => onUpdated(changes),
      "Workspace saved"
    );
  };

  return (
    <Modal title="Workspace settings" onClose={onClose}>
      {error && <div className="mb-4"><ErrorNote>{error}</ErrorNote></div>}

      {canEdit && (
        <form onSubmit={save} className="space-y-3">
          <Field label="Name" name="name" defaultValue={workspace.name} minLength={2} maxLength={80} required />
          <Field label="Description" name="description" defaultValue={workspace.description ?? ""} maxLength={500} />
          <Button type="submit" disabled={busy}>Save changes</Button>
        </form>
      )}

      {usage && (
        <div className={canEdit ? section : "mb-4"}>
          <h3 className="text-sm font-semibold">File storage</h3>
          <progress
            value={Math.min(usage.used, usage.limit)}
            max={usage.limit}
            aria-label="File space used"
            className="mt-2 h-2 w-full accent-forest"
          />
          <p className="text-xs text-muted">
            {sizeText(usage.used)} of {sizeText(usage.limit)} used. Deleting a message also deletes its files.
          </p>
        </div>
      )}

      {isOwner ? (
        <>
          <div className={canEdit ? section : ""}>
            <h3 className="text-sm font-semibold">Transfer ownership</h3>
            <p className="mt-1 text-xs text-muted">The new owner gets full control and you become an admin.</p>
            {members.length === 0 ? (
              <p className="mt-2 text-sm text-muted">Invite someone first, then you can hand over.</p>
            ) : (
              <div className="mt-2 flex gap-2">
                <select
                  value={newOwner}
                  onChange={(e) => {
                    setNewOwner(e.target.value);
                    setConfirm("");
                  }}
                  aria-label="New owner"
                  className="min-w-0 flex-1 rounded-xl border border-line bg-white px-3 py-2 text-sm"
                >
                  <option value="">Choose a person</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>{m.user.name}</option>
                  ))}
                </select>
                <Button
                  variant="soft"
                  disabled={busy || !newOwner}
                  onClick={() =>
                    confirm === "transfer"
                      ? run(() => api(`${base}/transfer-ownership`, { method: "POST", body: { memberId: newOwner } }), onTransferred, "Ownership transferred")
                      : setConfirm("transfer")
                  }
                >
                  {confirm === "transfer" ? "Click to confirm" : "Transfer"}
                </Button>
              </div>
            )}
          </div>

          <div className={section}>
            <h3 className="text-sm font-semibold text-clay">Delete workspace</h3>
            <p className="mt-1 mb-2 text-xs text-muted">
              Everyone loses access to its projects and tasks. Type <strong>{workspace.name}</strong> to confirm.
            </p>
            <div className="flex gap-2">
              <input
                value={typedName}
                onChange={(e) => setTypedName(e.target.value)}
                aria-label="Type the workspace name"
                className="min-w-0 flex-1 rounded-xl border border-line bg-white px-3 py-2 text-sm"
              />
              <Button
                disabled={busy || typedName !== workspace.name}
                onClick={() => run(() => api(base, { method: "DELETE" }), onGone, "Workspace deleted")}
                className="bg-clay hover:bg-clay disabled:cursor-not-allowed"
              >
                Delete
              </Button>
            </div>
          </div>
        </>
      ) : (
        <div className={canEdit ? section : ""}>
          <h3 className="text-sm font-semibold text-clay">Leave workspace</h3>
          <p className="mt-1 mb-2 text-xs text-muted">Your tasks here become unassigned. You need a new invite to come back.</p>
          <Button
            variant="soft"
            disabled={busy}
            onClick={() => (confirm === "leave" ? run(() => api(`${base}/leave`, { method: "POST" }), onGone, "You left the workspace") : setConfirm("leave"))}
          >
            {confirm === "leave" ? "Click again to leave" : "Leave workspace"}
          </Button>
        </div>
      )}
    </Modal>
  );
}
