"use client";

import { useState } from "react";
import { api, ApiError } from "@/lib/api";

// A reminder shown until the email is confirmed. Nothing is blocked.
export function VerifyBanner({ email }: { email: string }) {
  const [message, setMessage] = useState("");

  const resend = async () => {
    try {
      await api("/auth/send-verification", { method: "POST" });
      setMessage("Sent. Check your inbox.");
    } catch (err) {
      setMessage((err as ApiError).message);
    }
  };

  return (
    <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-honey/50 bg-honey/15 px-4 py-3 text-sm">
      <p>Please confirm your email <strong>{email}</strong>.</p>
      <button onClick={resend} className="cursor-pointer font-semibold text-forest hover:underline">
        Send the link again
      </button>
      {message && <p role="status" className="text-muted">{message}</p>}
    </div>
  );
}
