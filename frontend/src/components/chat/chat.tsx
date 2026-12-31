"use client";

import { Fragment, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Channel, Member } from "@/lib/types";
import { AppNav } from "../app-nav";
import { Avatar, Button, ErrorNote } from "../ui";
import { MessageItem } from "./message-item";
import { Composer } from "./composer";
import { useChat } from "./use-chat";
import { useChannels } from "./use-channels";
import { ChannelList } from "./channel-list";
import { ChannelSettings, NewChannelDialog } from "./channel-dialogs";

const day = (date: string) =>
  new Date(date).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

export function Chat({
  workspaceId,
  channelId,
  userId,
}: {
  workspaceId: string;
  channelId: string | null;
  userId: string;
}) {
  const router = useRouter();
  const room = useChannels(workspaceId);
  const [creating, setCreating] = useState<boolean | null>(null); // true means a group
  const [settings, setSettings] = useState(false);
  const channel = room.channels?.find((c) => c.id === channelId) ?? null;
  const base = `/dashboard/chat/${workspaceId}`;
  const isManager = room.workspace ? room.workspace.role !== "MEMBER" : false;
  // deleted, or you are no longer in the group
  const missing = channelId !== null && room.channels !== null && !channel;

  return (
    <div className="flex h-dvh flex-col">
      <AppNav />

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <ChannelList
          workspaceId={workspaceId}
          channels={room.channels ?? []}
          generalUnread={room.generalUnread}
          activeId={channelId}
          onNew={setCreating}
        />

        {missing ? (
          <p className="m-auto p-8 text-center text-muted">
            This channel does not exist, or you are not in it.{" "}
            <Link href={base} className="font-semibold text-forest underline">Go to General</Link>
          </p>
        ) : (
          // the key gives every chat its own messages and draft
          <ChatView
            key={channelId ?? "general"}
            workspaceId={workspaceId}
            userId={userId}
            channelId={channelId}
            channel={channel}
            title={channel ? channel.name : channelId ? "" : (room.workspace?.name ?? "Team chat")}
            members={
              channel?.isPrivate
                ? room.members.filter((m) => channel.memberIds.includes(m.user.id))
                : room.members
            }
            canModerate={isManager}
            error={room.error}
            onSettings={() => setSettings(true)}
          />
        )}
      </div>

      {creating !== null && (
        <NewChannelDialog
          workspaceId={workspaceId}
          isPrivate={creating}
          members={room.members}
          myId={userId}
          onClose={() => setCreating(null)}
          onMade={async (id) => {
            await room.reload();
            setCreating(null);
            router.push(`${base}/${id}`);
          }}
        />
      )}
      {settings && channel && (
        <ChannelSettings
          workspaceId={workspaceId}
          channel={channel}
          members={room.members}
          myId={userId}
          isManager={isManager}
          onClose={() => setSettings(false)}
          onChanged={room.reload}
          onGone={async () => {
            setSettings(false);
            router.push(base);
            await room.reload();
          }}
        />
      )}
    </div>
  );
}

// the messages and people of one chat
function ChatView({
  workspaceId,
  userId,
  channelId,
  channel,
  title,
  members,
  canModerate,
  error,
  onSettings,
}: {
  workspaceId: string;
  userId: string;
  channelId: string | null;
  channel: Channel | null;
  title: string;
  members: Member[];
  canModerate: boolean;
  error: string;
  onSettings: () => void;
}) {
  const chat = useChat(workspaceId, channelId);
  const { messages, outgoing } = chat;
  const [draft, setDraft] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const input = useRef<HTMLTextAreaElement>(null);
  const me = members.find((m) => m.user.id === userId);

  // Stay at the bottom for new messages, but do not pull you down
  // while you are reading older ones.
  useLayoutEffect(() => {
    if (atBottom.current) list.current?.scrollTo(0, list.current.scrollHeight);
  }, [messages, outgoing]);

  const mention = (username: string) => {
    setDraft((old) => `${old}${old && !old.endsWith(" ") ? " " : ""}@${username} `);
    input.current?.focus();
  };

  const typingNames = chat.typing
    .map((id) => members.find((m) => m.user.id === id)?.user.name)
    .filter(Boolean);

  // online people first
  const people = [...members].sort(
    (a, b) => Number(chat.online.includes(b.user.id)) - Number(chat.online.includes(a.user.id))
  );

  // how many of the people in this chat are online
  const onlineCount = members.filter((m) => chat.online.includes(m.user.id)).length;

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
          <div className="min-w-0">
            <h1 className="truncate font-display text-xl font-semibold">{title}</h1>
            <p className="text-xs text-muted">
              {chat.connected ? `${onlineCount} online` : "Connecting..."}
              {channel?.isPrivate && ` · only the ${members.length} people in this group can see it`}
            </p>
          </div>
          {channel && (
            <Button variant="soft" onClick={onSettings}>Settings</Button>
          )}
        </header>

        {(chat.error || error) && <div className="px-5 pt-3"><ErrorNote>{chat.error || error}</ErrorNote></div>}

        <div
          ref={list}
          onScroll={(e) => {
            const el = e.currentTarget;
            atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
          className="flex-1 overflow-y-auto px-3 py-3"
          // pictures make the list taller after they load
          onLoadCapture={() => atBottom.current && list.current?.scrollTo(0, list.current.scrollHeight)}
        >
          {!messages && !chat.error && <p className="px-2 text-muted">Loading messages...</p>}
          {chat.hasMore && (
            <div className="mb-2 text-center">
              <Button
                variant="soft"
                onClick={() => {
                  atBottom.current = false;
                  chat.loadOlder();
                }}
              >
                Load older messages
              </Button>
            </div>
          )}
          {messages?.length === 0 && outgoing.length === 0 && (
            <p className="p-8 text-center text-muted">No messages yet. Say hello!</p>
          )}

          <ul aria-live="polite">
            {messages?.map((message, i) => {
              const before = messages[i - 1];
              const newDay = !before || day(before.createdAt) !== day(message.createdAt);
              // group lines of one person that are less than 5 minutes apart
              const showName =
                newDay ||
                before.sender.id !== message.sender.id ||
                Date.parse(message.createdAt) - Date.parse(before.createdAt) > 5 * 60_000;
              return (
                <Fragment key={message.id}>
                  {newDay && (
                    <li className="my-3 text-center text-xs font-semibold text-muted">{day(message.createdAt)}</li>
                  )}
                  <MessageItem
                    message={message}
                    showName={showName}
                    myId={userId}
                    myUsername={me?.user.username ?? ""}
                    canModerate={canModerate}
                    onEdit={(body) => chat.edit(message.id, body)}
                    onDelete={() => chat.remove(message.id)}
                  />
                </Fragment>
              );
            })}
            {outgoing.map((o) => (
              <li key={o.clientId} className="mt-1 pl-14 pr-2 text-sm">
                <span className="whitespace-pre-wrap break-words text-muted">
                  {o.body || o.attachments.map((a) => a.fileName).join(", ")}
                </span>{" "}
                {o.error ? (
                  <span className="text-xs text-clay">
                    Not sent: {o.error}{" "}
                    <button onClick={() => chat.retry(o)} className="cursor-pointer font-semibold underline">
                      Try again
                    </button>
                  </span>
                ) : (
                  <span className="text-xs text-muted">sending...</span>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div className="border-t border-line bg-card px-4 pb-4 pt-1">
          <p role="status" className="h-5 text-xs italic text-muted">
            {typingNames.length === 1 && `${typingNames[0]} is typing...`}
            {typingNames.length > 1 && "Several people are typing..."}
          </p>
          <Composer
            workspaceId={workspaceId}
            draft={draft}
            onDraft={setDraft}
            inputRef={input}
            disabled={!messages}
            onTyping={chat.sendTyping}
            onSend={(body, files) => {
              atBottom.current = true;
              chat.send(body, files);
            }}
          />
        </div>
      </main>

      {/* the people list is hidden on phones */}
      <aside className="hidden w-64 shrink-0 overflow-y-auto border-l border-line bg-card p-4 md:block">
        <h2 className="mb-3 text-sm font-semibold">People</h2>
        <ul className="space-y-1">
          {people.map((member) => {
            const isOnline = chat.online.includes(member.user.id);
            return (
              <li key={member.id} className="flex items-center gap-1">
                <button
                  onClick={() => mention(member.user.username)}
                  title={`Mention @${member.user.username}`}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg p-2 text-left hover:bg-line/50"
                >
                  <span className="relative">
                    <Avatar name={member.user.name} src={member.user.avatar} />
                    <span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-card ${isOnline ? "bg-forest" : "bg-line"}`} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{member.user.name}</span>
                    <span className="block truncate text-xs text-muted">
                      @{member.user.username}
                      <span className="sr-only">{isOnline ? ", online" : ", offline"}</span>
                    </span>
                  </span>
                </button>
                {member.user.id !== userId && (
                  <Link
                    href={`/dashboard/messages/${workspaceId}/${member.user.id}`}
                    aria-label={`Send a private message to ${member.user.name}`}
                    title="Send a private message"
                    className="rounded-lg p-2 text-muted hover:bg-line/50 hover:text-forest"
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                      <path d="M4 5h16v11H9l-5 4V5Z" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      </aside>
    </div>
  );
}
