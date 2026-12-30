"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { GithubStatus } from "@/lib/types";
import { Button, ErrorNote } from "../ui";
import { toast } from "@/components/toast";

// Connect or disconnect your GitHub account.

// where to come back to after GitHub
export const GITHUB_RETURN = "devflow.githubReturn";

export function ConnectCard({ onChange }: { onChange?: (status: GithubStatus) => void }) {
  const [status, setStatus] = useState<GithubStatus | null>(null);
  const [includePrivate, setIncludePrivate] = useState(false);
  const [allowWrite, setAllowWrite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api<GithubStatus>("/github/status")
      .then(setStatus)
      .catch((err: ApiError) => setError(err.message));
  }, []);

  const connect = async () => {
    setBusy(true);
    setError("");
    try {
      const { url } = await api<{ url: string }>(
        `/github/authorize-url?private=${includePrivate}&write=${allowWrite}`
      );
      sessionStorage.setItem(GITHUB_RETURN, window.location.pathname);
      window.location.assign(url);
    } catch (err) {
      setError((err as ApiError).message);
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    setError("");
    try {
      await api("/github/connection", { method: "DELETE" });
      const next = { configured: true, connection: null };
      setStatus(next);
      onChange?.(next);
      toast.success("GitHub disconnected");
    } catch (err) {
      setError((err as ApiError).message);
    }
    setBusy(false);
  };

  return (
    <section className="rounded-2xl border border-line bg-card p-6">
      <h2 className="mb-2 font-display text-xl font-semibold">GitHub</h2>
      {error && <div className="mb-3"><ErrorNote>{error}</ErrorNote></div>}

      {!status && !error && <p className="text-sm text-muted">Checking...</p>}

      {status && !status.configured && (
        <p className="text-sm text-muted">
          GitHub is not set up on this server yet. Add <code>GITHUB_CLIENT_ID</code> and{" "}
          <code>GITHUB_CLIENT_SECRET</code> to the backend settings.
        </p>
      )}

      {status?.connection && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">
            Connected as <strong>@{status.connection.login}</strong>
            <span className="text-muted">
              {status.connection.includesPrivate ? " (public and private repositories)" : " (public repositories)"}
              {status.connection.canWrite
                ? ". DevFlow may create and close issues for you."
                : ". Read only. To create and close issues, disconnect and connect again."}
            </span>
          </p>
          <Button variant="soft" onClick={disconnect} disabled={busy}>Disconnect</Button>
        </div>
      )}

      {status?.configured && !status.connection && (
        <>
          <p className="text-sm text-muted">See pull requests, issues and commits next to your tasks.</p>
          <label className="mt-3 flex items-start gap-2 text-sm">
            <input type="checkbox" checked={includePrivate} onChange={(e) => setIncludePrivate(e.target.checked)} className="mt-1" />
            <span>
              Include private repositories
              <span className="block text-xs text-muted">
                GitHub then gives DevFlow read and write access to your repositories.
              </span>
            </span>
          </label>
          <label className="mt-2 flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={allowWrite || includePrivate}
              disabled={includePrivate}
              onChange={(e) => setAllowWrite(e.target.checked)}
              className="mt-1"
            />
            <span>
              Let DevFlow create and close issues
              <span className="block text-xs text-muted">Only when you ask for it, in your name.</span>
            </span>
          </label>
          <Button onClick={connect} disabled={busy} className="mt-4">
            {busy ? "Opening GitHub..." : "Connect GitHub"}
          </Button>
        </>
      )}
    </section>
  );
}
