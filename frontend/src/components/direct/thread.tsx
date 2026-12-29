"use client";

import { Fragment, useLayoutEffect, useRef, useState } from "react";
import { Button, ErrorNote } from "../ui";
import { MessageItem } from "../chat/message-item";
import { Composer } from "../chat/composer";
import { useThread } from "./use-thread";

const day = (date: string) =>
  new Date(date).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

export function Thread({
  workspaceId,
  myId,
  partnerId,
  partnerName,
}: {
  workspaceId: string;
  myId: string;
  partnerId: string;
  partnerName: string;
}) {
  const thread = useThread(workspaceId, myId, partnerId);
  const { messages, outgoing } = thread;
  const [draft, setDraft] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const atBottom = useRef(true);
  const toBottom = () => atBottom.current && list.current?.scrollTo(0, list.current.scrollHeight);

  // Stay at the bottom for new messages, but do not pull you down
  // while you are reading older ones.
  useLayoutEffect(() => {
    toBottom();
  }, [messages, outgoing]);

  return (
    <>
      {thread.error && <div className="px-5 pt-3"><ErrorNote>{thread.error}</ErrorNote></div>}

      <div
        ref={list}
        onScroll={(e) => {
          const el = e.currentTarget;
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="flex-1 overflow-y-auto px-3 py-3"
        // pictures make the list taller after they load
        onLoadCapture={toBottom}
      >
        {!messages && !thread.error && <p className="px-2 text-muted">Loading messages...</p>}
        {thread.hasMore && (
          <div className="mb-2 text-center">
            <Button
              variant="soft"
              onClick={() => {
                atBottom.current = false;
                thread.loadOlder();
              }}
            >
              Load older messages
            </Button>
          </div>
        )}
        {messages?.length === 0 && outgoing.length === 0 && (
          <p className="p-8 text-center text-muted">No messages with {partnerName} yet. Say hello!</p>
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
                  myId={myId}
                  myUsername=""
                  canModerate={false} // nobody can delete another person's private message
                  onEdit={(body) => thread.edit(message.id, body)}
                  onDelete={() => thread.remove(message.id)}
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
                  <button onClick={() => thread.retry(o)} className="cursor-pointer font-semibold underline">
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

      <div className="border-t border-line bg-card px-4 pb-4 pt-3">
        <Composer
          workspaceId={workspaceId}
          draft={draft}
          onDraft={setDraft}
          inputRef={input}
          disabled={!messages}
          onTyping={() => undefined}
          onSend={(body, files) => {
            atBottom.current = true;
            thread.send(body, files);
          }}
        />
      </div>
    </>
  );
}
