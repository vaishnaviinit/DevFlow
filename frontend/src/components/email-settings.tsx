"use client";

import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { updateUser } from "@/lib/session";
import type { User } from "@/lib/types";
import { ErrorNote } from "./ui";
import { toast } from "@/components/toast";

export function EmailSettings({ user, onSaved }: { user: User; onSaved: (user: User) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const change = async (emailNotifications: boolean) => {
    setBusy(true);
    setError("");
    try {
      const data = await api<{ user: User }>("/auth/me", { method: "PATCH", body: { emailNotifications } });
      onSaved(data.user);
      updateUser(data.user);
      toast.success(emailNotifications ? "Email notifications on" : "Email notifications off");
    } catch (err) {
      setError((err as ApiError).message);
    }
    setBusy(false);
  };

  return (
    <section className="rounded-2xl border border-line bg-card p-6">
      <h2 className="mb-3 font-display text-xl font-semibold">Email notifications</h2>
      <label className="flex cursor-pointer items-center gap-3 text-sm">
        <input type="checkbox" checked={user.emailNotifications ?? true} disabled={busy} onChange={(e) => change(e.target.checked)} />
        Email me when someone mentions me or gives me a task
      </label>
      {!user.emailVerifiedAt && <p className="mt-2 text-sm text-clay">Confirm your email address first, or nothing is sent.</p>}
      {error && <ErrorNote>{error}</ErrorNote>}
    </section>
  );
}
