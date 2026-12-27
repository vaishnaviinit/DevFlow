import type { Tool } from "./types";

// The row of tools. Each has a keyboard key.

const icon: Record<Tool, string> = {
  select: "M5 3l14 8-6 1.5-3 6z",
  hand: "M8 12V6a1.5 1.5 0 0 1 3 0v4-6a1.5 1.5 0 0 1 3 0v6-4a1.5 1.5 0 0 1 3 0v8c0 4-2 7-6 7s-5-3-7-7a1.5 1.5 0 0 1 2.500-1.500z",
  pen: "M4 20l4-1L19 8l-3-3L5 16z M14 7l3 3",
  highlighter: "M9 15l-3 5h5l1-2 8-9-4-4-9 8z M3 21h18",
  eraser: "M7 20L3 16l10-11 7 7-8 8z M8 11l7 7 M7 20h14",
  line: "M5 19L19 5",
  arrow: "M5 19L19 5 M9 5h10v10",
  rect: "M4 6h16v12H4z",
  ellipse: "M12 5c5 0 9 3 9 7s-4 7-9 7-9-3-9-7 4-7 9-7z",
  diamond: "M12 3l9 9-9 9-9-9z",
  text: "M5 6V4h14v2 M12 4v16 M9 20h6",
  sticky: "M4 4h16v11l-5 5H4z M15 20v-5h5",
  frame: "M8 3v18 M16 3v18 M3 8h18 M3 16h18",
};

export const tools: { tool: Tool; name: string; key: string }[] = [
  { tool: "select", name: "Select", key: "v" },
  { tool: "hand", name: "Move board", key: "h" },
  { tool: "pen", name: "Pen", key: "p" },
  { tool: "highlighter", name: "Highlighter", key: "m" },
  { tool: "eraser", name: "Eraser", key: "e" },
  { tool: "rect", name: "Rectangle", key: "r" },
  { tool: "ellipse", name: "Ellipse", key: "o" },
  { tool: "diamond", name: "Diamond", key: "d" },
  { tool: "line", name: "Line", key: "l" },
  { tool: "arrow", name: "Arrow", key: "a" },
  { tool: "text", name: "Text", key: "t" },
  { tool: "sticky", name: "Sticky note", key: "n" },
  { tool: "frame", name: "Frame", key: "f" },
];

export const toolButton =
  "flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-line/60 aria-pressed:bg-forest aria-pressed:text-white disabled:cursor-default disabled:opacity-35 disabled:hover:bg-transparent";

export function Icon({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={path} />
    </svg>
  );
}

export function Toolbar({
  tool,
  onTool,
  onImage,
  onIcons,
  iconsOpen,
}: {
  tool: Tool;
  onTool: (tool: Tool) => void;
  onImage: () => void;
  onIcons: () => void;
  iconsOpen: boolean;
}) {
  return (
    <div role="toolbar" aria-label="Drawing tools" className="flex max-w-full gap-1 overflow-x-auto rounded-2xl border border-line bg-card p-1.5 shadow-lg">
      {tools.map((t) => (
        <button key={t.tool} onClick={() => onTool(t.tool)} aria-pressed={tool === t.tool} aria-label={t.name} title={`${t.name} (${t.key.toUpperCase()})`} className={toolButton}>
          <Icon path={icon[t.tool]} />
        </button>
      ))}
      <button onClick={onIcons} aria-pressed={iconsOpen} aria-label="Icon library" title="Icon library (I)" className={toolButton}>
        <Icon path="M4 4h6v6H4z M17 4a3 3 0 1 1 0 6 3 3 0 0 1 0-6z M7 14l3.500 6h-7z M14 14h6v6h-6z" />
      </button>
      <button onClick={onImage} aria-label="Add picture" title="Add picture" className={toolButton}>
        <Icon path="M4 5h16v14H4z M4 16l5-5 4 4 3-3 4 4 M15 9h.01" />
      </button>
    </div>
  );
}
