"use client";

import { useEffect, useId, useRef } from "react";

// Small building blocks used on many screens.

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      {/* three little board columns */}
      <span className="flex h-8 w-8 items-end justify-center gap-[3px] rounded-lg bg-forest p-1.5">
        <span className="h-full w-1.5 rounded-sm bg-paper" />
        <span className="h-3/5 w-1.5 rounded-sm bg-honey" />
        <span className="h-4/5 w-1.5 rounded-sm bg-moss" />
      </span>
      <span className={`font-display text-xl font-semibold ${light ? "text-paper" : "text-ink"}`}>
        DevFlow
      </span>
    </span>
  );
}

const buttonStyles = {
  primary: "bg-forest text-white hover:bg-forest-dark",
  soft: "border border-line bg-card text-ink hover:border-forest/50",
};

export function Button({
  variant = "primary",
  className = "",
  ...props
}: React.ComponentProps<"button"> & { variant?: keyof typeof buttonStyles }) {
  return (
    <button
      className={`cursor-pointer rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:cursor-wait disabled:opacity-60 ${buttonStyles[variant]} ${className}`}
      {...props}
    />
  );
}

export function Field({
  label,
  error,
  ...props
}: React.ComponentProps<"input"> & { label: string; error?: string }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={Boolean(error)}
        className="w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm placeholder:text-muted/60 focus:border-forest aria-invalid:border-clay"
        {...props}
      />
      {error && <p className="mt-1 text-sm text-clay">{error}</p>}
    </div>
  );
}

export function ErrorNote({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-xl border border-clay/30 bg-clay/10 px-3.5 py-2.5 text-sm text-clay">
      {children}
    </p>
  );
}

// A popup. The browser's own <dialog> handles Escape and keyboard focus for us.
export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      className="m-auto w-[min(28rem,calc(100%-2rem))] rounded-2xl border border-line bg-card p-6 text-ink backdrop:bg-night/50"
    >
      <div className="mb-5 flex items-center justify-between">
        <h2 className="font-display text-xl font-semibold">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="cursor-pointer px-2 text-2xl leading-none text-muted">
          &times;
        </button>
      </div>
      {children}
    </dialog>
  );
}

// First letters of a name inside a coloured circle
const avatarColors = ["bg-forest", "bg-clay", "bg-teal", "bg-honey", "bg-moss"];

export function Avatar({ name }: { name: string }) {
  const initials = name.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  // same name always gets the same colour
  const color = avatarColors[[...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % avatarColors.length];
  return (
    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${color}`}>
      {initials}
    </span>
  );
}
