"use client";

import { useState } from "react";
import type { ChatMessage } from "@/lib/types";
import { Avatar } from "../ui";
import { AttachmentView } from "./attachment-view";

// Colours the @usernames. Your own name gets a stronger colour.
// The text is never treated as HTML, so nobody can inject code.
function Text({ body, myUsername }: { body: string; myUsername: string }) {
  return body.split(/(@[a-z0-9_]{3,20})/gi).map((part, i) => {
    if (!part.startsWith("@")) return part;
    const isMe = part.slice(1).toLowerCase() === myUsername;
    return (
      <span key={i} className={`rounded px-0.5 font-semibold ${isMe ? "bg-honey/35" : "text-forest"}`}>
        {part}
      </span>
    );
  });
}

const time = (date: string) =>
  new Date(date).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export function MessageItem({
  message,
  showName,
  myId,
  myUsername,
  canModerate,
  onEdit,
  onDelete,
}: {
  message: Omit<ChatMessage, "channelId">;
  showName: boolean; // false when the same person wrote the line above
  myId: string;
  myUsername: string;
  canModerate: boolean;
  onEdit: (body: string) => void;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isMine = message.sender.id === myId;
  const canDelete = isMine || canModerate;

  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = String(new FormData(event.currentTarget).get("body")).trim();
    if (body && body !== message.body) onEdit(body);
    setEditing(false);
  };

  return (
    <li className={`group flex gap-3 rounded-lg px-2 hover:bg-line/40 ${showName ? "mt-3 py-1" : "py-0.5"}`}>
      <div className="w-9 shrink-0">{showName && <Avatar name={message.sender.name} src={message.sender.avatar} />}</div>
      <div className="min-w-0 flex-1">
        {showName && (
          <p className="text-sm">
            <span className="font-bold">{message.sender.name}</span>{" "}
            <span className="text-xs text-muted">@{message.sender.username} &middot; {time(message.createdAt)}</span>
          </p>
        )}

        {message.deletedAt ? (
          <p className="text-sm italic text-muted">This message was deleted</p>
        ) : editing ? (
          <form onSubmit={save} className="flex gap-2">
            <input
              name="body"
              defaultValue={message.body}
              maxLength={2000}
              autoFocus
              aria-label="Edit message"
              onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
              className="min-w-0 flex-1 rounded-lg border border-line bg-white px-3 py-1.5 text-sm"
            />
            <button className="cursor-pointer text-sm font-semibold text-forest">Save</button>
            <button type="button" onClick={() => setEditing(false)} className="cursor-pointer text-sm text-muted">Cancel</button>
          </form>
        ) : (
          <p className="whitespace-pre-wrap break-words text-sm">
            <Text body={message.body} myUsername={myUsername} />
            {message.editedAt && <span className="text-xs text-muted"> (edited)</span>}
          </p>
        )}

        {message.attachments.length > 0 && (
          <div className="mt-1.5 flex flex-wrap items-start gap-2">
            {message.attachments.map((file) => (
              <AttachmentView key={file.id} file={file} />
            ))}
          </div>
        )}
      </div>

      {!message.deletedAt && !editing && canDelete && (
        <div className="flex shrink-0 items-start gap-3 text-xs font-semibold opacity-0 focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
          {isMine && (
            <button onClick={() => setEditing(true)} className="cursor-pointer text-muted hover:text-forest">Edit</button>
          )}
          <button
            onClick={() => (confirmDelete ? onDelete() : setConfirmDelete(true))}
            onBlur={() => setConfirmDelete(false)}
            className="cursor-pointer text-clay"
          >
            {confirmDelete ? "Sure?" : "Delete"}
          </button>
        </div>
      )}
    </li>
  );
}
