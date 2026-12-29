"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ApiError, signInWithProvider } from "@/lib/api";
import { joinPath, PENDING_INVITE } from "@/lib/invite";
import { CenterCard } from "../center-card";
import { ErrorNote } from "../ui";
import { OAUTH_STATE } from "./social-login";

// Where Google and GitHub send you back to when logging in.
export function OAuthFinish({ provider }: { provider: "google" | "github" }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const sent = useRef(false); // the code works only once

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;

    const finish = async () => {
      const query = new URLSearchParams(window.location.search);
      const code = query.get("code");
      const state = query.get("state");
      const expected = sessionStorage.getItem(OAUTH_STATE);
      sessionStorage.removeItem(OAUTH_STATE);

      // no code means you pressed "cancel"
      if (!code || !state || state !== expected) throw new Error("The sign in was not completed.");
      await signInWithProvider(provider, code, state);
      const invite = sessionStorage.getItem(PENDING_INVITE);
      router.replace(invite ? joinPath(invite) : "/dashboard");
    };
    finish().catch((err: ApiError) => setError(err.message));
  }, [provider, router]);

  return (
    <CenterCard title="Signing you in">
      {error ? (
        <>
          <ErrorNote>{error}</ErrorNote>
          <Link href="/login" className="mt-4 inline-block text-sm font-semibold text-forest hover:underline">
            Back to login
          </Link>
        </>
      ) : (
        <p className="text-muted">One moment...</p>
      )}
    </CenterCard>
  );
}
