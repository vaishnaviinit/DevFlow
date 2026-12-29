"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { getSession, saveSession, updateUser } from "@/lib/session";
import type { User } from "@/lib/types";
import { Avatar, Button, ErrorNote, Field } from "./ui";
import { VerifyBanner } from "./verify-banner";
import { ConnectCard } from "./github/connect-card";
import { Devices } from "./devices";
import { EmailSettings } from "./email-settings";
import { PushSettings } from "./push-settings";

// Your details and your password.

const panel = "rounded-2xl border border-line bg-card p-6";

export function Profile() {
  // ask the server for the newest details
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ user: User }>("/auth/me")
      .then((data) => {
        setUser(data.user);
        updateUser(data.user);
      })
      .catch((err: ApiError) => setError(err.message));
  }, []);

  return (
    <main className="mx-auto max-w-2xl space-y-6 p-5 sm:p-8">
      {error && <ErrorNote>{error}</ErrorNote>}
      {!user && !error && <p className="text-muted">Loading your profile...</p>}
      {user && (
        <>
          <header className="flex items-center gap-4">
            {user.avatar ? (
              // a plain <img>, because the address can be on any website
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.avatar} alt="" className="h-16 w-16 rounded-full object-cover" />
            ) : (
              <Avatar name={user.name} />
            )}
            <div>
              <h1 className="font-display text-3xl font-semibold">{user.name}</h1>
              <p className="text-muted">@{user.username} &middot; {user.email}</p>
            </div>
          </header>
          {!user.emailVerifiedAt && <VerifyBanner email={user.email} />}
          <DetailsForm user={user} onSaved={setUser} />
          <EmailSettings user={user} onSaved={setUser} />
          <PushSettings />
          <ConnectCard />
          <PasswordForm />
          <Devices />
        </>
      )}
    </main>
  );
}

function DetailsForm({ user, onSaved }: { user: User; onSaved: (user: User) => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<ApiError | null>(null);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError(null);
    setMessage("");
    try {
      const data = await api<{ user: User }>("/auth/me", { method: "PATCH", body });
      onSaved(data.user);
      updateUser(data.user);
      setMessage("Saved");
    } catch (err) {
      setError(err as ApiError);
    }
    setBusy(false);
  };

  const fieldError = (name: string) => error?.fields[name]?.[0];

  return (
    <section className={panel}>
      <h2 className="mb-4 font-display text-xl font-semibold">Your details</h2>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name" name="name" defaultValue={user.name} minLength={2} maxLength={60} required error={fieldError("name")} />
        <Field label="Username" name="username" defaultValue={user.username} maxLength={20} required error={fieldError("username")} />
        <Field label="About you" name="bio" defaultValue={user.bio ?? ""} maxLength={500} error={fieldError("bio")} />
        <Field label="Photo link" name="avatar" type="url" placeholder="https://..." defaultValue={user.avatar ?? ""} error={fieldError("avatar")} />
        <Field label="GitHub" name="githubUrl" type="url" placeholder="https://github.com/you" defaultValue={user.githubUrl ?? ""} error={fieldError("githubUrl")} />
        <Field label="LinkedIn" name="linkedinUrl" type="url" placeholder="https://linkedin.com/in/you" defaultValue={user.linkedinUrl ?? ""} error={fieldError("linkedinUrl")} />
        {error && !Object.keys(error.fields).length && <ErrorNote>{error.message}</ErrorNote>}
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Save details"}</Button>
          <span role="status" className="text-sm font-semibold text-forest">{message}</span>
        </div>
      </form>
    </section>
  );
}

function PasswordForm() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const tokens = await api<{ token: string; refreshToken: string }>("/auth/change-password", { method: "POST", body });
      // the old tokens stopped working, keep the new ones
      const session = getSession();
      if (session) saveSession({ ...session, ...tokens });
      form.reset();
      setMessage("Password changed. Other devices are logged out.");
    } catch (err) {
      setError((err as ApiError).message);
    }
    setBusy(false);
  };

  return (
    <section className={panel}>
      <h2 className="mb-4 font-display text-xl font-semibold">Change password</h2>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Current password" name="currentPassword" type="password" autoComplete="current-password" required />
        <Field label="New password" name="newPassword" type="password" autoComplete="new-password" minLength={8} required />
        {error && <ErrorNote>{error}</ErrorNote>}
        {message && <p role="status" className="text-sm font-semibold text-forest">{message}</p>}
        <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Change password"}</Button>
      </form>
    </section>
  );
}
