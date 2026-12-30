"use client";

import { useState } from "react";
import Link from "next/link";
import { Button, ErrorNote } from "@/components/ui";
import { saveTask, type Action } from "./client";

const answered = {
  done: "Saved",
  dismissed: "Dismissed",
  replaced: "Replaced by a newer suggestion",
};

// One suggested change. It is saved only when the user presses Confirm.
export function ActionCard({
  action,
  disabled,
  onAnswer,
}: {
  action: Action;
  disabled: boolean;
  onAnswer: (state: "done" | "dismissed") => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const confirm = async () => {
    setSaving(true);
    setError("");
    try {
      await saveTask(action);
      await onAnswer("done");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="mt-3 rounded-xl border border-line bg-white p-3">
      <p className="text-xs text-muted">
        {action.type === "create" ? "New task" : "Change task"} in {action.project}
      </p>
      <p className="break-words font-medium">{action.title}</p>
      <dl className="mt-1 space-y-0.5">
        {action.changes.map((c) => (
          <div key={c.label} className="flex gap-2">
            <dt className="shrink-0 text-muted">{c.label}:</dt>
            <dd className="min-w-0 break-words">
              {c.from !== undefined && <span className="text-muted line-through">{c.from}</span>} {c.to}
            </dd>
          </div>
        ))}
      </dl>

      {error && <div className="mt-2"><ErrorNote>{error}</ErrorNote></div>}

      {action.state === "pending" ? (
        <div className="mt-2 flex gap-2">
          <Button onClick={confirm} disabled={disabled || saving}>{saving ? "Saving..." : "Confirm"}</Button>
          <Button variant="soft" onClick={() => onAnswer("dismissed")} disabled={disabled || saving}>Dismiss</Button>
        </div>
      ) : (
        <p role="status" className="mt-2 text-xs text-muted">
          {answered[action.state]}
          {action.state === "done" && (
            <>
              {" · "}
              <Link href={`/dashboard/projects/${action.projectId}`} className="underline">Open the board</Link>
            </>
          )}
        </p>
      )}
    </section>
  );
}
