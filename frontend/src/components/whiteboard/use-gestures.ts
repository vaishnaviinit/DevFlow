import { useEffect, useRef, useState } from "react";
import {
  boundsOf,
  boundsOfPoints,
  contains,
  hasPoints,
  inside,
  normalize,
  overlaps,
  rotateData,
  rotatePoint,
  scaleData,
  tidyAngle,
  simplify,
  snap,
  union,
  type Box,
} from "./geometry";
import { newId } from "./use-board";
import { withGroups } from "./groups";
import type { BoardElement, ElementData, Elements, Style, Tool, View } from "./types";

// What happens when you press, drag and let go with the mouse or a finger.

type Change = { id: string; data: ElementData | null };

type Drag =
  | { mode: "pan"; sx: number; sy: number; view: View }
  | { mode: "erase"; ids: Set<string> }
  | { mode: "draw"; id: string; start: [number, number]; data: ElementData }
  | { mode: "move"; start: [number, number]; items: BoardElement[]; moved: boolean }
  | { mode: "resize"; handle: string; box: Box; items: BoardElement[]; angle: number }
  | { mode: "rotate"; around: [number, number]; from: number; items: BoardElement[] }
  | { mode: "end"; index: 0 | 1; item: BoardElement }
  | { mode: "marquee"; start: [number, number]; keep: string[] };

// arrows can stick to these
const bindable = ["rect", "ellipse", "diamond", "sticky", "text", "image", "icon"];

export function useGestures({
  svg,
  elements,
  tool,
  setTool,
  style,
  view,
  setView,
  selection,
  setSelection,
  gridSnap,
  commit,
  sendPreview,
  sendCursor,
  startTyping,
}: {
  svg: React.RefObject<SVGSVGElement | null>;
  elements: Elements;
  tool: Tool;
  setTool: (tool: Tool) => void;
  style: Style;
  view: View;
  setView: React.Dispatch<React.SetStateAction<View>>;
  selection: string[];
  setSelection: (ids: string[]) => void;
  gridSnap: boolean;
  commit: (changes: Change[]) => void;
  sendPreview: (elements: BoardElement[]) => void;
  sendCursor: (x: number, y: number) => void;
  startTyping: (id: string) => void;
}) {
  const drag = useRef<Drag | null>(null);
  const [draft, setDraft] = useState<BoardElement[]>([]); // shown while dragging
  const draftRef = useRef<BoardElement[]>([]);
  const [marquee, setMarquee] = useState<Box | null>(null);
  const [erasing, setErasing] = useState<string[]>([]);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const spaceDown = useRef(false);
  const lastSent = useRef({ cursor: 0, preview: 0 });

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code === "Space") spaceDown.current = e.type === "keydown";
    };
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
    };
  }, []);

  // screen position -> board position
  const toBoard = (clientX: number, clientY: number): [number, number] => {
    const rect = svg.current!.getBoundingClientRect();
    return [(clientX - rect.left - view.x) / view.zoom, (clientY - rect.top - view.y) / view.zoom];
  };

  const alive = () =>
    Object.values(elements)
      .filter((e) => !e.deleted)
      .sort((a, b) => a.data.z - b.data.z);

  const topZ = () => Math.max(0, ...alive().map((e) => e.data.z)) + 1;

  // the top shape under a point, to connect an arrow to
  const shapeAt = ([x, y]: [number, number], notId?: string) =>
    [...alive()].reverse().find((e) => e.id !== notId && bindable.includes(e.data.type) && contains(e.data, [x, y]))?.id;

  const show = (list: BoardElement[]) => {
    draftRef.current = list;
    setDraft(list);
    if (Date.now() - lastSent.current.preview > 50) {
      lastSent.current.preview = Date.now();
      // very long drawings are sent only when finished
      if (JSON.stringify(list).length < 100_000) sendPreview(list.slice(0, 100));
    }
  };

  const eraseAt = (clientX: number, clientY: number, ids: Set<string>) => {
    const id = document.elementFromPoint(clientX, clientY)?.closest("[data-id]")?.getAttribute("data-id");
    if (id && elements[id] && !elements[id].data.locked) {
      withGroups([id], elements).forEach((member) => ids.add(member));
      setErasing([...ids]);
    }
  };

  const onPointerDown = (event: React.PointerEvent) => {
    // without this, the browser moves focus away from a text box we just opened
    event.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur(); // finish any typing
    svg.current!.setPointerCapture(event.pointerId);
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    // a second finger means zoom, so drop whatever the first one started
    if (fingers.current.size > 1) {
      drag.current = null;
      show([]);
      setMarquee(null);
      return;
    }

    const point = toBoard(event.clientX, event.clientY);
    const [x, y] = point;

    if (event.button === 1 || tool === "hand" || spaceDown.current) {
      drag.current = { mode: "pan", sx: event.clientX, sy: event.clientY, view };
      return;
    }
    if (event.button !== 0) return;

    if (tool === "eraser") {
      const ids = new Set<string>();
      drag.current = { mode: "erase", ids };
      eraseAt(event.clientX, event.clientY, ids);
      return;
    }

    if (tool === "select") {
      const target = event.target as Element;
      const handle = target.closest("[data-handle]")?.getAttribute("data-handle");
      const picked = selection.map((id) => elements[id]).filter((e) => e && !e.deleted);

      if (handle === "p0" || handle === "p1") {
        drag.current = { mode: "end", index: handle === "p0" ? 0 : 1, item: picked[0] };
        return;
      }
      if (handle === "rotate") {
        const box = union(picked.map((e) => boundsOf(e, elements)))!;
        const around: [number, number] = [box.x + box.w / 2, box.y + box.h / 2];
        const from = (Math.atan2(y - around[1], x - around[0]) * 180) / Math.PI;
        // frames stay upright
        drag.current = { mode: "rotate", around, from, items: picked.filter((e) => e.data.type !== "frame") };
        return;
      }
      if (handle) {
        // one turned shape is resized along its own sides
        const angle = picked.length === 1 && !hasPoints(picked[0].data.type) ? (picked[0].data.angle ?? 0) : 0;
        const box = angle ? normalize(picked[0].data) : union(picked.map((e) => boundsOf(e, elements)))!;
        drag.current = { mode: "resize", handle, box, items: picked, angle };
        return;
      }

      const id = target.closest("[data-id]")?.getAttribute("data-id");
      if (!id) {
        const keep = event.shiftKey ? selection : [];
        setSelection(keep);
        drag.current = { mode: "marquee", start: point, keep };
        return;
      }

      // clicking one item of a group picks the whole group
      const group = withGroups([id], elements);
      let next = selection.includes(id) ? selection : event.shiftKey ? [...selection, ...group] : group;
      if (event.shiftKey && selection.includes(id)) next = selection.filter((s) => !group.includes(s));
      setSelection(next);

      // moving a frame also moves what is inside it
      const moving = new Set(next);
      for (const frameId of next) {
        const frame = elements[frameId];
        if (frame?.data.type !== "frame") continue;
        for (const e of alive()) {
          if (inside(boundsOf(e, elements), normalize(frame.data))) moving.add(e.id);
        }
      }
      // a frame may hold only part of a group, take the rest along
      const all = next.length > 1 || moving.size > 1 ? withGroups([...moving], elements) : [...moving];
      const items = all.map((i) => elements[i]).filter((e) => e && !e.data.locked);
      drag.current = { mode: "move", start: point, items, moved: false };
      return;
    }

    // everything below creates something new
    const data: ElementData = {
      ...style,
      type: tool,
      x: tool === "pen" || tool === "highlighter" ? x : snap(x, gridSnap),
      y: tool === "pen" || tool === "highlighter" ? y : snap(y, gridSnap),
      w: 0,
      h: 0,
      z: tool === "frame" ? -Date.now() / 1e9 : topZ(), // frames stay behind
      text: tool === "frame" ? "Frame" : "",
    };

    if (tool === "text" || tool === "sticky") {
      const id = newId();
      const size = tool === "sticky" ? { w: 180, h: 180 } : { w: 260, h: style.fontSize * 2 };
      const fill = tool === "sticky" ? (style.fill === "transparent" ? "#fde68a" : style.fill) : "transparent";
      commit([{ id, data: { ...data, ...size, fill } }]);
      setSelection([id]);
      setTool("select");
      startTyping(id);
      drag.current = null;
      return;
    }

    if (hasPoints(tool)) {
      data.points = tool === "pen" || tool === "highlighter" ? [[0, 0]] : [[0, 0], [0, 0]];
      if (tool === "arrow") data.startId = shapeAt(point);
    }
    drag.current = { mode: "draw", id: newId(), start: [data.x, data.y], data };
  };

  const onPointerMove = (event: React.PointerEvent) => {
    const point = toBoard(event.clientX, event.clientY);
    const [x, y] = point;
    if (Date.now() - lastSent.current.cursor > 40) {
      lastSent.current.cursor = Date.now();
      sendCursor(x, y);
    }

    // two fingers: pinch to zoom and move
    if (fingers.current.has(event.pointerId) && fingers.current.size === 2) {
      const before = [...fingers.current.values()];
      fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const after = [...fingers.current.values()];
      const spread = (p: typeof after) => Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1;
      const middle = (p: typeof after) => ({ x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 });
      const rect = svg.current!.getBoundingClientRect();
      const a = middle(before);
      const b = middle(after);
      setView((v) => {
        const zoom = Math.min(4, Math.max(0.1, v.zoom * (spread(after) / spread(before))));
        const k = zoom / v.zoom;
        return { zoom, x: b.x - rect.left - (a.x - rect.left - v.x) * k, y: b.y - rect.top - (a.y - rect.top - v.y) * k };
      });
      return;
    }

    const d = drag.current;
    if (!d) return;

    if (d.mode === "pan") {
      setView({ ...d.view, x: d.view.x + event.clientX - d.sx, y: d.view.y + event.clientY - d.sy });
    } else if (d.mode === "erase") {
      eraseAt(event.clientX, event.clientY, d.ids);
    } else if (d.mode === "marquee") {
      const box = normalize({ x: d.start[0], y: d.start[1], w: x - d.start[0], h: y - d.start[1] });
      setMarquee(box);
      const hit = alive().filter((e) => {
        const b = boundsOf(e, elements);
        // a frame is picked only when the whole frame is inside
        return e.data.type === "frame" ? inside(b, box) : overlaps(b, box);
      });
      setSelection(withGroups([...new Set([...d.keep, ...hit.map((e) => e.id)])], elements));
    } else if (d.mode === "move") {
      let dx = x - d.start[0];
      let dy = y - d.start[1];
      if (!d.moved && Math.hypot(dx, dy) * view.zoom < 3) return;
      d.moved = true;
      if (gridSnap) {
        dx = snap(dx, true);
        dy = snap(dy, true);
      }
      const moving = new Set(d.items.map((e) => e.id));
      show(
        d.items.map((e) => {
          const data = { ...e.data, x: e.data.x + dx, y: e.data.y + dy };
          // dragging an arrow away lets go of shapes that stay behind
          if (data.startId && !moving.has(data.startId)) data.startId = undefined;
          if (data.endId && !moving.has(data.endId)) data.endId = undefined;
          return { ...e, data };
        })
      );
    } else if (d.mode === "resize") {
      const to = { ...d.box };
      const middle: [number, number] = [d.box.x + d.box.w / 2, d.box.y + d.box.h / 2];
      const local = d.angle ? rotatePoint(point, middle, -d.angle) : point;
      const px = snap(local[0], gridSnap && !d.angle);
      const py = snap(local[1], gridSnap && !d.angle);
      if (d.handle.includes("e")) to.w = Math.max(4, px - d.box.x);
      if (d.handle.includes("s")) to.h = Math.max(4, py - d.box.y);
      if (d.handle.includes("w")) {
        to.x = Math.min(px, d.box.x + d.box.w - 4);
        to.w = d.box.x + d.box.w - to.x;
      }
      if (d.handle.includes("n")) {
        to.y = Math.min(py, d.box.y + d.box.h - 4);
        to.h = d.box.y + d.box.h - to.y;
      }
      // Shift keeps the shape's proportions
      if (event.shiftKey && d.box.w && d.box.h) {
        const k = Math.max(to.w / d.box.w, to.h / d.box.h);
        to.w = d.box.w * k;
        to.h = d.box.h * k;
      }
      if (d.angle) {
        // the middle moved, so shift the shape to keep the other side still
        const next: [number, number] = [to.x + to.w / 2, to.y + to.h / 2];
        const world = rotatePoint(next, middle, d.angle);
        show(
          d.items.map((e) => ({
            ...e,
            data: { ...e.data, x: world[0] - to.w / 2, y: world[1] - to.h / 2, w: to.w, h: to.h },
          }))
        );
        return;
      }
      show(d.items.map((e) => ({ ...e, data: scaleData(e.data, d.box, to) })));
    } else if (d.mode === "rotate") {
      let angle = (Math.atan2(y - d.around[1], x - d.around[0]) * 180) / Math.PI - d.from;
      // Shift turns in steps of 15 degrees
      if (event.shiftKey) {
        const start = d.items.length === 1 ? (d.items[0].data.angle ?? 0) : 0;
        angle = Math.round((start + angle) / 15) * 15 - start;
      }
      show(
        d.items.map((e) => ({
          ...e,
          // one shape turns around its own middle
          data: d.items.length === 1 && !hasPoints(e.data.type)
            ? { ...e.data, angle: tidyAngle((e.data.angle ?? 0) + angle) }
            : rotateData(e.data, d.around, angle),
        }))
      );
    } else if (d.mode === "end") {
      const e = d.item;
      const points = (e.data.points ?? []).map(([px, py]): [number, number] => [px, py]);
      const i = d.index === 0 ? 0 : points.length - 1;
      points[i] = [snap(x, gridSnap) - e.data.x, snap(y, gridSnap) - e.data.y];
      const bound = e.data.type === "arrow" ? shapeAt(point, e.id) : undefined;
      const data = { ...e.data, points, ...(d.index === 0 ? { startId: bound } : { endId: bound }) };
      const box = boundsOfPoints(points);
      show([{ ...e, data: { ...data, w: box.w, h: box.h } }]);
    } else {
      const data = { ...d.data };
      let dx = x - d.start[0];
      let dy = y - d.start[1];
      if (data.type === "pen" || data.type === "highlighter") {
        d.data.points!.push([dx, dy]);
        data.points = [...d.data.points!];
      } else {
        dx = snap(x, gridSnap) - d.start[0];
        dy = snap(y, gridSnap) - d.start[1];
        if (data.type === "line" || data.type === "arrow") {
          // Shift makes the line straight (every 45 degrees)
          if (event.shiftKey) {
            const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
            const length = Math.hypot(dx, dy);
            dx = Math.cos(angle) * length;
            dy = Math.sin(angle) * length;
          }
          data.points = [[0, 0], [dx, dy]];
          if (data.type === "arrow") {
            const end = shapeAt(point);
            data.endId = end !== data.startId ? end : undefined;
          }
        } else {
          // Shift makes a square or circle
          if (event.shiftKey) {
            const side = Math.max(Math.abs(dx), Math.abs(dy));
            dx = Math.sign(dx || 1) * side;
            dy = Math.sign(dy || 1) * side;
          }
          data.w = dx;
          data.h = dy;
        }
      }
      show([{ id: d.id, version: 1, deleted: false, data }]);
    }
  };

  const onPointerUp = (event: React.PointerEvent) => {
    fingers.current.delete(event.pointerId);
    const d = drag.current;
    drag.current = null;
    const result = draftRef.current;
    draftRef.current = [];
    setDraft([]);
    setMarquee(null);
    if (!d) return;

    if (d.mode === "erase") {
      commit([...d.ids].map((id) => ({ id, data: null })));
      setErasing([]);
      setSelection(selection.filter((id) => !d.ids.has(id)));
      return;
    }

    if (d.mode === "draw") {
      let data = result[0]?.data ?? d.data;
      if (hasPoints(data.type)) {
        if (data.type === "pen" || data.type === "highlighter") data = { ...data, points: simplify(data.points!) };
        const box = boundsOfPoints(data.points!);
        // a click without dragging makes no line, but the pen leaves a dot
        if ((data.type === "line" || data.type === "arrow") && box.w + box.h < 4) return;
        data = { ...data, w: box.w, h: box.h };
      } else {
        const box = normalize(data);
        // just a click: use a comfortable default size
        data = box.w < 4 && box.h < 4 ? { ...data, w: data.type === "frame" ? 480 : 140, h: data.type === "frame" ? 320 : 90 } : { ...data, ...box };
      }
      commit([{ id: d.id, data }]);
      if (data.type !== "pen" && data.type !== "highlighter") {
        setSelection([d.id]);
        setTool("select");
      }
      return;
    }

    if (result.length) commit(result.map((e) => ({ id: e.id, data: e.data })));
  };

  return { draft, marquee, erasing, toBoard, handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp } };
}
