"use client";

import { useState } from "react";
import { Glyph } from "./icon-glyph";
import { iconGroups } from "./icons";

// The side panel to search icons. Click one, or drag it onto the board.

export const ICON_DRAG = "application/x-devflow-icon";

export function IconLibrary({ onPick, onClose }: { onPick: (id: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const words = query.trim().toLowerCase();
  const groups = iconGroups
    .map((g) => ({ ...g, icons: g.icons.filter((i) => i.search.includes(words)) }))
    .filter((g) => g.icons.length > 0);

  return (
    <aside
      aria-label="Icon library"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      className="absolute bottom-20 right-3 top-32 z-10 flex w-72 max-w-[calc(100vw-1.5rem)] flex-col rounded-2xl border border-line bg-card shadow-lg md:top-20"
    >
      <div className="flex items-center gap-2 border-b border-line p-2.5">
        <input
          type="search"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search: redis, queue, auth..."
          aria-label="Search icons"
          className="min-w-0 flex-1 select-text rounded-lg border border-line bg-white px-3 py-1.5 text-sm"
        />
        <button onClick={onClose} aria-label="Close icon library" className="cursor-pointer px-2 text-xl leading-none text-muted">
          &times;
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-2.5">
        {groups.length === 0 && <p className="p-4 text-center text-sm text-muted">No icon found.</p>}
        {groups.map((group) => (
          <section key={group.title} className="mb-3">
            <h3 className="mb-1.5 text-xs font-bold text-muted">{group.title}</h3>
            <div className="grid grid-cols-3 gap-1.5">
              {group.icons.map((icon) => (
                <button
                  key={icon.id}
                  onClick={() => onPick(icon.id)}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData(ICON_DRAG, icon.id)}
                  title={icon.name}
                  className="flex cursor-grab flex-col items-center gap-1 rounded-lg border border-transparent p-2 hover:border-line hover:bg-white"
                >
                  <svg viewBox="0 0 24 24" className="h-7 w-7" aria-hidden>
                    <Glyph icon={icon} color="#1d2721" />
                  </svg>
                  <span className="w-full truncate text-center text-[11px]">{icon.name}</span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </aside>
  );
}
