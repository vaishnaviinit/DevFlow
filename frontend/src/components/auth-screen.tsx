"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ApiError, signIn } from "@/lib/api";
import { useSession } from "@/lib/session";
import { joinPath, PENDING_INVITE } from "@/lib/invite";
import { SocialLogin } from "./oauth/social-login";
import { Button, ErrorNote, Field, Logo } from "./ui";

// Login and register look almost the same, so they share this one screen.
export function AuthScreen({ mode }: { mode: "login" | "register" }) {
  const isRegister = mode === "register";
  const router = useRouter();
  const session = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  // logged in? go to the dashboard, or back to the invite you came from
  useEffect(() => {
    if (!session) return;
    const code = sessionStorage.getItem(PENDING_INVITE);
    router.replace(code ? joinPath(code) : "/dashboard");
  }, [session, router]);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const form = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    if (!form.username) delete form.username; // empty means "make one for me"
    try {
      await signIn(mode, form); // the effect above moves us on
    } catch (err) {
      setError(err as ApiError);
      setBusy(false);
    }
  };

  const fieldError = (name: string) => error?.fields[name]?.[0];
  const hasFieldErrors = error && Object.keys(error.fields).length > 0;

  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <section className="flex flex-col px-6 py-8 sm:px-12">
        <Logo />
        <div className="m-auto w-full max-w-sm py-10">
          <h1 className="font-display text-3xl font-semibold">
            {isRegister ? "Create your account" : "Welcome back"}
          </h1>
          <p className="mt-2 text-muted">
            {isRegister ? "Set up a workspace for your team in a minute." : "Log in to see what your team is working on."}
          </p>

          <SocialLogin />

          <form onSubmit={submit} className="mt-8 space-y-4">
            {isRegister && (
              <Field label="Full name" name="name" autoComplete="name" placeholder="Asha Verma" required error={fieldError("name")} />
            )}
            {isRegister && (
              <Field label="Username (optional)" name="username" autoComplete="username" placeholder="asha_v" maxLength={20} error={fieldError("username")} />
            )}
            <Field label="Email" name="email" type="email" autoComplete="email" placeholder="you@company.com" required error={fieldError("email")} />
            <Field
              label="Password"
              name="password"
              type="password"
              autoComplete={isRegister ? "new-password" : "current-password"}
              placeholder={isRegister ? "At least 8 characters" : "Your password"}
              minLength={isRegister ? 8 : undefined}
              required
              error={fieldError("password")}
            />
            {!isRegister && (
              <Link href="/forgot-password" className="block text-right text-sm font-semibold text-forest hover:underline">
                Forgot password?
              </Link>
            )}
            {error && !hasFieldErrors && <ErrorNote>{error.message}</ErrorNote>}
            <Button type="submit" disabled={busy} className="w-full py-3">
              {busy ? "Please wait..." : isRegister ? "Create account" : "Log in"}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-muted">
            {isRegister ? "Already have an account? " : "New to DevFlow? "}
            <Link href={isRegister ? "/login" : "/register"} className="font-semibold text-forest hover:underline">
              {isRegister ? "Log in" : "Create an account"}
            </Link>
          </p>
        </div>
      </section>

      <Showcase />
    </main>
  );
}

// The picture on the right side: a tiny example board. Hidden on phones.
const columns = [
  { name: "To do", dot: "bg-honey", cards: ["Plan the launch page", "Collect user feedback"] },
  { name: "In progress", dot: "bg-clay", cards: ["Build login screen"] },
  { name: "Done", dot: "bg-moss", cards: ["Set up the database", "Design the logo"] },
];

function Showcase() {
  return (
    <aside className="hidden flex-col justify-center bg-night p-12 text-paper lg:flex">
      <h2 className="max-w-md font-display text-4xl font-semibold leading-tight">
        Keep the whole team <span className="text-honey">moving together.</span>
      </h2>
      <p className="mt-4 max-w-md text-paper/70">
        Projects, tasks and people in one calm place, so nobody has to ask who is doing what.
      </p>
      <div aria-hidden className="mt-10 grid max-w-xl grid-cols-3 gap-3">
        {columns.map((column) => (
          <div key={column.name} className="rounded-2xl bg-white/5 p-3">
            <p className="mb-3 flex items-center gap-2 text-xs font-semibold text-paper/80">
              <span className={`h-2 w-2 rounded-full ${column.dot}`} />
              {column.name}
            </p>
            {column.cards.map((card) => (
              <div key={card} className="mb-2 rounded-xl bg-card p-3 text-xs font-medium text-ink">
                {card}
                <span className={`mt-3 block h-1 w-8 rounded-full ${column.dot}`} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </aside>
  );
}
