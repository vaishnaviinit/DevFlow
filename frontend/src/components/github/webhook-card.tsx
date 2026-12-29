"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { GithubWebhook } from "@/lib/types";
import { Button, ErrorNote } from "../ui";

// Automatic updates: owners and admins add a webhook to the repository.

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <p className="text-xs font-semibold text-muted">{label}</p>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 break-all rounded-lg border border-line bg-white px-3 py-2 text-xs">{value}</code>
        <Button
          variant="soft"
          onClick={() => navigator.clipboard.writeText(value).then(() => setCopied(true))}
        >
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}

export function WebhookCard({ projectId, repo, version }: { projectId: string; repo: string; version: number }) {
  const [hook, setHook] = useState<GithubWebhook | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const path = `/projects/${projectId}/github/webhook`;

  // "version" goes up when GitHub sends something
  useEffect(() => {
    api<GithubWebhook>(path)
      // the secret is only in the answer that created it, keep it on screen
      .then((next) => setHook((old) => ({ ...next, secret: next.enabled ? old?.secret : undefined })))
      .catch((err: ApiError) => setError(err.message));
  }, [path, version]);

  const change = async (method: "POST" | "DELETE") => {
    setBusy(true);
    setError("");
    try {
      setHook(await api<GithubWebhook>(path, { method }));
    } catch (err) {
      setError((err as ApiError).message);
    }
    setBusy(false);
  };

  if (!hook && !error) return null;

  return (
    <section className="space-y-3 rounded-2xl border border-line bg-card p-5">
      <h2 className="font-display text-lg font-semibold">Automatic updates</h2>
      <p className="text-sm text-muted">
        Tasks made from issues and pull requests move by themselves: to Review when a pull request opens, and to
        Done when it is merged or the issue is closed.
      </p>
      {error && <ErrorNote>{error}</ErrorNote>}

      {hook && !hook.enabled && (
        <Button onClick={() => change("POST")} disabled={busy}>Turn on</Button>
      )}

      {hook?.enabled && (
        <>
          <p className="text-sm font-semibold">
            {hook.lastEventAt
              ? `Working. Last message from GitHub: ${new Date(hook.lastEventAt).toLocaleString("en-GB")}`
              : "Waiting for the first message from GitHub."}
          </p>

          {hook.secret && (
            <div className="space-y-2">
              {hook.isLocal && (
                <ErrorNote>
                  This address only works on your computer, so GitHub cannot reach it. Set WEBHOOK_URL in the backend
                  settings first (see docs/github.md).
                </ErrorNote>
              )}
              <p className="text-sm">
                On GitHub, open{" "}
                <a href={`https://github.com/${repo}/settings/hooks/new`} target="_blank" rel="noreferrer" className="font-semibold text-forest hover:underline">
                  {repo}, Settings, Webhooks, Add webhook
                </a>
                . Choose content type <strong>application/json</strong>, and under &quot;Let me select individual
                events&quot; tick <strong>Pushes</strong>, <strong>Pull requests</strong> and <strong>Issues</strong>.
              </p>
              <CopyRow label="Payload URL" value={hook.url} />
              <CopyRow label="Secret (shown only now)" value={hook.secret} />
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button variant="soft" onClick={() => change("POST")} disabled={busy}>New secret</Button>
            <Button variant="soft" onClick={() => change("DELETE")} disabled={busy}>Turn off</Button>
          </div>
        </>
      )}
    </section>
  );
}
