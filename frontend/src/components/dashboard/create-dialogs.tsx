"use client";

import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { Project, Workspace } from "@/lib/types";
import { ColorPicker } from "../color-picker";
import { Button, ErrorNote, Field, Modal } from "../ui";
import { toast } from "@/components/toast";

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
    toast.success("Workspace created");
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
    toast.success("Project created");
  });

  return (
    <Modal title="New project" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Title" name="title" placeholder="Website redesign" minLength={2} maxLength={120} required />
        <Field label="Description (optional)" name="description" maxLength={1000} />
        <ColorPicker />
        {error && <ErrorNote>{error}</ErrorNote>}
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? "Creating..." : "Create project"}
        </Button>
      </form>
    </Modal>
  );
}
