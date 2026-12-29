"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { joinPath } from "@/lib/invite";
import type { Invite, Role } from "@/lib/types";
import { Button, ErrorNote, Field, Modal } from "../ui";

// The "Invite people" popup: make a link or code, or add someone by username or
// email. An email without an account gets an invitation.

const selectStyle = "mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm font-normal";

const whoIs = (text: string) => {
  const value = text.trim().replace(/^@/, "");
  return value.includes("@") ? { email: value } : { username: value };
};

export function InviteDialog({
  workspaceId,
  myRole,
  onClose,
  onInvited,
}: {
  workspaceId: string;
  myRole: Role;
  onClose: () => void;
  onInvited: () => void; // someone was added by email
}) {
  const [invites, setInvites] = useState<Invite[]>([]);
  const [code, setCode] = useState(""); // the link we just made
  const [copied, setCopied] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(""); // where we sent an invitation
  const [error, setError] = useState("");
  const base = `/workspaces/${workspaceId}/invites`;

  useEffect(() => {
    api<{ invites: Invite[] }>(base)
      .then((data) => setInvites(data.invites))
      .catch((err: ApiError) => setError(err.message));
  }, [base]);

  // runs a backend call and shows the error if it fails
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError((err as ApiError).message);
    }
    setBusy(false);
  };

  const createLink = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    run(async () => {
      const result = await api<{ invite: Invite; code: string }>(base, {
        method: "POST",
        body: { role: form.get("role"), maxUses: Number(form.get("maxUses")) },
      });
      setCode(result.code);
      setCopied("");
      setInvites((old) => [result.invite, ...old]);
    });
  };

  const addByEmail = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    setSent("");
    run(async () => {
      const result = await api<{ invitation?: { email: string } }>(`/workspaces/${workspaceId}/invite`, {
        method: "POST",
        // something with "@" in the middle is an email, otherwise a username
        body: { ...whoIs(String(form.get("who"))), role: "MEMBER" },
      });
      if (!result.invitation) return onInvited();
      // no account yet: stay open and say what happened
      setSent(result.invitation.email);
      element.reset();
      setInvites((await api<{ invites: Invite[] }>(base)).invites);
    });
  };

  const cancel = (inviteId: string) =>
    run(async () => {
      await api(`${base}/${inviteId}`, { method: "DELETE" });
      setInvites((old) => old.filter((i) => i.id !== inviteId));
      setCode(""); // it may be the one we are showing
    });

  const copy = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
    } catch {
      setError("Could not copy. Please select the text and copy it yourself.");
    }
  };

  const link = code ? `${window.location.origin}${joinPath(code)}` : "";

  return (
    <Modal title="Invite people" onClose={onClose}>
      <form onSubmit={createLink} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm font-medium">
            They join as
            <select name="role" defaultValue="MEMBER" className={selectStyle}>
              <option value="MEMBER">Member</option>
              {myRole === "OWNER" && <option value="ADMIN">Admin</option>}
            </select>
          </label>
          <label className="block text-sm font-medium">
            Link works for
            <select name="maxUses" defaultValue="10" className={selectStyle}>
              <option value="1">1 person</option>
              <option value="10">10 people</option>
              <option value="50">50 people</option>
            </select>
          </label>
        </div>
        <Button type="submit" disabled={busy} className="w-full">
          Create invite link
        </Button>
      </form>

      {code && (
        <div className="mt-4 rounded-xl border border-forest/30 bg-moss/15 p-3">
          <p className="text-xs text-muted">Code</p>
          <p className="font-mono text-lg font-bold tracking-wide">{code}</p>
          <p className="mt-2 text-xs text-muted">Link</p>
          <p className="break-all text-sm">{link}</p>
          <div className="mt-3 flex gap-2">
            <Button onClick={() => copy("link", link)}>{copied === "link" ? "Copied!" : "Copy link"}</Button>
            <Button variant="soft" onClick={() => copy("code", code)}>{copied === "code" ? "Copied!" : "Copy code"}</Button>
          </div>
          <p className="mt-2 text-xs text-muted">Copy it now, it is not shown again. It works for 7 days.</p>
        </div>
      )}

      {error && <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>}

      {invites.length > 0 && (
        <div className="mt-5">
          <h3 className="text-sm font-semibold">Active links</h3>
          <ul className="mt-1 divide-y divide-line">
            {invites.map((invite) => (
              <li key={invite.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                <span className="text-muted">
                  <span className="font-semibold capitalize text-ink">{invite.role.toLowerCase()}</span>
                  {invite.email ? ` invitation for ${invite.email}, by ` : " link by "}{invite.creator.name}, used {invite.useCount} of {invite.maxUses}, ends{" "}
                  {new Date(invite.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                </span>
                <button onClick={() => cancel(invite.id)} disabled={busy} className="cursor-pointer font-semibold text-clay hover:underline">
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <form onSubmit={addByEmail} className="mt-5 border-t border-line pt-4">
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <Field label="Or add by username or email" name="who" placeholder="asha_v" required />
          </div>
          <Button type="submit" variant="soft" disabled={busy}>Add</Button>
        </div>
        <p className="mt-2 text-xs text-muted">No account with that email? We send them an invitation.</p>
        {sent && <p role="status" className="mt-1 text-sm font-semibold text-forest">Invitation sent to {sent}</p>}
      </form>
    </Modal>
  );
}
