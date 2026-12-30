"use client";

import { useEffect, useState } from "react";
import { disablePush, enablePush, getPushState, type PushState } from "@/lib/push";
import { Button, ErrorNote } from "./ui";
import { toast } from "@/components/toast";

const help: Partial<Record<PushState, string>> = {
  unsupported: "This browser does not support push notifications.",
  "install-first":
    "On iPhone and iPad (iOS 16.4 or newer): tap Share, then Add to Home Screen. Open DevFlow from the new icon, log in, and come back here.",
  "not-configured": "Push notifications are not set up on this server yet.",
  blocked: "Notifications are blocked. Allow them for this site in your browser settings, then reload.",
};

export function PushSettings() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    getPushState()
      .then(setState)
      .catch((err: Error) => setError(err.message));
  }, []);

  const change = async (action: () => Promise<PushState>) => {
    setBusy(true);
    setError("");
    try {
      const next = await action();
      setState(next);
      if (next === "on") toast.success("Push notifications on");
      if (next === "off") toast.success("Push notifications off");
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  };

  return (
    <section className="rounded-2xl border border-line bg-card p-6">
      <h2 className="mb-2 font-display text-xl font-semibold">Push notifications</h2>
      <p className="mb-3 text-sm text-muted">
        Get told about mentions, new tasks and private messages even when DevFlow is closed, on your computer or
        phone. This setting is for this browser only, and ends when you log out.
      </p>
      {error && <div className="mb-3"><ErrorNote>{error}</ErrorNote></div>}
      {state && help[state] && <p className="text-sm text-clay">{help[state]}</p>}
      {state === "off" && (
        <Button onClick={() => change(enablePush)} disabled={busy}>Turn on in this browser</Button>
      )}
      {state === "on" && (
        <div className="flex items-center gap-3">
          <p className="text-sm font-semibold">On for this browser.</p>
          <Button variant="soft" onClick={() => change(disablePush)} disabled={busy}>Turn off</Button>
        </div>
      )}
    </section>
  );
}
