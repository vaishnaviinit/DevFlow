"use client";

import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { Project, Workspace } from "@/lib/types";
import { Button, ErrorNote, Field, Modal } from "../ui";

// The two popups: new workspace and new project.

// Common submit code: show "saving", call the backend, show errors.
function useSubmit(action: (form: FormData) => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await action(new FormData(event.currentTarget));
    } catch (err) {
      setError((err as ApiError).message);
      setBusy(false);
    }
  };

  return { busy, error, submit };
}

// an empty box should not be sent at all
const optional = (value: FormDataEntryValue | null) => String(value ?? "").trim() || undefined;

export function NewWorkspaceDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (workspace: Workspace) => void;
}) {
  const { busy, error, submit } = useSubmit(async (form) => {
    const { workspace } = await api<{ workspace: Omit<Workspace, "role"> }>("/workspaces", {
      method: "POST",
      body: { name: form.get("name"), description: optional(form.get("description")) },
    });
    // whoever creates a workspace is its owner
    onCreated({ ...workspace, role: "OWNER" });
  });

  return (
    <Modal title="New workspace" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name" name="name" placeholder="Design team" minLength={2} maxLength={80} required />
        <Field label="Description (optional)" name="description" maxLength={500} />
        {error && <ErrorNote>{error}</ErrorNote>}
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? "Creating..." : "Create workspace"}
        </Button>
      </form>
    </Modal>
  );
}

const projectColors = [
  { value: "#1f6b47", name: "Forest" },
  { value: "#c4532f", name: "Clay" },
  { value: "#e9a23b", name: "Honey" },
  { value: "#2b7a78", name: "Teal" },
  { value: "#8aa66b", name: "Moss" },
  { value: "#8b5e3c", name: "Walnut" },
];

export function NewProjectDialog({
  workspaceId,
  onClose,
  onCreated,
}: {
  workspaceId: string;
  onClose: () => void;
  onCreated: (project: Project) => void;
}) {
  const { busy, error, submit } = useSubmit(async (form) => {
    const { project } = await api<{ project: Project }>("/projects", {
      method: "POST",
      body: {
        workspaceId,
        title: form.get("title"),
        description: optional(form.get("description")),
        color: form.get("color"),
      },
    });
    onCreated(project);
  });

  return (
    <Modal title="New project" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Title" name="title" placeholder="Website redesign" minLength={2} maxLength={120} required />
        <Field label="Description (optional)" name="description" maxLength={1000} />
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Colour</legend>
          <div className="flex gap-3">
            {projectColors.map((color, i) => (
              <label key={color.value} title={color.name} className="cursor-pointer">
                <input type="radio" name="color" value={color.value} defaultChecked={i === 0} aria-label={color.name} className="peer sr-only" />
                <span
                  className="block h-8 w-8 rounded-full ring-offset-2 ring-offset-card peer-checked:ring-2 peer-checked:ring-ink peer-focus-visible:ring-2 peer-focus-visible:ring-clay"
                  style={{ backgroundColor: color.value }}
                />
              </label>
            ))}
          </div>
        </fieldset>
        {error && <ErrorNote>{error}</ErrorNote>}
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? "Creating..." : "Create project"}
        </Button>
      </form>
    </Modal>
  );
}
