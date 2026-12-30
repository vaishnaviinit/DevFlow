"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AppNav } from "@/components/app-nav";
import { Button, ErrorNote } from "@/components/ui";
import { ActionCard } from "./action-card";
import {
  ask,
  deleteConversation,
  listConversations,
  readConversation,
  setActionState,
  type Action,
  type ChatMessage,
  type Conversation,
  type Source,
} from "./client";

const examples = [
  "What should I work on today?",
  "Which tasks are overdue?",
  "What did we decide in chat recently?",
  "Summarise the latest shared document",
];

// Shows **bold** and `code`. Everything stays plain text, never HTML.
function RichText({ text }: { text: string }) {
  return (
    <p className="whitespace-pre-wrap break-words">
      {text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g).map((part, i) => {
        if (part.startsWith("**") && part.endsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
        if (part.startsWith("`") && part.endsWith("`"))
          return <code key={i} className="rounded bg-line/60 px-1">{part.slice(1, -1)}</code>;
        return part;
      })}
    </p>
  );
}

// only the sources the answer really points to
function Cited({ message }: { message: ChatMessage }) {
  const cited: Source[] = message.sources.filter((s) => message.content.includes(`[${s.number}]`));
  if (cited.length === 0) return null;
  return (
    <ul className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
      {cited.map((s) => (
        <li key={s.number}>
          <Link href={s.link} className="block rounded-lg border border-line px-2.5 py-1 text-xs text-muted hover:border-forest">
            [{s.number}] {s.kind}: {s.title}
            {s.location && `, ${s.location}`}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function Assistant({ workspaceId }: { workspaceId: string }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const running = useRef<AbortController | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  const loadList = useCallback(
    () =>
      listConversations(workspaceId)
        .then(setConversations)
        .catch((e: Error) => setError(e.message)),
    [workspaceId]
  );

  useEffect(() => {
    void loadList();
    return () => running.current?.abort();
  }, [loadList]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages, status]);

  // changes the answer that is being written
  const updateAnswer = (change: (answer: ChatMessage) => ChatMessage) =>
    setMessages((all) => [...all.slice(0, -1), change(all[all.length - 1])]);

  const markAction = (id: string, state: Action["state"]) =>
    setMessages((all) =>
      all.map((m) =>
        m.actions?.some((a) => a.id === id)
          ? { ...m, actions: m.actions.map((a) => (a.id === id ? { ...a, state } : a)) }
          : m
      )
    );

  const answerAction = async (id: string, state: "done" | "dismissed") => {
    markAction(id, state);
    if (conversationId) {
      // the task is already saved, so a failure here is not worth an error
      await setActionState(workspaceId, conversationId, id, state).catch(() => undefined);
    }
  };

  const submit = async (question: string) => {
    const text = question.trim();
    if (!text || busy) return;
    const before = messages;
    setBusy(true);
    setError("");
    setDraft("");
    setStatus("Thinking");
    setMessages([
      ...before,
      { role: "user", content: text, sources: [] },
      { role: "assistant", content: "", sources: [] },
    ]);

    // take the question back so it can be sent again
    const undo = (reason: string) => {
      setError(reason);
      setMessages(before);
      setDraft(text);
    };

    const controller = new AbortController();
    running.current = controller;
    try {
      await ask(
        workspaceId,
        text,
        conversationId,
        (event) => {
          if (event.name === "status") setStatus(event.data);
          else if (event.name === "sources") updateAnswer((a) => ({ ...a, sources: event.data }));
          else if (event.name === "token") {
            setStatus("");
            updateAnswer((a) => ({ ...a, content: a.content + event.data }));
          } else if (event.name === "actions") {
            event.data.forEach((a) => a.replaces && markAction(a.replaces, "replaced"));
            updateAnswer((a) => ({ ...a, actions: event.data }));
          } else if (event.name === "error") undo(event.data);
          else {
            setConversationId(event.data.conversationId);
            void loadList();
          }
        },
        controller.signal
      );
    } catch (e) {
      if (!controller.signal.aborted) undo((e as Error).message);
    } finally {
      setBusy(false);
      setStatus("");
    }
  };

  const open = async (id: string) => {
    setError("");
    try {
      setMessages(await readConversation(workspaceId, id));
      setConversationId(id);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const startNew = () => {
    setConversationId(null);
    setMessages([]);
    setError("");
  };

  const remove = async (id: string) => {
    if (!window.confirm("Delete this conversation?")) return;
    try {
      await deleteConversation(workspaceId, id);
      if (id === conversationId) startNew();
      await loadList();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="flex h-dvh flex-col">
      <AppNav />
      <div className="mx-auto flex min-h-0 w-full max-w-5xl flex-1 flex-col gap-4 p-4 md:flex-row">
        <aside className="flex max-h-40 shrink-0 flex-col gap-2 md:max-h-none md:w-60">
          <Button onClick={startNew} disabled={busy}>New conversation</Button>
          <ul className="min-h-0 overflow-y-auto">
            {conversations.map((c) => (
              <li key={c.id} className={`flex items-center rounded-lg ${c.id === conversationId ? "bg-line/60" : ""}`}>
                <button type="button" disabled={busy} onClick={() => open(c.id)} className="min-w-0 flex-1 cursor-pointer truncate px-3 py-2 text-left text-sm">
                  {c.title}
                </button>
                <button type="button" disabled={busy} onClick={() => remove(c.id)} aria-label={`Delete ${c.title}`} className="cursor-pointer px-2 text-muted hover:text-clay">
                  &times;
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <main className="flex min-h-0 flex-1 flex-col gap-3">
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
            {messages.length === 0 && (
              <div className="pt-8 text-center">
                <h1 className="font-display text-2xl font-semibold">Workspace assistant</h1>
                <p className="mt-1 text-sm text-muted">Answers from your tasks, chat, whiteboards and shared documents. It can also add and change tasks, after you confirm.</p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {examples.map((q) => (
                    <Button key={q} variant="soft" onClick={() => submit(q)} disabled={busy}>{q}</Button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((m, i) =>
              m.role === "user" ? (
                <div key={i} className="ml-auto max-w-[85%] rounded-2xl bg-forest px-4 py-2.5 text-sm text-white">
                  <p className="whitespace-pre-wrap break-words">{m.content}</p>
                </div>
              ) : (
                m.content && (
                  <div key={i} className="max-w-[90%] rounded-2xl border border-line bg-card px-4 py-3 text-sm">
                    <RichText text={m.content} />
                    {m.actions?.map((a) => (
                      <ActionCard key={a.id} action={a} disabled={busy} onAnswer={(state) => answerAction(a.id, state)} />
                    ))}
                    <Cited message={m} />
                  </div>
                )
              )
            )}
            {status && <p role="status" className="text-sm text-muted">{status}...</p>}
            <div ref={bottom} />
          </div>

          {error && <ErrorNote>{error}</ErrorNote>}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit(draft);
            }}
            className="flex items-end gap-2"
          >
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void submit(draft);
                }
              }}
              rows={2}
              maxLength={2000}
              aria-label="Your question"
              placeholder="Ask about your workspace"
              className="flex-1 resize-none rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm focus:border-forest"
            />
            <Button type="submit" disabled={busy || !draft.trim()}>Ask</Button>
          </form>
        </main>
      </div>
    </div>
  );
}
