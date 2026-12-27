"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import { clearSession } from "@/lib/session";
import { CenterCard } from "@/components/center-card";
import { Button, ErrorNote, Field } from "@/components/ui";

export default function ResetPasswordPage() {
  const { token } = useParams<{ token: string }>();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password"));
    if (password !== form.get("again")) {
      setError("The two passwords are not the same");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api("/auth/reset-password", { method: "POST", body: { token, password } });
      clearSession(); // the server logged out every device, so do it here too
      setDone(true);
    } catch (err) {
      setError((err as ApiError).message);
      setBusy(false);
    }
  };

  return (
    <CenterCard title="Choose a new password">
      {done ? (
        <p className="text-muted">
          Your password is changed.{" "}
          <Link href="/login" className="font-semibold text-forest hover:underline">Log in</Link>
        </p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="New password" name="password" type="password" autoComplete="new-password" minLength={8} required />
          <Field label="Type it again" name="again" type="password" autoComplete="new-password" minLength={8} required />
          {error && <ErrorNote>{error}</ErrorNote>}
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? "Saving..." : "Change password"}
          </Button>
          <Link href="/forgot-password" className="inline-block text-sm font-semibold text-forest hover:underline">
            Ask for a new link
          </Link>
        </form>
      )}
    </CenterCard>
  );
}
