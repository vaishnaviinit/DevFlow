"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { ErrorNote, Modal } from "../ui";

// Who did what in this project.

interface Entry {
  id: string;
  text: string;
  createdAt: string;
  actor: { name: string };
}

export function ActivityDialog({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ activity: Entry[] }>(`/projects/${projectId}/activity`)
      .then((data) => setEntries(data.activity))
      .catch((err: ApiError) => setError(err.message));
  }, [projectId]);

  return (
    <Modal title="Activity" onClose={onClose}>
      {error && <ErrorNote>{error}</ErrorNote>}
      {!entries && !error && <p className="text-muted">Loading...</p>}
      {entries?.length === 0 && <p className="text-sm text-muted">Nothing yet. Changes from now on appear here.</p>}
      <ul className="max-h-[60dvh] divide-y divide-line overflow-y-auto">
        {entries?.map((entry) => (
          <li key={entry.id} className="py-2.5 text-sm">
            <span className="font-semibold">{entry.actor.name}</span> {entry.text}
            <span className="block text-xs text-muted">
              {new Date(entry.createdAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
            </span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
