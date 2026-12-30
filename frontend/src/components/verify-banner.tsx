"use client";

import { api, ApiError } from "@/lib/api";
import { toast } from "@/components/toast";

// A reminder shown until the email is confirmed. Nothing is blocked.
export function VerifyBanner({ email }: { email: string }) {

  const resend = async () => {
    try {
      await api("/auth/send-verification", { method: "POST" });
      toast.success("Sent. Check your inbox.");
    } catch (err) {
      toast.error((err as ApiError).message);
    }
  };

  return (
    <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-honey/50 bg-honey/15 px-4 py-3 text-sm">
      <p>Please confirm your email <strong>{email}</strong>.</p>
      <button onClick={resend} className="cursor-pointer font-semibold text-forest hover:underline">
        Send the link again
      </button>
    </div>
  );
}
