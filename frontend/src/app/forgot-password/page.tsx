"use client";

import { useState } from "react";
import Link from "next/link";
import { api, ApiError } from "@/lib/api";
import { CenterCard } from "@/components/center-card";
import { Button, ErrorNote, Field } from "@/components/ui";

export default function ForgotPasswordPage() {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const email = new FormData(event.currentTarget).get("email");
    setBusy(true);
    setError("");
    try {
      await api("/auth/forgot-password", { method: "POST", body: { email } });
      setSent(true);
    } catch (err) {
      setError((err as ApiError).message);
      setBusy(false);
    }
  };

  return (
    <CenterCard title="Forgot your password?">
      {sent ? (
        <p className="text-muted">
          If an account uses that email, we have sent a link to choose a new password. It works for 1 hour.
        </p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <p className="text-sm text-muted">Enter your email and we will send you a reset link.</p>
          <Field label="Email" name="email" type="email" autoComplete="email" required />
          {error && <ErrorNote>{error}</ErrorNote>}
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? "Sending..." : "Send reset link"}
          </Button>
        </form>
      )}
      <Link href="/login" className="mt-5 inline-block text-sm font-semibold text-forest hover:underline">
        Back to log in
      </Link>
    </CenterCard>
  );
}
