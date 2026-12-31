"use client";

import Link from "next/link";
import { AppNav } from "../app-nav";
import { Badge } from "../badge";
import { Avatar, ErrorNote } from "../ui";
import { Thread } from "./thread";
import { useConversations } from "./use-conversations";

// People on the left, the open conversation on the right. On phones only one
// of the two is shown.
export function DirectMessages({
  workspaceId,
  myId,
  partnerId,
}: {
  workspaceId: string;
  myId: string;
  partnerId?: string;
}) {
  const { conversations, online, error } = useConversations(workspaceId);
  const partner = conversations?.find((c) => c.user.id === partnerId)?.user;
  const base = `/dashboard/messages/${workspaceId}`;

  return (
    <div className="flex h-dvh flex-col">
      <AppNav />

      <div className="flex min-h-0 flex-1">
        <aside
          className={`w-full shrink-0 overflow-y-auto border-r border-line bg-card p-3 md:block md:w-72 ${partnerId ? "hidden" : ""}`}
        >
          <h1 className="mb-3 px-2 font-display text-xl font-semibold">Direct messages</h1>
          {error && <ErrorNote>{error}</ErrorNote>}
          {!conversations && !error && <p className="px-2 text-muted">Loading...</p>}
          {conversations?.length === 0 && (
            <p className="px-2 text-sm text-muted">Nobody else is in this workspace yet.</p>
          )}
          <ul className="space-y-1">
            {conversations?.map(({ user, unread, last }) => {
              const isOnline = online.includes(user.id);
              return (
                <li key={user.id}>
                  <Link
                    href={`${base}/${user.id}`}
                    aria-current={user.id === partnerId ? "page" : undefined}
                    className={`flex items-center gap-3 rounded-lg p-2 hover:bg-line/50 ${user.id === partnerId ? "bg-line/60" : ""}`}
                  >
                    <span className="relative">
                      <Avatar name={user.name} src={user.avatar} />
                      <span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-card ${isOnline ? "bg-forest" : "bg-line"}`} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">
                        {user.name}
                        <span className="sr-only">{isOnline ? ", online" : ", offline"}</span>
                      </span>
                      <span className={`block truncate text-xs ${unread ? "font-semibold text-ink" : "text-muted"}`}>
                        {last ? `${last.mine ? "You: " : ""}${last.text}` : `@${user.username}`}
                      </span>
                    </span>
                    <Badge count={unread} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </aside>

        <main className={`min-w-0 flex-1 flex-col md:flex ${partnerId ? "flex" : "hidden"}`}>
          {partnerId && partner ? (
            <>
              <header className="border-b border-line px-5 py-3">
                <Link href={base} className="text-xs font-semibold text-forest md:hidden">
                  Back to people
                </Link>
                <h2 className="font-display text-xl font-semibold">{partner.name}</h2>
                <p className="text-xs text-muted">
                  @{partner.username} &middot; {online.includes(partner.id) ? "online" : "offline"} &middot; only the two of you can see this
                </p>
              </header>
              {/* the key gives every person their own draft and attachments */}
              <Thread
                key={partner.id}
                workspaceId={workspaceId}
                myId={myId}
                partnerId={partner.id}
                partnerName={partner.name}
              />
            </>
          ) : (
            <p className="m-auto p-8 text-center text-muted">
              {partnerId && conversations ? "This person is not in the workspace." : "Pick a person to start talking."}
            </p>
          )}
        </main>
      </div>
    </div>
  );
}
