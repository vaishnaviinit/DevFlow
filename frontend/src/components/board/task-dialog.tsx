"use client";

import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { statuses } from "@/lib/task-status";
import type { Member, Task, TaskStatus } from "@/lib/types";
import { Button, ErrorNote, Field, Modal } from "../ui";
import { DatePicker } from "./date-picker";
import { toast } from "@/components/toast";

// One popup for both "new task" and "edit task".
// If "task" is given we are editing, otherwise we are creating.

const inputStyle = "w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm focus:border-forest";

export function TaskDialog({
  projectId,
  repo,
  task,
  startStatus,
  members,
  myId,
  canDelete,
  onClose,
  onSaved,
  onDeleted,
}: {
  projectId: string;
  repo: string | null; // the linked GitHub repository
  task?: Task;
  startStatus: TaskStatus;
  members: Member[];
  myId: string;
  canDelete: boolean;
  onClose: () => void;
  onSaved: (task: Task) => void;
  onDeleted: (taskId: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError((err as ApiError).message);
      setBusy(false);
    }
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    // when editing, null clears a field. When creating, we just leave it out.
    const empty = task ? null : undefined;
    const body = {
      title: text("title"),
      status: text("status"),
      priority: text("priority"),
      description: text("description") || empty,
      assigneeId: text("assigneeId") || empty,
      dueDate: text("dueDate") || empty,
    };

    // When editing, send only what you changed. A teammate may have changed
    // another field while this popup was open, and we must not undo that.
    let changes: Record<string, unknown> = body;
    if (task) {
      const before: Record<string, unknown> = { ...task, dueDate: task.dueDate?.slice(0, 10) ?? null };
      changes = Object.fromEntries(
        Object.entries(body).filter(([key, value]) => value !== (before[key] ?? null))
      );
      if (Object.keys(changes).length === 0) return onClose();
    }

    run(async () => {
      const result = await api<{ task: Task }>(task ? `/tasks/${task.id}` : "/tasks", {
        method: task ? "PATCH" : "POST",
        body: task ? changes : { ...body, projectId },
      });
      onSaved(result.task);
      toast.success(task ? "Task saved" : "Task created");
    });
  };

  const remove = () =>
    run(async () => {
      await api(`/tasks/${task!.id}`, { method: "DELETE" });
      onDeleted(task!.id);
      toast.success("Task deleted");
    });

  const createIssue = () =>
    run(async () => {
      const result = await api<{ task: Task }>(`/projects/${projectId}/github/issues`, {
        method: "POST",
        body: { taskId: task!.id },
      });
      onSaved(result.task);
      toast.success("GitHub issue created");
    });

  return (
    <Modal title={task ? "Edit task" : "New task"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Title" name="title" defaultValue={task?.title} placeholder="What needs to be done?" minLength={2} maxLength={200} required />

        <label className="block text-sm font-medium">
          Description (optional)
          <textarea name="description" defaultValue={task?.description ?? ""} rows={3} maxLength={5000} className={`${inputStyle} mt-1.5 font-normal`} />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm font-medium">
            Status
            <select name="status" defaultValue={task?.status ?? startStatus} className={`${inputStyle} mt-1.5`}>
              {statuses.map((s) => (
                <option key={s.key} value={s.key}>{s.label}</option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium">
            Priority
            <select name="priority" defaultValue={task?.priority ?? "MEDIUM"} className={`${inputStyle} mt-1.5`}>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
            </select>
          </label>
          <label className="block text-sm font-medium">
            Assigned to
            {/* a new task is given to you unless you pick someone else */}
            <select name="assigneeId" defaultValue={task ? (task.assigneeId ?? "") : myId} className={`${inputStyle} mt-1.5`}>
              <option value="">Nobody</option>
              {members.map((m) => (
                <option key={m.user.id} value={m.user.id}>{m.user.name}</option>
              ))}
            </select>
          </label>
        </div>

        {/* full width, so the calendar has room */}
        <DatePicker name="dueDate" defaultValue={task?.dueDate?.slice(0, 10)} />

        {task && repo && (
          <div className="text-sm">
            {task.githubUrl ? (
              <a href={task.githubUrl} target="_blank" rel="noreferrer" className="font-semibold text-forest hover:underline">
                Open #{task.githubNumber} on GitHub
              </a>
            ) : (
              <>
                <button type="button" disabled={busy} onClick={createIssue} className="cursor-pointer font-semibold text-forest hover:underline">
                  Create GitHub issue
                </button>
                <p className="text-xs text-muted">
                  The saved title and description are copied to {repo}, where everyone with access can read them.
                </p>
              </>
            )}
          </div>
        )}

        {error && <ErrorNote>{error}</ErrorNote>}

        <div className="flex items-center gap-3">
          {/* deleting needs two clicks, so it does not happen by mistake */}
          {task && canDelete && (
            <button
              type="button"
              disabled={busy}
              onClick={confirmDelete ? remove : () => setConfirmDelete(true)}
              className="cursor-pointer text-sm font-semibold text-clay hover:underline"
            >
              {confirmDelete ? "Click again to delete" : "Delete"}
            </button>
          )}
          <Button type="submit" disabled={busy} className="ml-auto">
            {busy ? "Saving..." : task ? "Save changes" : "Add task"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
