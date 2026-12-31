"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { updateUser } from "@/lib/session";
import type { User } from "@/lib/types";
import { toast } from "./toast";
import { Avatar } from "./ui";

// Choose, change or remove your profile photo.

const SIDE = 256;

// Cuts the middle square out of a picture and makes it a small JPEG. This also
// drops hidden details that phones save in photos, such as the location.
const toSquareJpeg = async (file: File) => {
  const picture = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw new Error("This file is not a picture the browser can open. Try a JPG or PNG.");
  });
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIDE;
  const context = canvas.getContext("2d")!;
  // JPEG has no see-through parts, so put white behind them
  context.fillStyle = "#fff";
  context.fillRect(0, 0, SIDE, SIDE);
  const side = Math.min(picture.width, picture.height);
  context.drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side, 0, 0, SIDE, SIDE);
  picture.close();
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not read the picture"))), "image/jpeg", 0.85)
  );
};

export function PhotoPicker({ user, onSaved }: { user: User; onSaved: (user: User) => void }) {
  const [busy, setBusy] = useState(false);

  const save = async (request: () => Promise<{ user: User }>, done: string) => {
    setBusy(true);
    try {
      const data = await request();
      onSaved(data.user);
      updateUser(data.user);
      toast.success(done);
    } catch (err) {
      toast.error((err as Error).message);
    }
    setBusy(false);
  };

  const choose = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ""; // so the same file can be chosen again
    if (!file) return;
    void save(async () => api("/auth/me/avatar", { method: "POST", body: await toSquareJpeg(file) }), "Photo updated");
  };

  return (
    <div className="flex flex-col items-center gap-1.5">
      <Avatar name={user.name} src={user.avatar} large />
      <label className="cursor-pointer text-xs font-semibold text-forest hover:underline has-focus-visible:underline">
        {busy ? "Saving..." : user.avatar ? "Change photo" : "Upload photo"}
        <input type="file" accept="image/*" onChange={choose} disabled={busy} className="sr-only" />
      </label>
      {user.avatar && (
        <button
          type="button"
          onClick={() => save(() => api("/auth/me/avatar", { method: "DELETE" }), "Photo removed")}
          disabled={busy}
          className="cursor-pointer text-xs text-muted hover:text-clay"
        >
          Remove
        </button>
      )}
    </div>
  );
}
