"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import type { Project } from "@/lib/types";
import { ColorPicker } from "../color-picker";
import { Button, ErrorNote, Field, Modal } from "../ui";
import { toast } from "@/components/toast";

// Edit or delete one project. Only owners and admins see the button for this.
export function ProjectSettings({
  project,
  onClose,
  onSaved,
}: {
  project: Project;
  onClose: () => void;
  onSaved: (project: Project) => void;
}) {
  const router = useRouter();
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

  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    run(async () => {
      const result = await api<{ project: Project }>(`/projects/${project.id}`, {
        method: "PATCH",
        body: {
          title: form.get("title"),
          description: String(form.get("description")).trim(),
          status: form.get("status"),
          color: form.get("color"),
        },
      });
      onSaved(result.project);
      toast.success("Project saved");
    });
  };

  const remove = () =>
    run(async () => {
      await api(`/projects/${project.id}`, { method: "DELETE" });
      toast.success("Project deleted");
      router.replace("/dashboard");
    });

  return (
    <Modal title="Project settings" onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <Field label="Title" name="title" defaultValue={project.title} minLength={2} maxLength={120} required />
        <Field label="Description" name="description" defaultValue={project.description ?? ""} maxLength={1000} />
        <label className="block text-sm font-medium">
          Status
          <select name="status" defaultValue={project.status} className="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm font-normal">
            <option value="ACTIVE">Active</option>
            <option value="COMPLETED">Completed</option>
            <option value="ARCHIVED">Archived</option>
          </select>
        </label>
        <ColorPicker defaultValue={project.color} />
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex items-center justify-between">
          <button
            type="button"
            disabled={busy}
            onClick={confirmDelete ? remove : () => setConfirmDelete(true)}
            className="cursor-pointer text-sm font-semibold text-clay hover:underline"
          >
            {confirmDelete ? "Click again to delete" : "Delete project"}
          </button>
          <Button type="submit" disabled={busy}>Save changes</Button>
        </div>
      </form>
    </Modal>
  );
}
