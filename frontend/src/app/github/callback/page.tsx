"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { CenterCard } from "@/components/center-card";
import { GITHUB_RETURN } from "@/components/github/connect-card";
import { ErrorNote } from "@/components/ui";
import { OAuthFinish } from "@/components/oauth/oauth-finish";

// GitHub sends you back here with a one-time code, after "log in with GitHub"
// and after "connect GitHub". The state says which of the two it was.
export default function GithubCallbackPage() {
  return (
    <Suspense>
      <Callback />
    </Suspense>
  );
}

function Callback() {
  const query = useSearchParams();
  if (query.get("state")?.startsWith("login.")) return <OAuthFinish provider="github" />;
  return <ConnectAccount />;
}

function ConnectAccount() {
  const router = useRouter();
  const session = useSession();
  const [error, setError] = useState("");
  const sent = useRef(false); // the code works only once

  useEffect(() => {
    if (session === null) router.replace("/login");
    if (!session || sent.current) return;
    sent.current = true;

    const query = new URLSearchParams(window.location.search);
    const code = query.get("code");
    const state = query.get("state");

    const finish = async () => {
      // no code means you pressed "cancel" on GitHub
      if (!code || !state) throw new Error("GitHub was not connected.");
      await api("/github/connect", { method: "POST", body: { code, state } });
      const back = sessionStorage.getItem(GITHUB_RETURN);
      router.replace(back?.startsWith("/") ? back : "/profile");
    };
    finish().catch((err: ApiError) => setError(err.message));
  }, [session, router]);

  return (
    <CenterCard title="Connecting GitHub">
      {error ? (
        <>
          <ErrorNote>{error}</ErrorNote>
          <Link href="/profile" className="mt-4 inline-block text-sm font-semibold text-forest hover:underline">
            Back to your profile
          </Link>
        </>
      ) : (
        <p className="text-muted">One moment...</p>
      )}
    </CenterCard>
  );
}
