"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { Avatar, Button, ErrorNote, Logo } from "../ui";
import { MessageItem } from "./message-item";
import { useChat } from "./use-chat";

const day = (date: string) =>
  new Date(date).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

export function Chat({ workspaceId, userId }: { workspaceId: string; userId: string }) {
  const chat = useChat(workspaceId);
  const { messages, members, outgoing } = chat;
  const [draft, setDraft] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const input = useRef<HTMLTextAreaElement>(null);
  const typingSent = useRef(0);
  const idle = useRef<ReturnType<typeof setTimeout>>(undefined);

  const me = members.find((m) => m.user.id === userId);
  const canModerate = chat.workspace ? chat.workspace.role !== "MEMBER" : false;

  // Stay at the bottom for new messages, but do not pull you down
  // while you are reading older ones.
  useLayoutEffect(() => {
    if (atBottom.current) list.current?.scrollTo(0, list.current.scrollHeight);
  }, [messages, outgoing]);

  useEffect(() => () => clearTimeout(idle.current), []);

  const stopTyping = () => {
    clearTimeout(idle.current);
    if (typingSent.current) chat.sendTyping(false);
    typingSent.current = 0;
  };

  // tell the others at most every 2 seconds, and stop after 3 quiet seconds
  const type = (text: string) => {
    setDraft(text);
    if (!text) return stopTyping();
    if (Date.now() - typingSent.current > 2000) {
      typingSent.current = Date.now();
      chat.sendTyping(true);
    }
    clearTimeout(idle.current);
    idle.current = setTimeout(stopTyping, 3000);
  };

  const submit = () => {
    const body = draft.trim();
    if (!body) return;
    atBottom.current = true;
    setDraft("");
    stopTyping();
    chat.send(body);
  };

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

  return (
    <div className="flex h-dvh flex-col">
      <nav className="flex items-center justify-between bg-night px-5 py-4 sm:px-8">
        <Logo light />
        <Link href="/dashboard" className="text-sm font-semibold text-paper/80 hover:text-white">
          &larr; Back to dashboard
        </Link>
      </nav>

      <div className="flex min-h-0 flex-1">
        <main className="flex min-w-0 flex-1 flex-col">
          <header className="border-b border-line px-5 py-3">
            <h1 className="font-display text-xl font-semibold">{chat.workspace?.name ?? "Team chat"}</h1>
            <p className="text-xs text-muted">
              {chat.connected ? `${chat.online.length} online` : "Connecting..."}
            </p>
          </header>

          {chat.error && <div className="px-5 pt-3"><ErrorNote>{chat.error}</ErrorNote></div>}

          <div
            ref={list}
            onScroll={(e) => {
              const el = e.currentTarget;
              atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
            }}
            className="flex-1 overflow-y-auto px-3 py-3"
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
                  <span className="whitespace-pre-wrap break-words text-muted">{o.body}</span>{" "}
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
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
              className="flex items-end gap-2"
            >
              <textarea
                ref={input}
                value={draft}
                onChange={(e) => type(e.target.value)}
                onKeyDown={(e) => {
                  // Enter sends, Shift+Enter makes a new line
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    submit();
                  }
                }}
                rows={1}
                maxLength={2000}
                placeholder="Write a message..."
                aria-label="Message"
                disabled={!messages}
                className="max-h-32 min-w-0 flex-1 resize-none rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm [field-sizing:content] focus:border-forest"
              />
              <Button type="submit" disabled={!messages}>Send</Button>
            </form>
          </div>
        </main>

        {/* the people list is hidden on phones */}
        <aside className="hidden w-64 shrink-0 overflow-y-auto border-l border-line bg-card p-4 md:block">
          <h2 className="mb-3 text-sm font-semibold">People</h2>
          <ul className="space-y-1">
            {people.map((member) => {
              const isOnline = chat.online.includes(member.user.id);
              return (
                <li key={member.id}>
                  <button
                    onClick={() => mention(member.user.username)}
                    title={`Mention @${member.user.username}`}
                    className="flex w-full cursor-pointer items-center gap-3 rounded-lg p-2 text-left hover:bg-line/50"
                  >
                    <span className="relative">
                      <Avatar name={member.user.name} />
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
                </li>
              );
            })}
          </ul>
        </aside>
      </div>
    </div>
  );
}
