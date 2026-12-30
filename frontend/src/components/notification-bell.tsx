"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import type { AppNotification } from "@/lib/types";
import { useUnread } from "@/lib/unread";
import { Badge } from "./badge";
import { toast } from "./toast";

// The bell at the top. Click it to see mentions and tasks given to you.

const ago = (date: string) => {
  const minutes = Math.floor((Date.now() - Date.parse(date)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)} h ago`;
  return new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};

// ids we already know, so each notification pops up only once
let seen: Set<string> | null = null;

const what = (n: AppNotification) => (n.type === "MENTION" ? "mentioned you" : "gave you a task");

export function NotificationBell({ dark = false }: { dark?: boolean }) {
  const router = useRouter();
  const unread = useUnread();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [error, setError] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const openRef = useRef<(item: AppNotification) => void>(() => undefined);

  // load the list when opened, and again when the number changes
  useEffect(() => {
    if (!open) return;
    api<{ notifications: AppNotification[] }>("/notifications")
      .then((data) => setItems(data.notifications))
      .catch((err: ApiError) => setError(err.message));
  }, [open, unread.notifications]);

  // a new one arrived: show it in the corner too
  useEffect(() => {
    api<{ notifications: AppNotification[] }>("/notifications")
      .then(({ notifications }) => {
        // the first list is old news
        const fresh = seen ? notifications.filter((n) => !seen!.has(n.id) && !n.readAt) : [];
        seen ??= new Set();
        notifications.forEach((n) => seen!.add(n.id));
        fresh.slice(0, 3).forEach((n) => toast.info(`${n.actor.name} ${what(n)}: ${n.preview}`, () => openRef.current(n)));
      })
      .catch(() => undefined); // the bell still shows the number
  }, [unread.notifications]);

  // close when you click somewhere else or press Escape
  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const escape = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const openItem = (item: AppNotification) => {
    setOpen(false);
    api(`/notifications/${item.id}/read`, { method: "POST" }).catch(() => undefined);
    if (item.boardId) {
      router.push(`/dashboard/boards/${item.workspaceId}/${item.boardId}#comment-${item.commentId}`);
      return;
    }
    router.push(
      item.type === "MENTION" ? `/dashboard/chat/${item.workspaceId}${item.channelId ? `/${item.channelId}` : ""}` : `/dashboard/projects/${item.projectId}`
    );
  };

  // the popup may be clicked later, so it calls the newest version
  useEffect(() => {
    openRef.current = openItem;
  });

  const readAll = async () => {
    await api("/notifications/read-all", { method: "POST" }).catch(() => undefined);
    setItems((old) => old && old.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
  };

  return (
    <div ref={box} className="relative">
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label="Notifications"
        className={`relative cursor-pointer rounded-xl p-2 ${dark ? "text-paper hover:bg-white/10" : "border border-line bg-card hover:border-forest/50"}`}
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <path d="M6 9a6 6 0 1 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7Z M10 20a2 2 0 0 0 4 0" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <Badge count={unread.notifications} className="absolute -right-1 -top-1" />
      </button>

      {open && (
        <div className="absolute right-0 z-30 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-line bg-card text-ink shadow-xl">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="font-display font-semibold">Notifications</h2>
            {unread.notifications > 0 && (
              <button onClick={readAll} className="cursor-pointer text-xs font-semibold text-forest hover:underline">
                Mark all read
              </button>
            )}
          </div>
          <ul className="max-h-96 overflow-y-auto">
            {error && <li className="p-4 text-sm text-clay">{error}</li>}
            {items?.length === 0 && <li className="p-6 text-center text-sm text-muted">Nothing yet.</li>}
            {items?.map((item) => (
              <li key={item.id}>
                <button
                  onClick={() => openItem(item)}
                  className={`w-full cursor-pointer border-b border-line px-4 py-3 text-left hover:bg-line/40 ${item.readAt ? "" : "bg-honey/10"}`}
                >
                  <span className="block text-sm">
                    <strong>{item.actor.name}</strong>{" "}
                    {what(item)}
                    {!item.readAt && <span className="sr-only"> (unread)</span>}
                  </span>
                  <span className="block truncate text-sm text-muted">{item.preview}</span>
                  <span className="block text-xs text-muted">
                    {item.workspace.name} &middot; {ago(item.createdAt)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
