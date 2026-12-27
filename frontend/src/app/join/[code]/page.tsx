"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { api, ApiError, signOut } from "@/lib/api";
import { PENDING_INVITE } from "@/lib/invite";
import { useSession } from "@/lib/session";
import type { Role } from "@/lib/types";
import { Button, ErrorNote, Logo } from "@/components/ui";

// /join/<code> is where an invite link brings you.

interface Preview {
  workspace: { id: string; name: string };
  role: Role;
  alreadyMember: boolean;
}

export default function JoinPage() {
  const router = useRouter();
  const session = useSession();
  const { code } = useParams<{ code: string }>();

  useEffect(() => {
    if (session === undefined) return; // still loading
    if (session === null) {
      // log in first, then we come back here
      sessionStorage.setItem(PENDING_INVITE, decodeURIComponent(code));
      router.replace("/login");
    } else {
      sessionStorage.removeItem(PENDING_INVITE);
    }
  }, [session, code, router]);

  if (!session) return null;

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-8 bg-night p-5">
      <Logo light />
      <div className="w-full max-w-md rounded-2xl bg-card p-8 text-center">
        <Invitation key={`${session.user.id}-${code}`} code={code} />
        <p className="mt-6 text-xs text-muted">
          Logged in as {session.user.email}.{" "}
          <button onClick={signOut} className="cursor-pointer font-semibold text-forest hover:underline">
            Not you?
          </button>
        </p>
      </div>
    </main>
  );
}

function Invitation({ code }: { code: string }) {
  const router = useRouter();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Preview>(`/invites/${code}`)
      .then(setPreview)
      .catch((err: ApiError) => setError(err.message));
  }, [code]);

  // open the dashboard with this workspace already selected
  const open = (workspaceId: string) => {
    sessionStorage.setItem("devflow.workspace", workspaceId);
    router.push("/dashboard");
  };

  const join = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await api<{ workspace: { id: string } }>(`/invites/${code}/accept`, { method: "POST" });
      open(result.workspace.id);
    } catch (err) {
      setError((err as ApiError).message);
      setBusy(false);
    }
  };

  if (!preview) {
    return error ? (
      <>
        <ErrorNote>{error}</ErrorNote>
        <Link href="/dashboard" className="mt-4 inline-block text-sm font-semibold text-forest hover:underline">
          Go to your dashboard
        </Link>
      </>
    ) : (
      <p className="text-muted">Checking your invite...</p>
    );
  }

  return (
    <>
      <p className="text-sm text-muted">{preview.alreadyMember ? "You are already in" : "You are invited to join"}</p>
      <h1 className="mt-1 font-display text-3xl font-semibold">{preview.workspace.name}</h1>
      {!preview.alreadyMember && (
        <p className="mt-2 text-sm text-muted">
          as <span className="font-semibold capitalize text-forest">{preview.role.toLowerCase()}</span>
        </p>
      )}
      {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}
      <Button
        onClick={preview.alreadyMember ? () => open(preview.workspace.id) : join}
        disabled={busy}
        className="mt-6 w-full py-3"
      >
        {preview.alreadyMember ? "Open workspace" : busy ? "Joining..." : "Join workspace"}
      </Button>
    </>
  );
}
