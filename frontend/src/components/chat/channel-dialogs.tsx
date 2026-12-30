"use client";

import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { Channel, Member } from "@/lib/types";
import { Button, ErrorNote, Field, Modal } from "../ui";
import { toast } from "@/components/toast";

// Making a channel or group, and changing one.

function PeoplePicker({ people }: { people: Member[] }) {
  if (people.length === 0) return <p className="text-sm text-muted">There is nobody else to add.</p>;
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">People</legend>
      <ul className="max-h-48 overflow-y-auto rounded-xl border border-line bg-white p-1">
        {people.map((m) => (
          <li key={m.id}>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-line/40">
              <input type="checkbox" name="people" value={m.user.id} />
              <span className="truncate">{m.user.name}</span>
              <span className="truncate text-xs text-muted">@{m.user.username}</span>
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}

// runs one change and shows what went wrong
function useAction() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<unknown>) => {
    setError("");
    setBusy(true);
    try {
      await action();
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  };
  return { error, busy, run };
}

export function NewChannelDialog({
  workspaceId,
  isPrivate,
  members,
  myId,
  onClose,
  onMade,
}: {
  workspaceId: string;
  isPrivate: boolean;
  members: Member[];
  myId: string;
  onClose: () => void;
  onMade: (id: string) => void;
}) {
  const { error, busy, run } = useAction();

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    run(async () => {
      const data = await api<{ channel: { id: string } }>(`/workspaces/${workspaceId}/channels`, {
        method: "POST",
        body: { name: String(form.get("name")), isPrivate, memberIds: form.getAll("people") },
      });
      onMade(data.channel.id);
      toast.success(isPrivate ? "Group created" : "Channel created");
    });
  };

  return (
    <Modal title={isPrivate ? "New group conversation" : "New channel"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-muted">
          {isPrivate
            ? "Only the people you pick can see a group. Not even the workspace owner, unless picked."
            : "Everyone in the workspace can read and write in a channel."}
        </p>
        {error && <ErrorNote>{error}</ErrorNote>}
        <Field label="Name" name="name" maxLength={40} required autoFocus placeholder={isPrivate ? "Launch team" : "design"} />
        {isPrivate && <PeoplePicker people={members.filter((m) => m.user.id !== myId)} />}
        <Button type="submit" disabled={busy}>Create</Button>
      </form>
    </Modal>
  );
}

export function ChannelSettings({
  workspaceId,
  channel,
  members,
  myId,
  isManager,
  onClose,
  onChanged,
  onGone,
}: {
  workspaceId: string;
  channel: Channel;
  members: Member[];
  myId: string;
  isManager: boolean; // owner or admin of the workspace
  onClose: () => void;
  onChanged: () => void;
  onGone: () => void; // deleted, or you left
}) {
  const { error, busy, run } = useAction();
  const [confirming, setConfirming] = useState<"delete" | "leave" | null>(null);
  const creator = channel.createdBy === myId;
  const canRename = channel.isPrivate || creator || isManager;
  const canDelete = creator || (!channel.isPrivate && isManager);
  const inGroup = members.filter((m) => channel.memberIds.includes(m.user.id));
  const base = `/workspaces/${workspaceId}/channels/${channel.id}`;

  const change = (path: string, method: string, done: string, body?: unknown) =>
    run(async () => {
      await api(base + path, { method, body });
      onChanged();
      toast.success(done);
    });

  return (
    <Modal title={channel.isPrivate ? "Group settings" : "Channel settings"} onClose={onClose}>
      <div className="space-y-5">
        {error && <ErrorNote>{error}</ErrorNote>}

        {canRename && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              change("", "PATCH", "Renamed", { name: String(new FormData(e.currentTarget).get("name")) });
            }}
            className="flex items-end gap-2"
          >
            <div className="flex-1">
              <Field label="Name" name="name" maxLength={40} required defaultValue={channel.name} />
            </div>
            <Button type="submit" variant="soft" disabled={busy}>Rename</Button>
          </form>
        )}

        {channel.isPrivate && (
          <>
            <div>
              <p className="mb-1.5 text-sm font-medium">In this group</p>
              <ul className="max-h-40 overflow-y-auto text-sm">
                {inGroup.map((m) => (
                  <li key={m.id} className="flex items-center justify-between py-1">
                    <span className="truncate">
                      {m.user.name} {m.user.id === myId && <span className="text-muted">(you)</span>}
                    </span>
                    {creator && m.user.id !== myId && (
                      <button onClick={() => change(`/members/${m.user.id}`, "DELETE", `${m.user.name} was removed`)} disabled={busy} className="cursor-pointer text-xs font-semibold text-clay">
                        Remove
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
            {inGroup.length < members.length && (
              <form
                // a new key clears the ticks after people are added
                key={inGroup.length}
                onSubmit={(e) => {
                  e.preventDefault();
                  const userIds = new FormData(e.currentTarget).getAll("people");
                  if (userIds.length) change("/members", "POST", "People added", { userIds });
                }}
                className="space-y-2"
              >
                <PeoplePicker people={members.filter((m) => !channel.memberIds.includes(m.user.id))} />
                <p className="text-xs text-muted">People you add can read the earlier messages too.</p>
                <Button type="submit" variant="soft" disabled={busy}>Add people</Button>
              </form>
            )}
          </>
        )}

        <div className="flex flex-wrap gap-4 border-t border-line pt-4 text-sm font-semibold">
          {channel.isPrivate && (
            <button
              disabled={busy}
              onClick={() =>
                confirming === "leave"
                  ? run(async () => {
                      await api(`${base}/members/${myId}`, { method: "DELETE" });
                      onGone();
                      toast.success("You left the group");
                    })
                  : setConfirming("leave")
              }
              className="cursor-pointer text-clay"
            >
              {confirming === "leave" ? "Sure? Leave" : "Leave group"}
            </button>
          )}
          {canDelete && (
            <button
              disabled={busy}
              onClick={() =>
                confirming === "delete"
                  ? run(async () => {
                      await api(base, { method: "DELETE" });
                      onGone();
                      toast.success("Deleted");
                    })
                  : setConfirming("delete")
              }
              className="cursor-pointer text-clay"
            >
              {confirming === "delete" ? "Sure? All messages and files are deleted" : "Delete for everyone"}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
