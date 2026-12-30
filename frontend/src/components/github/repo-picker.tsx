"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { Button, ErrorNote, Field } from "../ui";
import { toast } from "@/components/toast";

// Choose which repository belongs to this project.
export function RepoPicker({ projectId, onLinked }: { projectId: string; onLinked: () => void }) {
  const [repos, setRepos] = useState<{ name: string; isPrivate: boolean }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // suggestions while typing
  useEffect(() => {
    api<{ repos: { name: string; isPrivate: boolean }[] }>("/github/repos")
      .then((data) => setRepos(data.repos))
      .catch((err: ApiError) => setError(err.message));
  }, []);

  const link = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const repo = new FormData(event.currentTarget).get("repo");
    setBusy(true);
    setError("");
    try {
      await api(`/projects/${projectId}/github`, { method: "PUT", body: { repo } });
      toast.success("Repository linked");
      onLinked();
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.fields.repo?.[0] ?? apiError.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={link} className="space-y-3 rounded-2xl border border-line bg-card p-6">
      <h2 className="font-display text-xl font-semibold">Link a repository</h2>
      <Field label="Repository" name="repo" list="my-repos" placeholder="owner/repository or its GitHub address" required />
      <datalist id="my-repos">
        {repos.map((r) => (
          <option key={r.name} value={r.name}>{r.isPrivate ? "private" : "public"}</option>
        ))}
      </datalist>
      {error && <ErrorNote>{error}</ErrorNote>}
      <Button type="submit" disabled={busy}>{busy ? "Linking..." : "Link repository"}</Button>
    </form>
  );
}
