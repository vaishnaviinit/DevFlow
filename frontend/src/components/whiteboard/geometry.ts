import type { BoardElement, ElementData, Elements } from "./types";

// All the maths: sizes, moving, resizing and arrows.

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const hasPoints = (type: ElementData["type"]) =>
  type === "pen" || type === "highlighter" || type === "line" || type === "arrow";

// a box with positive width and height, even if drawn right to left
export const normalize = (b: Box): Box => ({
  x: Math.min(b.x, b.x + b.w),
  y: Math.min(b.y, b.y + b.h),
  w: Math.abs(b.w),
  h: Math.abs(b.h),
});

export const boundsOfPoints = (points: [number, number][]): Box => {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
};

type Point = [number, number];

// turn a point around another one, angle in degrees
export const rotatePoint = ([x, y]: Point, [cx, cy]: Point, angle: number): Point => {
  const rad = (angle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return [cx + (x - cx) * cos - (y - cy) * sin, cy + (x - cx) * sin + (y - cy) * cos];
};

export const centre = (d: ElementData): Point => [d.x + d.w / 2, d.y + d.h / 2];

// is the point on this shape, also when the shape is turned
export const contains = (data: ElementData, point: Point) => {
  const [x, y] = data.angle ? rotatePoint(point, centre(data), -data.angle) : point;
  const b = normalize(data);
  return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
};

// keeps an angle between -180 and 180
export const tidyAngle = (angle: number) => {
  const turned = ((((angle + 180) % 360) + 360) % 360) - 180;
  return Math.round(turned * 10) / 10 || undefined;
};

// Turns one thing around the point "around", for example the middle of a selection.
export const rotateData = (data: ElementData, around: Point, angle: number): ElementData => {
  if (hasPoints(data.type)) {
    const turned = (data.points ?? []).map(([px, py]) => rotatePoint([data.x + px, data.y + py], around, angle));
    const [x, y] = rotatePoint([data.x, data.y], around, angle);
    const points = turned.map(([px, py]): Point => [px - x, py - y]);
    const box = boundsOfPoints(points);
    // turned away from the shapes it held on to
    return { ...data, x, y, points, w: box.w, h: box.h, startId: undefined, endId: undefined };
  }
  const from = centre(data);
  const to = rotatePoint(from, around, angle);
  return { ...data, x: data.x + to[0] - from[0], y: data.y + to[1] - from[1], angle: tidyAngle((data.angle ?? 0) + angle) };
};

// Where the line from the middle of a shape to "toward" leaves the shape.
const edgePoint = (shape: ElementData, target: [number, number]): [number, number] => {
  // work it out as if the shape was upright, then turn the answer
  const angle = shape.angle ?? 0;
  const toward = angle ? rotatePoint(target, centre(shape), -angle) : target;
  const box = normalize(shape);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const dx = toward[0] - cx;
  const dy = toward[1] - cy;
  if (!dx && !dy) return [cx, cy];
  const hw = box.w / 2 + 6; // small gap so the arrow head does not touch
  const hh = box.h / 2 + 6;

  let scale: number;
  if (shape.type === "ellipse") scale = 1 / Math.hypot(dx / hw, dy / hh);
  else if (shape.type === "diamond") scale = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
  else scale = Math.min(hw / Math.abs(dx || 1e-9), hh / Math.abs(dy || 1e-9));

  const point: [number, number] = [cx + dx * scale, cy + dy * scale];
  return angle ? rotatePoint(point, centre(shape), angle) : point;
};

// The points of a line in board coordinates. An arrow that holds on to shapes
// is worked out from where those shapes are now, so it follows them.
export const linePoints = (data: ElementData, elements: Elements): [number, number][] => {
  const points = (data.points ?? []).map(([px, py]): [number, number] => [data.x + px, data.y + py]);
  if (points.length < 2 || (data.type !== "arrow" && data.type !== "line")) return points;

  const start = data.startId ? elements[data.startId] : undefined;
  const end = data.endId ? elements[data.endId] : undefined;
  const from = start && !start.deleted ? start.data : undefined;
  const to = end && !end.deleted ? end.data : undefined;

  const last = points.length - 1;
  const aim0 = from ? centre(from) : points[0];
  const aim1 = to ? centre(to) : points[last];
  const result = [...points];
  if (from) result[0] = edgePoint(from, aim1);
  if (to) result[last] = edgePoint(to, aim0);
  return result;
};

export const boundsOf = ({ data }: BoardElement, elements: Elements): Box => {
  if (hasPoints(data.type)) return boundsOfPoints(linePoints(data, elements));
  const box = normalize(data);
  if (!data.angle) return box;
  // the upright box around the turned shape
  const corners: Point[] = [[box.x, box.y], [box.x + box.w, box.y], [box.x, box.y + box.h], [box.x + box.w, box.y + box.h]];
  return boundsOfPoints(corners.map((c) => rotatePoint(c, centre(data), data.angle!)));
};

// the box around several things
export const union = (boxes: Box[]): Box | null => {
  if (boxes.length === 0) return null;
  return boundsOfPoints(boxes.flatMap((b): [number, number][] => [[b.x, b.y], [b.x + b.w, b.y + b.h]]));
};

export const overlaps = (a: Box, b: Box) =>
  a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y;

// is box a completely inside box b
export const inside = (a: Box, b: Box) =>
  a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;

// Stretch something when the box around the selection changes from "from" to "to".
export const scaleData = (data: ElementData, from: Box, to: Box): ElementData => {
  const sx = from.w ? to.w / from.w : 1;
  const sy = from.h ? to.h / from.h : 1;
  // a turned shape sticks out of its own box, so we move its middle instead
  const x = data.angle
    ? to.x + (data.x + data.w / 2 - from.x) * sx - (data.w * sx) / 2
    : to.x + (data.x - from.x) * sx;
  const y = data.angle
    ? to.y + (data.y + data.h / 2 - from.y) * sy - (data.h * sy) / 2
    : to.y + (data.y - from.y) * sy;
  return {
    ...data,
    x,
    y,
    w: data.w * sx,
    h: data.h * sy,
    points: data.points?.map(([px, py]) => [px * sx, py * sy]),
    fontSize: data.type === "text" ? Math.min(96, Math.max(8, data.fontSize * sy)) : data.fontSize,
  };
};

// drop points that are very close together, so long drawings stay small
export const simplify = (points: [number, number][], distance = 1.5) => {
  const kept = points.filter(
    (p, i) =>
      i === 0 ||
      i === points.length - 1 ||
      Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) >= distance
  );
  const step = Math.ceil(kept.length / 1400);
  return kept.filter((_, i) => i % step === 0 || i === kept.length - 1);
};

export const snap = (value: number, on: boolean) => (on ? Math.round(value / 20) * 20 : value);

// break text into lines that fit a width
export const wrapText = (text: string, width: number, fontSize: number) => {
  const perLine = Math.max(1, Math.floor(width / (fontSize * 0.55)));
  return text.split("\n").flatMap((paragraph) => {
    const lines: string[] = [];
    let line = "";
    for (let word of paragraph.split(" ")) {
      while (word.length > perLine) {
        if (line) lines.push(line);
        lines.push(word.slice(0, perLine));
        word = word.slice(perLine);
        line = "";
      }
      if (line && line.length + 1 + word.length > perLine) {
        lines.push(line);
        line = word;
      } else {
        line = line ? `${line} ${word}` : word;
      }
    }
    lines.push(line);
    return lines;
  });
};
