import Link from "next/link";
import type { Channel } from "@/lib/types";
import { Badge } from "../badge";

// General, the channels and your group conversations. A column on a computer,
// a row you can swipe on a phone.

export function ChannelList({
  workspaceId,
  channels,
  generalUnread,
  activeId,
  onNew,
}: {
  workspaceId: string;
  channels: Channel[];
  generalUnread: number;
  activeId: string | null;
  onNew: (isPrivate: boolean) => void;
}) {
  const base = `/dashboard/chat/${workspaceId}`;

  const item = (id: string | null, label: string, sign: string, unread: number) => (
    <li key={id ?? "general"} className="shrink-0">
      <Link
        href={id ? `${base}/${id}` : base}
        aria-current={id === activeId ? "page" : undefined}
        className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-line/50 ${id === activeId ? "bg-line/60 font-semibold" : ""} ${unread ? "font-semibold" : ""}`}
      >
        <span aria-hidden className="w-3 text-center text-muted">{sign}</span>
        <span className="max-w-40 truncate">{label}</span>
        <span className="ml-auto">
          <Badge count={id === activeId ? 0 : unread} />
        </span>
      </Link>
    </li>
  );

  const section = (title: string, isPrivate: boolean) => (
    <>
      <li className="flex shrink-0 items-center justify-between gap-2 px-2 md:mt-4">
        <span className="text-xs font-semibold text-muted">{title}</span>
        <button
          onClick={() => onNew(isPrivate)}
          aria-label={isPrivate ? "New group conversation" : "New channel"}
          title={isPrivate ? "New group conversation" : "New channel"}
          className="cursor-pointer rounded px-1.5 text-lg leading-none text-muted hover:bg-line/50 hover:text-forest"
        >
          +
        </button>
      </li>
      {channels
        .filter((c) => c.isPrivate === isPrivate)
        .map((c) => item(c.id, c.name, isPrivate ? "@" : "#", c.unread))}
    </>
  );

  return (
    <nav aria-label="Channels" className="shrink-0 border-b border-line bg-card md:w-56 md:overflow-y-auto md:border-b-0 md:border-r">
      <ul className="flex items-center gap-1 overflow-x-auto p-2 md:block md:space-y-1 md:p-3">
        {item(null, "General", "#", generalUnread)}
        {section("Channels", false)}
        {section("Groups", true)}
      </ul>
    </nav>
  );
}
