"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { Button, ErrorNote } from "../ui";

// "Continue with Google / GitHub". Only the ones set up on the server show.

// remembers the state we sent, to check the answer belongs to this browser tab
export const OAUTH_STATE = "devflow.oauth";

type Provider = "google" | "github";
const names: Record<Provider, string> = { google: "Google", github: "GitHub" };

export function SocialLogin() {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api<Record<Provider, boolean>>("/auth/oauth/providers")
      .then((data) => setProviders((Object.keys(names) as Provider[]).filter((p) => data[p])))
      // the form below still works, and shows its own error
      .catch(() => undefined);
  }, []);

  const start = async (provider: Provider) => {
    setError("");
    try {
      const { url, state } = await api<{ url: string; state: string }>(`/auth/oauth/${provider}/url`);
      sessionStorage.setItem(OAUTH_STATE, state);
      window.location.assign(url);
    } catch (err) {
      setError((err as ApiError).message);
    }
  };

  if (providers.length === 0) return null;

  return (
    <div className="mt-8 space-y-3">
      {providers.map((provider) => (
        <Button key={provider} variant="soft" onClick={() => start(provider)} className="w-full py-3">
          Continue with {names[provider]}
        </Button>
      ))}
      {error && <ErrorNote>{error}</ErrorNote>}
      <p className="text-center text-xs text-muted">or use your email</p>
    </div>
  );
}
