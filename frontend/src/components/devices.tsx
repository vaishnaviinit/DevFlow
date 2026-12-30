"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { Button, ErrorNote } from "./ui";
import { toast } from "@/components/toast";

// The devices you are logged in on.

interface Device {
  id: string;
  userAgent: string | null;
  lastUsedAt: string;
  current: boolean;
}

// a short readable name out of the long browser text
const describe = (agent: string | null) => {
  if (!agent) return "Unknown device";
  const find = (list: [RegExp, string][]) => list.find(([pattern]) => pattern.test(agent))?.[1];
  const browser = find([[/Edg\//, "Edge"], [/OPR\//, "Opera"], [/Chrome\//, "Chrome"], [/Firefox\//, "Firefox"], [/Safari\//, "Safari"]]);
  const system = find([[/Android/, "Android"], [/iPhone|iPad/, "iOS"], [/Windows/, "Windows"], [/Mac OS/, "macOS"], [/Linux/, "Linux"]]);
  return [browser ?? "Browser", system].filter(Boolean).join(" on ");
};

export function Devices() {
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [error, setError] = useState("");

  const load = () =>
    api<{ sessions: Device[] }>("/auth/sessions")
      .then((data) => setDevices(data.sessions))
      .catch((err: ApiError) => setError(err.message));

  useEffect(() => {
    void load();
  }, []);

  const end = async (path: string) => {
    setError("");
    try {
      await api(path, { method: "DELETE" });
      toast.success("Logged out");
      await load();
    } catch (err) {
      setError((err as ApiError).message);
    }
  };

  return (
    <section className="rounded-2xl border border-line bg-card p-6">
      <h2 className="mb-1 font-display text-xl font-semibold">Your devices</h2>
      <p className="mb-4 text-sm text-muted">A device you log out here can stay active for up to 15 minutes.</p>
      {error && <ErrorNote>{error}</ErrorNote>}
      <ul className="divide-y divide-line">
        {devices?.map((device) => (
          <li key={device.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
            <span>
              <span className="font-semibold">{describe(device.userAgent)}</span>
              <span className="block text-xs text-muted">
                {device.current ? "This device" : `Last used ${new Date(device.lastUsedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}`}
              </span>
            </span>
            {!device.current && (
              <button type="button" onClick={() => end(`/auth/sessions/${device.id}`)} className="cursor-pointer text-xs font-semibold text-clay hover:underline">
                Log out
              </button>
            )}
          </li>
        ))}
      </ul>
      {devices && devices.length > 1 && (
        <Button variant="soft" onClick={() => end("/auth/sessions")} className="mt-3">
          Log out all other devices
        </Button>
      )}
    </section>
  );
}
