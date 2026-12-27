"use client";

import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { Member, Role, User } from "@/lib/types";
import { Avatar, Button, ErrorNote, Field, Modal } from "../ui";

// The team list of a workspace, and the popup to invite people.
// Only the owner and admins can change the team.

export function Team({
  workspaceId,
  myRole,
  user,
  members,
  onChange,
  onInvite,
}: {
  workspaceId: string;
  myRole: Role;
  user: User;
  members: Member[];
  onChange: () => void; // tells the parent to load everything again
  onInvite: () => void;
}) {
  const [error, setError] = useState("");
  const [confirmId, setConfirmId] = useState("");
  const canManage = myRole !== "MEMBER";

  const run = async (action: () => Promise<unknown>) => {
    setError("");
    try {
      await action();
      onChange();
    } catch (err) {
      setError((err as ApiError).message);
    }
  };

  const path = (member: Member) => `/workspaces/${workspaceId}/members/${member.id}`;

  return (
    <section className="rounded-2xl border border-line bg-card p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg font-semibold">Team</h2>
        {canManage && (
          <button onClick={onInvite} className="cursor-pointer text-sm font-semibold text-forest hover:underline">
            + Invite
          </button>
        )}
      </div>

      {error && <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>}

      <ul className="mt-3 space-y-4">
        {members.map((member) => {
          // nobody can change the owner, and you do not edit yourself here
          const canEdit = canManage && member.role !== "OWNER" && member.user.id !== user.id;
          return (
            <li key={member.id} className="flex items-center gap-3">
              <Avatar name={member.user.name} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{member.user.name}</span>
                <span className="block truncate text-xs text-muted">{member.user.email}</span>
                {canEdit ? (
                  <span className="mt-1 flex items-center gap-3 text-xs">
                    <select
                      value={member.role}
                      aria-label={`Role of ${member.user.name}`}
                      onChange={(e) => run(() => api(path(member), { method: "PATCH", body: { role: e.target.value } }))}
                      className="cursor-pointer rounded-md border border-line bg-white px-1.5 py-1"
                    >
                      <option value="MEMBER">Member</option>
                      <option value="ADMIN">Admin</option>
                    </select>
                    {/* two clicks, so nobody is removed by mistake */}
                    <button
                      onClick={() =>
                        confirmId === member.id
                          ? run(() => api(path(member), { method: "DELETE" }))
                          : setConfirmId(member.id)
                      }
                      className="cursor-pointer font-semibold text-clay hover:underline"
                    >
                      {confirmId === member.id ? "Click again to remove" : "Remove"}
                    </button>
                  </span>
                ) : (
                  <span className="block text-xs font-semibold capitalize text-forest">{member.role.toLowerCase()}</span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function InviteDialog({
  workspaceId,
  onClose,
  onInvited,
}: {
  workspaceId: string;
  onClose: () => void;
  onInvited: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await api(`/workspaces/${workspaceId}/invite`, {
        method: "POST",
        body: { email: form.get("email"), role: form.get("role") },
      });
      onInvited();
    } catch (err) {
      setError((err as ApiError).message);
      setBusy(false);
    }
  };

  return (
    <Modal title="Invite to this workspace" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-muted">
          The person needs a DevFlow account first. No email is sent, the workspace just appears on their dashboard.
        </p>
        <Field label="Their email" name="email" type="email" placeholder="teammate@company.com" required />
        <label className="block text-sm font-medium">
          Role
          <select name="role" defaultValue="MEMBER" className="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm">
            <option value="MEMBER">Member - works on tasks</option>
            <option value="ADMIN">Admin - can also manage projects and people</option>
          </select>
        </label>
        {error && <ErrorNote>{error}</ErrorNote>}
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? "Adding..." : "Add to workspace"}
        </Button>
      </form>
    </Modal>
  );
}
