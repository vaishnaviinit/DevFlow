"use client";

import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { Attachment } from "@/lib/types";
import { Button } from "../ui";
import { sizeText } from "./attachment-view";
import { useRecorder } from "./use-recorder";

// The message box with the attach and voice buttons.

const MAX_FILES = 5;
const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPT = ".png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.md,.csv,.zip,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.mp3,.wav,.m4a,.ogg,.webm";

// a file waiting to be sent
interface Pending {
  key: string;
  name: string;
  attachment?: Attachment; // set when the upload is done
  error?: string;
}

const iconButton = "cursor-pointer rounded-xl border border-line bg-white p-2.5 text-muted hover:border-forest hover:text-forest disabled:opacity-50";

export function Composer({
  workspaceId,
  draft,
  onDraft,
  inputRef,
  disabled,
  onTyping,
  onSend,
}: {
  workspaceId: string;
  draft: string;
  onDraft: (text: string) => void;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  disabled: boolean;
  onTyping: (isTyping: boolean) => void;
  onSend: (body: string, files: Attachment[]) => void;
}) {
  const [pending, setPending] = useState<Pending[]>([]);
  const [warning, setWarning] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const typingSent = useRef(0);
  const idle = useRef<ReturnType<typeof setTimeout>>(undefined);

  // upload as soon as a file is chosen, so sending is instant
  const addFiles = (files: File[]) => {
    setWarning("");
    const room = MAX_FILES - pending.length;
    if (files.length > room) setWarning(`Up to ${MAX_FILES} files per message.`);

    files.slice(0, room).forEach(async (file) => {
      if (file.size > MAX_BYTES) {
        setWarning(`${file.name} is bigger than ${sizeText(MAX_BYTES)}.`);
        return;
      }
      const key = crypto.randomUUID();
      const update = (changes: Partial<Pending>) =>
        setPending((old) => old.map((p) => (p.key === key ? { ...p, ...changes } : p)));
      setPending((old) => [...old, { key, name: file.name }]);
      try {
        const data = await api<{ attachment: Attachment }>(
          `/workspaces/${workspaceId}/files?name=${encodeURIComponent(file.name)}`,
          { method: "POST", body: file }
        );
        update({ attachment: data.attachment });
      } catch (err) {
        update({ error: (err as ApiError).message });
      }
    });
  };

  const recorder = useRecorder((file) => addFiles([file]));

  const stopTyping = () => {
    clearTimeout(idle.current);
    if (typingSent.current) onTyping(false);
    typingSent.current = 0;
  };

  useEffect(() => () => clearTimeout(idle.current), []);

  // tell the others at most every 2 seconds, and stop after 3 quiet seconds
  const type = (text: string) => {
    onDraft(text);
    if (!text) return stopTyping();
    if (Date.now() - typingSent.current > 2000) {
      typingSent.current = Date.now();
      onTyping(true);
    }
    clearTimeout(idle.current);
    idle.current = setTimeout(stopTyping, 3000);
  };

  const uploading = pending.some((p) => !p.attachment && !p.error);
  const ready = pending.flatMap((p) => (p.attachment ? [p.attachment] : []));
  const canSend = !disabled && !uploading && (draft.trim().length > 0 || ready.length > 0);

  const submit = () => {
    if (!canSend) return;
    onSend(draft.trim(), ready);
    onDraft("");
    setPending([]);
    setWarning("");
    stopTyping();
  };

  return (
    <div>
      {(warning || recorder.error) && <p role="alert" className="mb-2 text-xs text-clay">{warning || recorder.error}</p>}

      {pending.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-2">
          {pending.map((p) => (
            <li key={p.key} className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${p.error ? "border-clay text-clay" : "border-line bg-paper"}`}>
              <span className="max-w-48 truncate font-semibold">{p.name}</span>
              <span className="text-muted">{p.error ?? (p.attachment ? sizeText(p.attachment.size) : "uploading...")}</span>
              <button
                type="button"
                onClick={() => setPending((old) => old.filter((x) => x.key !== p.key))}
                aria-label={`Remove ${p.name}`}
                className="cursor-pointer text-base leading-none text-muted hover:text-clay"
              >
                &times;
              </button>
            </li>
          ))}
        </ul>
      )}

      {recorder.seconds !== null ? (
        <div className="flex items-center gap-3 rounded-xl border border-clay/40 bg-clay/10 px-4 py-2">
          <span className="h-3 w-3 animate-pulse rounded-full bg-clay" />
          <span className="text-sm font-semibold">
            Recording {Math.floor(recorder.seconds / 60)}:{String(recorder.seconds % 60).padStart(2, "0")}
          </span>
          <button type="button" onClick={() => recorder.stop(false)} className="ml-auto cursor-pointer text-sm text-muted">
            Cancel
          </button>
          <Button type="button" onClick={() => recorder.stop(true)}>Done</Button>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="flex items-end gap-2"
        >
          <input
            ref={picker}
            type="file"
            multiple
            accept={ACCEPT}
            className="hidden"
            onChange={(e) => {
              addFiles([...(e.target.files ?? [])]);
              e.target.value = ""; // so the same file can be picked again
            }}
          />
          <button type="button" onClick={() => picker.current?.click()} disabled={disabled} aria-label="Attach files" title="Attach pictures or documents" className={iconButton}>
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
              <path d="M20 11 12.5 18.5a5 5 0 0 1-7-7L13 4a3.3 3.3 0 0 1 4.7 4.7l-7.6 7.6a1.7 1.7 0 0 1-2.4-2.4L14.5 7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button type="button" onClick={recorder.start} disabled={disabled} aria-label="Record a voice note" title="Record a voice note" className={iconButton}>
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
              <path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z M5 11a7 7 0 0 0 14 0 M12 18v3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <textarea
            ref={inputRef}
            value={draft}
            onChange={(e) => type(e.target.value)}
            onPaste={(e) => {
              // lets you paste a screenshot straight into the chat
              const files = [...e.clipboardData.files];
              if (files.length) {
                e.preventDefault();
                addFiles(files);
              }
            }}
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
            disabled={disabled}
            className="max-h-32 min-w-0 flex-1 resize-none rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm [field-sizing:content] focus:border-forest"
          />
          <Button type="submit" disabled={!canSend}>Send</Button>
        </form>
      )}
    </div>
  );
}
