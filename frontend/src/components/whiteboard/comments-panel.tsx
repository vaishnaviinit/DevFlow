"use client";

import { useState } from "react";
import type { BoardComment } from "@/lib/types";
import { Avatar, Button, ErrorNote } from "../ui";
import type { CommentSpot, useComments } from "./use-comments";

// The panel on the right: all threads, or one thread with its replies.

const small = "cursor-pointer text-xs font-semibold text-muted hover:text-forest";

const when = (date: string) =>
  new Date(date).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// shown as plain text, only the @usernames get a colour
function Text({ body }: { body: string }) {
  return body.split(/(@[a-z0-9_]{3,20})/gi).map((part, i) =>
    part.startsWith("@") ? <span key={i} className="font-semibold text-forest">{part}</span> : part
  );
}

function CommentForm({
  label,
  initial = "",
  onSubmit,
  onCancel,
}: {
  label: string;
  initial?: string;
  onSubmit: (body: string) => Promise<unknown>;
  onCancel?: () => void;
}) {
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    // the text stays in the box if it could not be sent
    if (await onSubmit(text.trim())) setText("");
    setBusy(false);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="space-y-2"
    >
      <textarea
        autoFocus={Boolean(onCancel)}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
          if (e.key === "Escape") onCancel?.();
        }}
        rows={2}
        maxLength={2000}
        aria-label={label}
        placeholder={`${label}... (@username to mention)`}
        className="w-full select-text resize-none rounded-xl border border-line bg-white px-3 py-2 text-sm focus:border-forest"
      />
      <div className="flex justify-end gap-2">
        {onCancel && <button type="button" onClick={onCancel} className={small}>Cancel</button>}
        <Button type="submit" disabled={!text.trim() || busy}>{label}</Button>
      </div>
    </form>
  );
}

function CommentItem({
  comment,
  mine,
  canDelete,
  actions,
}: {
  comment: BoardComment;
  mine: boolean;
  canDelete: boolean;
  actions: ReturnType<typeof useComments>;
}) {
  const [editing, setEditing] = useState(false);
  const [sure, setSure] = useState(false);

  return (
    <li className="flex gap-2">
      <Avatar name={comment.author.name} src={comment.author.avatar} />
      <div className="min-w-0 flex-1">
        <p className="text-sm">
          <span className="font-bold">{comment.author.name}</span>{" "}
          <span className="text-xs text-muted">{when(comment.createdAt)}</span>
        </p>
        {editing ? (
          <CommentForm
            label="Save"
            initial={comment.body}
            onCancel={() => setEditing(false)}
            onSubmit={async (body) => {
              const done = await actions.edit(comment.id, body);
              if (done) setEditing(false);
              return done;
            }}
          />
        ) : (
          <p className="select-text whitespace-pre-wrap break-words text-sm">
            <Text body={comment.body} />
            {comment.editedAt && <span className="text-xs text-muted"> (edited)</span>}
          </p>
        )}
        {!editing && (mine || canDelete) && (
          <div className="flex gap-3">
            {mine && <button onClick={() => setEditing(true)} className={small}>Edit</button>}
            {canDelete && (
              <button
                onClick={() => (sure ? actions.remove(comment.id) : setSure(true))}
                onBlur={() => setSure(false)}
                className="cursor-pointer text-xs font-semibold text-clay"
              >
                {sure ? "Sure?" : "Delete"}
              </button>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

export function CommentsPanel({
  actions,
  threads,
  openId,
  spot,
  myId,
  manages,
  canEdit,
  onOpen,
  onStarted,
  onClose,
}: {
  actions: ReturnType<typeof useComments>;
  threads: BoardComment[]; // the first comment of each thread, oldest first
  openId: string | null;
  spot: CommentSpot | null; // set while writing a new thread
  myId: string;
  manages: boolean; // may delete other people's comments
  canEdit: boolean;
  onOpen: (id: string | null) => void;
  onStarted: (id: string) => void;
  onClose: () => void;
}) {
  const [showResolved, setShowResolved] = useState(false);
  const open = threads.find((t) => t.id === openId);
  const replies = (id: string) => actions.comments.filter((c) => c.parentId === id);
  const listed = threads.filter((t) => showResolved || !t.resolvedAt);

  return (
    <aside
      aria-label="Comments"
      className="absolute inset-x-3 bottom-32 z-10 flex max-h-[45dvh] flex-col rounded-2xl border border-line bg-card shadow-lg md:bottom-24 md:left-auto md:top-24 md:max-h-none md:w-80"
    >
      <div className="flex items-center justify-between border-b border-line px-3 py-2">
        {open || spot ? (
          <button onClick={() => onOpen(null)} className={small}>&larr; All comments</button>
        ) : (
          <h2 className="font-display font-semibold">Comments</h2>
        )}
        <button onClick={onClose} aria-label="Close comments" className="cursor-pointer text-lg leading-none text-muted hover:text-clay">&times;</button>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {actions.error && <ErrorNote>{actions.error}</ErrorNote>}

        {spot ? (
          <CommentForm
            label="Comment"
            onCancel={() => onOpen(null)}
            onSubmit={async (body) => {
              const done = await actions.start(body, spot);
              if (done?.comment) onStarted(done.comment.id);
              return done;
            }}
          />
        ) : open ? (
          <>
            {(canEdit || open.author.id === myId) && (
              <Button variant="soft" onClick={() => actions.resolve(open.id, !open.resolvedAt)}>
                {open.resolvedAt ? "Reopen" : "Resolve"}
              </Button>
            )}
            <ul className="space-y-3">
              {[open, ...replies(open.id)].map((comment) => (
                <CommentItem
                  key={comment.id}
                  comment={comment}
                  mine={comment.author.id === myId}
                  canDelete={comment.author.id === myId || manages}
                  actions={actions}
                />
              ))}
            </ul>
            <CommentForm key={open.id} label="Reply" onSubmit={(body) => actions.reply(open.id, body)} />
          </>
        ) : (
          <>
            <p className="text-xs text-muted">Click on the board or on an item to add a comment.</p>
            {listed.length === 0 && <p className="py-4 text-center text-sm text-muted">No comments yet.</p>}
            <ul className="space-y-2">
              {listed.map((thread) => (
                <li key={thread.id}>
                  <button onClick={() => onOpen(thread.id)} className="w-full cursor-pointer rounded-xl border border-line p-2 text-left hover:border-forest">
                    <span className="block text-sm font-semibold">
                      {thread.author.name}
                      {thread.resolvedAt && <span className="text-xs text-muted"> (resolved)</span>}
                    </span>
                    <span className="block truncate text-sm">{thread.body}</span>
                    <span className="block text-xs text-muted">
                      {when(thread.createdAt)} &middot; {replies(thread.id).length} replies
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <label className="flex items-center gap-2 text-xs text-muted">
              <input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved(e.target.checked)} />
              Show resolved
            </label>
          </>
        )}
      </div>
    </aside>
  );
}
