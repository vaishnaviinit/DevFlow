"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, ApiError, signOut } from "@/lib/api";
import { useLiveUpdates } from "@/lib/realtime";
import { updateUser, useSession } from "@/lib/session";
import type { User, Workspace } from "@/lib/types";
import { Avatar, Button, ErrorNote, Logo } from "@/components/ui";
import { NewWorkspaceDialog } from "@/components/dashboard/create-dialogs";
import { Overview } from "@/components/dashboard/overview";
import { JoinDialog } from "@/components/dashboard/join-dialog";
import { WorkspaceSettings } from "@/components/dashboard/workspace-settings";
import { VerifyBanner } from "@/components/verify-banner";
import { Badge } from "@/components/badge";
import { NotificationBell } from "@/components/notification-bell";
import { useUnread } from "@/lib/unread";

export default function DashboardPage() {
  const router = useRouter();
  const session = useSession();

  // not logged in (or logged out just now) means back to login
  useEffect(() => {
    if (session === null) router.replace("/login");
  }, [session, router]);

  if (!session) return null;

  // a new key means a fresh screen if a different user logs in
  return <Dashboard key={session.user.id} user={session.user} />;
}

function Dashboard({ user }: { user: User }) {
  const [workspaces, setWorkspaces] = useState<Workspace[] | null>(null);
  // kept for this browser tab, so "back" from a board opens the same workspace
  const [selectedId, setSelectedId] = useState(
    () => sessionStorage.getItem("devflow.workspace") ?? ""
  );
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [joining, setJoining] = useState(false);
  const [settings, setSettings] = useState(false);

  const load = useCallback(
    () =>
      api<{ workspaces: Workspace[] }>("/workspaces")
        .then((data) => {
          setWorkspaces(data.workspaces);
          setError("");
        })
        .catch((err: ApiError) => setError(err.message)),
    []
  );

  // Load the list, and load it again when you come back to this tab,
  // so a workspace you were just invited to shows up.
  useEffect(() => {
    load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [load]);

  // for example: you were added to a workspace, or one was renamed
  useLiveUpdates(() => load());

  // get the newest profile, for example to see if the email is confirmed now
  useEffect(() => {
    api<{ user: User }>("/auth/me")
      .then((data) => updateUser(data.user))
      .catch(() => undefined);
  }, []);

  // show the chosen workspace, or the first one
  const current = workspaces?.find((w) => w.id === selectedId) ?? workspaces?.[0];
  useEffect(() => {
    if (current) sessionStorage.setItem("devflow.workspace", current.id);
  }, [current]);

  const unread = useUnread();
  const firstName = user.name.split(" ")[0];

  return (
    <div className="min-h-screen lg:flex">
      {/* side menu (moves to the top on small screens) */}
      <aside className="flex flex-col gap-6 bg-night p-5 text-paper lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:shrink-0">
        <Logo light />

        <nav aria-label="Workspaces" className="min-h-0 flex-1 overflow-y-auto">
          <p className="mb-2 text-xs font-semibold text-paper/60">Your workspaces</p>
          <ul className="flex gap-2 overflow-x-auto lg:block lg:space-y-1">
            {workspaces?.map((workspace) => (
              <li key={workspace.id} className="shrink-0">
                <button
                  onClick={() => setSelectedId(workspace.id)}
                  aria-current={workspace.id === current?.id}
                  className="w-full cursor-pointer truncate rounded-xl px-3 py-2 text-left text-sm text-paper/75 hover:bg-white/10 aria-[current=true]:bg-forest aria-[current=true]:font-semibold aria-[current=true]:text-white"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate">{workspace.name}</span>
                    <Badge count={unread.chat[workspace.id] ?? 0} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <button onClick={() => setAdding(true)} className="mt-2 cursor-pointer px-3 py-2 text-sm font-semibold text-honey hover:underline">
            + New workspace
          </button>
          <button onClick={() => setJoining(true)} className="mt-1 block cursor-pointer px-3 py-2 text-sm text-paper/75 hover:text-white">
            Join with a code
          </button>
        </nav>

        <div className="flex items-center gap-3 border-t border-white/10 pt-4">
          <Link href="/profile" title="Your profile" className="flex min-w-0 flex-1 items-center gap-3 rounded-lg hover:opacity-80">
            <Avatar name={user.name} src={user.avatar} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{user.name}</span>
              <span className="block truncate text-xs text-paper/60">View profile</span>
            </span>
          </Link>
          <button onClick={signOut} className="cursor-pointer text-sm text-paper/75 hover:text-white">
            Log out
          </button>
        </div>
      </aside>

      <main className="min-w-0 flex-1 p-5 sm:p-8">
        {user.emailVerifiedAt === null && <VerifyBanner email={user.email} />}

        <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-muted">Hello, {firstName}</p>
            <h1 className="font-display text-3xl font-semibold">{current?.name ?? "Your dashboard"}</h1>
            {current?.description && <p className="mt-1 text-muted">{current.description}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
          <NotificationBell />
          {current && (
            <>
              <Link href={`/dashboard/chat/${current.id}`} className="flex items-center gap-2 rounded-xl bg-forest px-4 py-2.5 text-sm font-semibold text-white hover:bg-forest-dark">
                Team chat
                <Badge count={unread.chat[current.id] ?? 0} />
              </Link>
              <Link href={`/dashboard/messages/${current.id}`} className="flex items-center gap-2 rounded-xl border border-forest px-4 py-2.5 text-sm font-semibold text-forest hover:bg-forest hover:text-white">
                Direct messages
                <Badge count={unread.direct?.[current.id] ?? 0} />
              </Link>
              <Link href={`/dashboard/boards/${current.id}`} className="rounded-xl bg-clay px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90">
                Whiteboards
              </Link>
              <Link href={`/dashboard/assistant/${current.id}`} className="rounded-xl bg-teal px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90">
                AI assistant
              </Link>
              <Button variant="soft" onClick={() => setSettings(true)}>Workspace settings</Button>
            </>
          )}
          </div>
        </header>

        {error && <ErrorNote>{error}</ErrorNote>}
        {!error && !workspaces && <p className="text-muted">Loading...</p>}

        {workspaces?.length === 0 && (
          <div className="rounded-2xl border border-dashed border-line p-12 text-center">
            <h2 className="font-display text-xl font-semibold">Start with a workspace</h2>
            <p className="mx-auto mt-2 max-w-sm text-muted">
              A workspace is your team&apos;s shared home. Projects and tasks live inside it.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <Button onClick={() => setAdding(true)}>Create workspace</Button>
              <Button variant="soft" onClick={() => setJoining(true)}>Join with a code</Button>
            </div>
          </div>
        )}

        {/* the role is in the key, so everything reloads after a transfer */}
        {current && <Overview key={`${current.id}-${current.role}`} workspace={current} user={user} />}
      </main>

      {settings && current && (
        <WorkspaceSettings
          workspace={current}
          onClose={() => setSettings(false)}
          onUpdated={(changes) => {
            setWorkspaces((old) => old!.map((w) => (w.id === current.id ? { ...w, ...changes } : w)));
            setSettings(false);
          }}
          onTransferred={() => {
            setSettings(false);
            load();
          }}
          onGone={() => {
            setWorkspaces((old) => old!.filter((w) => w.id !== current.id));
            setSelectedId("");
            setSettings(false);
          }}
        />
      )}

      {joining && <JoinDialog onClose={() => setJoining(false)} />}

      {adding && (
        <NewWorkspaceDialog
          onClose={() => setAdding(false)}
          onCreated={(workspace) => {
            setWorkspaces([workspace, ...(workspaces ?? [])]);
            setSelectedId(workspace.id);
            setAdding(false);
          }}
        />
      )}
    </div>
  );
}
