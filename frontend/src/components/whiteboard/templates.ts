import { newId } from "./use-board";
import type { ElementData } from "./types";

// Ready-made starting points. x and y are where the middle of it should go.

const base: ElementData = {
  type: "rect",
  x: 0,
  y: 0,
  w: 0,
  h: 0,
  z: 1,
  stroke: "#1d2721",
  fill: "transparent",
  strokeWidth: 2,
  dashed: false,
  opacity: 1,
  fontSize: 16,
  text: "",
};

const make = (data: Partial<ElementData>) => ({ id: newId(), data: { ...base, ...data } });

const columns = (x: number, y: number, z: number, titles: string[], colors: string[]) =>
  titles.flatMap((title, i) => [
    make({ type: "frame", x: x + i * 260 - 380, y: y - 200, w: 240, h: 400, z: -1 + i / 100, text: title }),
    make({ type: "sticky", x: x + i * 260 - 350, y: y - 170, w: 180, h: 140, z: z + i, fill: colors[i], text: "Double-click to write" }),
  ]);

export const templates = {
  Retrospective: (x: number, y: number, z: number) =>
    columns(x, y, z, ["Went well", "To improve", "Actions"], ["#bbf7d0", "#fecaca", "#fde68a"]),

  Kanban: (x: number, y: number, z: number) =>
    columns(x, y, z, ["To do", "Doing", "Done"], ["#fde68a", "#fed7aa", "#bbf7d0"]),

  Flowchart: (x: number, y: number, z: number) => {
    const start = make({ type: "ellipse", x: x - 70, y: y - 220, w: 140, h: 70, z, fill: "#bbf7d0", text: "Start" });
    const step = make({ type: "rect", x: x - 80, y: y - 80, w: 160, h: 80, z, text: "Do something" });
    const choice = make({ type: "diamond", x: x - 90, y: y + 70, w: 180, h: 120, z, fill: "#fde68a", text: "All good?" });
    const arrow = (from: string, to: string) =>
      make({ type: "arrow", z, startId: from, endId: to, points: [[0, 0], [0, 1]], x, y });
    return [start, step, choice, arrow(start.id, step.id), arrow(step.id, choice.id)];
  },

  "Full stack app": (x: number, y: number, z: number) => {
    const icon = (name: string, label: string, dx: number, dy: number) =>
      make({ type: "icon", icon: name, text: label, x: x + dx - 60, y: y + dy - 55, w: 120, h: 110, z, fill: "#ffffff", fontSize: 14 });
    const user = icon("users", "Users", -480, 0);
    const web = icon("nextjs", "Web app", -270, 0);
    const api = icon("nodejs", "API server", -40, 0);
    const db = icon("postgresql", "PostgreSQL", 220, -150);
    const cache = icon("redis", "Redis cache", 220, 0);
    const files = icon("storage", "File storage", 220, 150);
    const arrow = (from: string, to: string) =>
      make({ type: "arrow", z, startId: from, endId: to, points: [[0, 0], [1, 0]], x, y });
    return [
      user, web, api, db, cache, files,
      arrow(user.id, web.id), arrow(web.id, api.id), arrow(api.id, db.id), arrow(api.id, cache.id), arrow(api.id, files.id),
    ];
  },

  Architecture: (x: number, y: number, z: number) => {
    const web = make({ type: "rect", x: x - 320, y: y - 45, w: 150, h: 90, z, fill: "#bbf7d0", text: "Web app" });
    const api = make({ type: "rect", x: x - 75, y: y - 45, w: 150, h: 90, z, fill: "#fde68a", text: "API" });
    const db = make({ type: "ellipse", x: x + 170, y: y - 45, w: 150, h: 90, z, fill: "#fed7aa", text: "Database" });
    const arrow = (from: string, to: string) =>
      make({ type: "arrow", z, startId: from, endId: to, points: [[0, 0], [1, 0]], x, y });
    return [web, api, db, arrow(web.id, api.id), arrow(api.id, db.id)];
  },
};
