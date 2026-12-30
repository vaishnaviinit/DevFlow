"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

// Short messages in the corner of the screen.
// Call toast.success("Task created") from anywhere. <Toaster /> shows them.

type Kind = "success" | "error" | "info";

interface Toast {
  id: number;
  kind: Kind;
  text: string;
  onOpen?: () => void; // makes the message clickable
}

const none: Toast[] = [];
let toasts = none;
let lastId = 0;
const listeners = new Set<() => void>();

const change = (next: Toast[]) => {
  toasts = next;
  listeners.forEach((listener) => listener());
};

const close = (id: number) => change(toasts.filter((t) => t.id !== id));

const show = (kind: Kind, text: string, onOpen?: () => void) => {
  const id = ++lastId;
  // only the newest few, so the screen never fills up
  change([...toasts, { id, kind, text, onOpen }].slice(-4));
  // errors and messages you can click stay a little longer
  setTimeout(() => close(id), kind === "success" ? 3500 : 7000);
};

export const toast = {
  success: (text: string) => show("success", text),
  error: (text: string) => show("error", text),
  info: (text: string, onOpen?: () => void) => show("info", text, onOpen),
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const edge = { success: "border-l-forest", error: "border-l-clay", info: "border-l-honey" };

export function Toaster() {
  const list = useSyncExternalStore(subscribe, () => toasts, () => none);
  const box = useRef<HTMLDivElement>(null);
  const newest = list.at(-1)?.id;

  // A popover sits above everything, also above an open <dialog>. Opening it
  // again moves it in front of a popup that was opened after it.
  useEffect(() => {
    const element = box.current;
    if (!element?.showPopover) return; // an old browser still shows the messages
    if (element.matches(":popover-open")) element.hidePopover();
    element.showPopover();
  }, [newest]);

  return (
    <div
      ref={box}
      popover="manual"
      aria-live="polite"
      className="fixed inset-auto right-4 bottom-4 z-50 m-0 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2 overflow-visible border-0 bg-transparent p-0"
    >
      {list.map((t) => (
        <div
          key={t.id}
          role={t.kind === "error" ? "alert" : undefined}
          className={`flex items-start gap-2 rounded-xl border border-l-4 border-line bg-card py-3 pr-2 pl-3.5 text-sm text-ink shadow-lg ${edge[t.kind]}`}
        >
          {t.onOpen ? (
            <button
              type="button"
              onClick={() => {
                close(t.id);
                t.onOpen?.();
              }}
              className="min-w-0 flex-1 cursor-pointer text-left break-words hover:underline"
            >
              {t.text}
            </button>
          ) : (
            <p className="min-w-0 flex-1 break-words">{t.text}</p>
          )}
          <button type="button" onClick={() => close(t.id)} aria-label="Dismiss message" className="cursor-pointer px-1.5 text-lg leading-none text-muted">
            &times;
          </button>
        </div>
      ))}
    </div>
  );
}
