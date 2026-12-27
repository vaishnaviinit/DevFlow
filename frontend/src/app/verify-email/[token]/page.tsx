"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import { CenterCard } from "@/components/center-card";
import { Button, ErrorNote } from "@/components/ui";

// We wait for a click, because some email apps open links by themselves to
// check them, and that would use up the link.
export default function VerifyEmailPage() {
  const { token } = useParams<{ token: string }>();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  const confirm = async () => {
    setBusy(true);
    setError("");
    try {
      await api("/auth/verify-email", { method: "POST", body: { token } });
      setDone(true);
    } catch (err) {
      setError((err as ApiError).message);
      setBusy(false);
    }
  };

  return (
    <CenterCard title="Confirm your email">
      {done ? (
        <p className="text-muted">Thank you, your email is confirmed.</p>
      ) : (
        <>
          {error && <div className="mb-4"><ErrorNote>{error}</ErrorNote></div>}
          <Button onClick={confirm} disabled={busy} className="w-full">
            {busy ? "Checking..." : "Confirm my email"}
          </Button>
        </>
      )}
      <Link href="/dashboard" className="mt-5 inline-block text-sm font-semibold text-forest hover:underline">
        Go to DevFlow
      </Link>
    </CenterCard>
  );
}
