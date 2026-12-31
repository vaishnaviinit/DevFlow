"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import type { Attachment } from "@/lib/types";
import { Avatar, Button, ErrorNote } from "../ui";
import { ElementView } from "./element-view";
import { CommentsPanel } from "./comments-panel";
import { newGroups } from "./groups";
import { useComments, type CommentSpot } from "./use-comments";
import { exportPng, exportSvg } from "./export";
import { boundsOf, centre, hasPoints, linePoints, normalize, rotateData, union, type Box } from "./geometry";
import { TimerChip, TimerMenu, VoteBadge, VoteMenu, VotingCard } from "./facilitation";
import { Minimap } from "./minimap";
import { useFacilitation } from "./use-facilitation";
import { StylePanel } from "./style-panel";
import { ICON_DRAG, IconLibrary } from "./icon-library";
import { iconById } from "./icons";
import { templates } from "./templates";
import { Icon, Toolbar, toolButton, tools } from "./toolbar";
import { newId, useBoard, useImages } from "./use-board";
import { useGestures } from "./use-gestures";
import type { BoardElement, ElementData, Elements, Style, Tool, View } from "./types";

// The whiteboard screen: the drawing area and everything around it.

const startStyle: Style = { stroke: "#1d2721", fill: "transparent", strokeWidth: 2, dashed: false, opacity: 1, fontSize: 16 };

const peerColors = ["#c4532f", "#2b7a78", "#b7791f", "#1f6b47", "#8b5e3c", "#9d174d"];
const colorOf = (id: string) => peerColors[[...id].reduce((sum, c) => sum + c.charCodeAt(0), 0) % peerColors.length];

const panel = "rounded-2xl border border-line bg-card shadow-lg";
const small = "cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-semibold hover:bg-line/60";

const votable = ["sticky", "rect", "ellipse", "diamond", "text", "icon", "image"];

export function Editor({ workspaceId, boardId }: { workspaceId: string; boardId: string }) {
  const board = useBoard(boardId);
  const images = useImages(board.elements);
  const canEdit = board.board?.canEdit ?? false;
  const [chosenTool, setTool] = useState<Tool>("select");
  const [style, setStyle] = useState(startStyle);
  const [view, setView] = useState<View>({ x: 0, y: 0, zoom: 1 });
  const [selection, setSelection] = useState<string[]>([]);
  const [typing, setTyping] = useState<string | null>(null);
  const [showGrid, setShowGrid] = useState(true);
  const [showIcons, setShowIcons] = useState(false);
  const added = useRef(0); // so clicked icons do not land on each other
  const [gridSnap, setGridSnap] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const content = useRef<SVGGElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const clipboard = useRef<ElementData[]>([]);

  const [showMap, setShowMap] = useState(false);
  const [screen, setScreen] = useState({ w: 0, h: 0 }); // size of the drawing area
  const facilitation = useFacilitation(workspaceId, boardId);
  const { voting, endsAt } = facilitation;

  const session = useSession();
  const comments = useComments(workspaceId, boardId);
  // a notification link ends with #comment-<id>
  const [linked] = useState(() => window.location.hash.match(/^#comment-(\w+)$/)?.[1] ?? null);
  const [showComments, setShowComments] = useState(Boolean(linked));
  const [openThread, setOpenThread] = useState<string | null>(linked);
  const [spot, setSpot] = useState<CommentSpot | null>(null);
  const press = useRef<{ x: number; y: number; target: Element } | null>(null);
  // people who may only look get the hand: they can move around, nothing else.
  // While comments are open everyone gets it, so dragging moves the board.
  const tool: Tool = canEdit && !showComments ? chosenTool : "hand";

  const gestures = useGestures({
    svg,
    elements: board.elements,
    tool,
    setTool,
    style,
    view,
    setView,
    selection,
    setSelection,
    gridSnap,
    commit: board.commit,
    sendPreview: (elements) => board.send("board:preview", { elements }),
    sendCursor: (x, y) => board.send("board:cursor", { x, y }),
    startTyping: setTyping,
  });

  // what is on screen: saved items, plus what you are dragging right now
  const shown: Elements = { ...board.elements };
  for (const element of gestures.draft) shown[element.id] = element;
  const list = Object.values(shown)
    .filter((e) => !e.deleted)
    .sort((a, b) => a.data.z - b.data.z || a.id.localeCompare(b.id));
  const selected = canEdit ? selection.map((id) => shown[id]).filter((e) => e && !e.deleted) : [];
  const selectionBox = union(selected.map((e) => boundsOf(e, shown)));
  const locked = selected.some((e) => e.data.locked);

  // tell the others what you have selected
  const { send } = board;
  const peerCount = board.peers.length;
  useEffect(() => {
    send("board:selection", { ids: selection.slice(0, 200) });
  }, [selection, peerCount, send]);

  /* ---- actions on the selection ---- */

  const change = (update: (data: ElementData, element: BoardElement) => ElementData | null) =>
    board.commit(selected.map((e) => ({ id: e.id, data: update(e.data, e) })));

  const remove = () => {
    board.commit(selected.filter((e) => !e.data.locked).map((e) => ({ id: e.id, data: null })));
    setSelection(selected.filter((e) => e.data.locked).map((e) => e.id));
  };

  // add copies, moved a little so you can see them
  const insert = (items: ElementData[], offset: number) => {
    const top = Math.max(0, ...list.map((e) => e.data.z));
    const copies = newGroups(items).map((data, i) => ({
      id: newId(),
      data: { ...data, x: data.x + offset, y: data.y + offset, z: top + i + 1, locked: false, startId: undefined, endId: undefined },
    }));
    board.commit(copies);
    setSelection(copies.map((c) => c.id));
  };

  const copy = () => {
    // arrows keep the shape they have now
    clipboard.current = selected.map((e) =>
      hasPoints(e.data.type)
        ? { ...e.data, x: 0, y: 0, points: linePoints(e.data, shown) }
        : e.data
    );
  };

  const groupIds = new Set(selected.map((e) => e.data.groupId));
  const oneGroup = groupIds.size === 1 && !groupIds.has(undefined);
  const canGroup = selected.length > 1 && !oneGroup;
  const canUngroup = selected.some((e) => e.data.groupId);

  const group = () => {
    if (!canGroup) return;
    const groupId = newId();
    change((data) => ({ ...data, groupId }));
  };
  const ungroup = () => {
    if (canUngroup) change((data) => ({ ...data, groupId: undefined }));
  };

  const reorder = (front: boolean) => {
    const zs = list.map((e) => e.data.z);
    const edge = front ? Math.max(...zs) + 1 : Math.min(...zs) - selected.length;
    board.commit(
      [...selected].sort((a, b) => a.data.z - b.data.z).map((e, i) => ({ id: e.id, data: { ...e.data, z: edge + i } }))
    );
  };

  const align = (side: "left" | "centre" | "right" | "top" | "middle" | "bottom") => {
    const all = selectionBox!;
    change((data, element) => {
      const b = boundsOf(element, shown);
      let dx = 0;
      let dy = 0;
      if (side === "left") dx = all.x - b.x;
      if (side === "centre") dx = all.x + all.w / 2 - (b.x + b.w / 2);
      if (side === "right") dx = all.x + all.w - (b.x + b.w);
      if (side === "top") dy = all.y - b.y;
      if (side === "middle") dy = all.y + all.h / 2 - (b.y + b.h / 2);
      if (side === "bottom") dy = all.y + all.h - (b.y + b.h);
      return { ...data, x: data.x + dx, y: data.y + dy };
    });
  };

  const restyle = (changes: Partial<Style>) => {
    setStyle({ ...style, ...changes });
    if (selected.length) change((data) => ({ ...data, ...changes }));
  };

  /* ---- zoom ---- */

  const size = () => svg.current!.getBoundingClientRect();

  // zoom but keep the point (cx, cy) of the screen in place
  const zoomAt = (factor: number, cx: number, cy: number) =>
    setView((v) => {
      const zoom = Math.min(4, Math.max(0.1, v.zoom * factor));
      const k = zoom / v.zoom;
      return { zoom, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
    });
  const zoomCentre = (factor: number) => zoomAt(factor, size().width / 2, size().height / 2);

  const everything = () => union(list.map((e) => boundsOf(e, shown)));

  const fit = (box: Box | null = everything()) => {
    if (!box) return setView({ x: 0, y: 0, zoom: 1 });
    const { width, height } = size();
    const zoom = Math.min(1.5, Math.max(0.1, Math.min((width - 120) / (box.w || 1), (height - 200) / (box.h || 1))));
    setView({ zoom, x: width / 2 - (box.x + box.w / 2) * zoom, y: height / 2 - (box.y + box.h / 2) * zoom });
  };

  // the map needs to know how much of the board fits on the screen
  useEffect(() => {
    const element = svg.current!;
    const observer = new ResizeObserver(([entry]) =>
      setScreen({ w: entry.contentRect.width, h: entry.contentRect.height })
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // wheel: scroll to move, Ctrl + wheel (or pinch on a touchpad) to zoom
  useEffect(() => {
    const element = svg.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault(); // or the whole page would zoom
      const rect = element.getBoundingClientRect();
      // a mouse wheel sends big steps, a touchpad small ones, so limit them
      const step = Math.max(-25, Math.min(25, e.deltaY));
      if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-step * 0.01), e.clientX - rect.left, e.clientY - rect.top);
      else setView((v) => ({ ...v, x: v.x - (e.shiftKey ? e.deltaY : e.deltaX), y: v.y - (e.shiftKey ? 0 : e.deltaY) }));
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, []);

  /* ---- comments ---- */

  // the first comment of a thread may be named by the id of one of its replies
  const openId = comments.comments.find((c) => c.id === openThread)?.parentId ?? openThread;
  const threads = comments.comments.filter((c) => !c.parentId);

  // a pin follows its item, and stays where it was if the item is deleted
  const pinAt = (pin: { x: number; y: number; dx: number; dy: number; elementId?: string | null }) => {
    const element = pin.elementId ? shown[pin.elementId] : undefined;
    if (!element || element.deleted) return { x: pin.x, y: pin.y };
    const box = boundsOf(element, shown);
    return { x: box.x + pin.dx, y: box.y + pin.dy };
  };

  const closeComments = () => {
    setShowComments(false);
    setOpenThread(null);
    setSpot(null);
  };

  const showThread = (id: string | null) => {
    setSpot(null);
    setOpenThread(id);
    const thread = threads.find((t) => t.id === id);
    if (!thread) return;
    setShowComments(true);
    const { x, y } = pinAt(thread);
    // only move the board if the pin is off the screen
    const { width, height } = size();
    const [sx, sy] = [view.x + x * view.zoom, view.y + y * view.zoom];
    if (sx < 40 || sy < 90 || sx > width - 360 || sy > height - 90) {
      setView((v) => ({ ...v, x: width / 3 - x * v.zoom, y: height / 2 - y * v.zoom }));
    }
  };

  // while comments are open, a click (not a drag) starts a new one
  const placeComment = (e: React.PointerEvent) => {
    const start = press.current;
    press.current = null;
    if (!start || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5) return;
    const rect = size();
    const x = (e.clientX - rect.left - view.x) / view.zoom;
    const y = (e.clientY - rect.top - view.y) / view.zoom;
    const id = start.target.closest("[data-id]")?.getAttribute("data-id");
    const element = id ? shown[id] : undefined;
    const box = element && boundsOf(element, shown);
    setOpenThread(null);
    setSpot({ x, y, elementId: element?.id, dx: box ? x - box.x : 0, dy: box ? y - box.y : 0 });
  };

  // show the whole drawing when the board first opens
  const fitted = useRef(false);
  useEffect(() => {
    if (fitted.current || !board.board) return;
    fitted.current = true;
    // wait for the next frame, when the screen size is known
    const thread = comments.comments.find((c) => c.id === openId);
    if (thread) requestAnimationFrame(() => fit({ x: pinAt(thread).x - 200, y: pinAt(thread).y - 150, w: 400, h: 300 }));
    else if (list.length) requestAnimationFrame(() => fit());
  });

  /* ---- pictures ---- */

  const addImage = async (file: File) => {
    if (!canEdit) return;
    board.setError("");
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 480 / Math.max(bitmap.width, bitmap.height));
      const { attachment } = await api<{ attachment: Attachment }>(
        `/workspaces/${workspaceId}/files?name=${encodeURIComponent(file.name || "pasted.png")}`,
        { method: "POST", body: file }
      );
      const { width, height } = size();
      const w = bitmap.width * scale;
      const h = bitmap.height * scale;
      const [x, y] = [(width / 2 - view.x) / view.zoom - w / 2, (height / 2 - view.y) / view.zoom - h / 2];
      const id = newId();
      board.commit([{ id, data: { ...startStyle, type: "image", x, y, w, h, z: Math.max(0, ...list.map((e) => e.data.z)) + 1, text: "", fileId: attachment.id } }]);
      setSelection([id]);
      setTool("select");
    } catch (err) {
      board.setError(err instanceof ApiError ? err.message : "That picture could not be opened");
    }
  };

  const insertTemplate = (name: keyof typeof templates) => {
    const { width, height } = size();
    const items = templates[name]((width / 2 - view.x) / view.zoom, (height / 2 - view.y) / view.zoom, Math.max(0, ...list.map((e) => e.data.z)) + 1);
    board.commit(items);
    setSelection(items.map((i) => i.id));
    setTool("select");
  };

  /* ---- icons ---- */

  // at = where on the screen it was dropped. A click puts it in the middle.
  const addIcon = (iconId: string, at?: { x: number; y: number }) => {
    const icon = iconById.get(iconId);
    if (!icon) return;
    const rect = size();
    const step = at ? 0 : (added.current++ % 8) * 24;
    const screenX = at ? at.x - rect.left : rect.width / 2;
    const screenY = at ? at.y - rect.top : rect.height / 2;
    const w = 120;
    const h = 110;
    const id = newId();
    board.commit([
      {
        id,
        data: {
          ...startStyle,
          type: "icon",
          icon: iconId,
          fill: "#ffffff",
          fontSize: 14,
          text: icon.name,
          x: (screenX - view.x) / view.zoom - w / 2 + step,
          y: (screenY - view.y) / view.zoom - h / 2 + step,
          w,
          h,
          z: Math.max(0, ...list.map((e) => e.data.z)) + 1,
        },
      },
    ]);
    setSelection([id]);
    setTool("select");
  };

  /* ---- keyboard and paste ---- */

  useEffect(() => {
    // do not steal keys while you are typing somewhere
    const typingSomewhere = (e: Event) => (e.target as Element).closest?.("input, textarea, select, dialog");

    const onKey = (e: KeyboardEvent) => {
      if (typingSomewhere(e)) return;
      const key = e.key.toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;
      const run = (action: () => void) => {
        e.preventDefault();
        action();
      };

      if (ctrl && key === "z") return run(e.shiftKey ? board.redo : board.undo);
      if (ctrl && key === "y") return run(board.redo);
      // Ctrl+G groups, Ctrl+Shift+G ungroups
      if (ctrl && key === "g") return run(e.shiftKey ? ungroup : group);
      if (ctrl && key === "a") return run(() => setSelection(list.map((x) => x.id)));
      if (ctrl && key === "d") return run(() => (copy(), insert(clipboard.current, 24)));
      if (ctrl && key === "c") return copy();
      if (ctrl && key === "x") return run(() => (copy(), remove()));
      if (ctrl && (key === "=" || key === "+")) return run(() => zoomCentre(1.2));
      if (ctrl && key === "-") return run(() => zoomCentre(1 / 1.2));
      if (ctrl && key === "0") return run(() => setView((v) => ({ ...v, zoom: 1 })));
      if (ctrl) return;

      if (key === "i") run(() => setShowIcons((open) => !open));
      else if (key === "c") run(() => (showComments ? closeComments() : setShowComments(true)));
      else if (key === "escape") {
        closeComments();
        setShowIcons(false);
        setSelection([]);
        setTool("select");
      } else if (key === "delete" || key === "backspace") run(remove);
      else if (e.shiftKey && e.code === "Digit1") run(() => fit());
      else if (key === "]") reorder(true);
      else if (key === "[") reorder(false);
      else if (key.startsWith("arrow") && selected.length) {
        const step = e.shiftKey ? 10 : 1;
        const dx = key === "arrowleft" ? -step : key === "arrowright" ? step : 0;
        const dy = key === "arrowup" ? -step : key === "arrowdown" ? step : 0;
        run(() => change((d) => (d.locked ? d : { ...d, x: d.x + dx, y: d.y + dy })));
      } else {
        const found = tools.find((t) => t.key === key);
        if (found) setTool(found.tool);
      }
    };

    const onPaste = (e: ClipboardEvent) => {
      if (typingSomewhere(e)) return;
      const picture = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
      if (picture) addImage(picture);
      else if (clipboard.current.length) insert(clipboard.current, 24);
    };

    window.addEventListener("keydown", onKey);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("paste", onPaste);
    };
  });

  /* ---- typing into shapes ---- */

  const typed = typing ? shown[typing] : undefined;

  const finishTyping = (text: string) => {
    const element = typing ? board.elements[typing] : undefined;
    setTyping(null);
    if (!element || element.deleted) return;
    // an empty text box is just removed
    if (element.data.type === "text" && !text.trim()) return board.commit([{ id: element.id, data: null }]);
    if (text !== element.data.text) board.commit([{ id: element.id, data: { ...element.data, text } }]);
  };

  const doubleClick = (e: React.MouseEvent) => {
    if (!canEdit) return;
    // the pointer is captured, so ask what is under the mouse
    const id = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-id]")?.getAttribute("data-id");
    const element = id ? shown[id] : undefined;
    if (element && !element.data.locked && element.data.type !== "image" && !["pen", "highlighter"].includes(element.data.type)) {
      // also the way to pick one item inside a group
      setSelection([element.id]);
      setTyping(element.id);
    }
  };

  const download = async (type: "png" | "svg") => {
    const box = everything();
    if (!box) return board.setError("There is nothing to export yet");
    try {
      if (type === "svg") exportSvg(content.current!, box, board.board?.title ?? "board");
      else await exportPng(content.current!, box, board.board?.title ?? "board");
    } catch (err) {
      board.setError((err as Error).message);
    }
  };

  const px = (value: number) => value / view.zoom; // stays the same size on screen

  // one turned shape gets a turned frame around it
  const turned = selected.length === 1 && !hasPoints(selected[0].data.type) ? selected[0] : null;
  const angle = turned?.data.angle ?? 0;
  const outline = turned && angle ? normalize(turned.data) : selectionBox;
  // frames stay upright
  const rotatable = selected.filter((e) => e.data.type !== "frame");

  const rotate = (degrees: number) => {
    const box = union(rotatable.map((e) => boundsOf(e, shown)))!;
    const around: [number, number] = [box.x + box.w / 2, box.y + box.h / 2];
    board.commit(
      rotatable.map((e) => ({
        id: e.id,
        data: rotateData(e.data, rotatable.length === 1 && !hasPoints(e.data.type) ? centre(e.data) : around, degrees),
      }))
    );
  };
  const handles: [string, number, number, string][] = outline
    ? [
        ["nw", 0, 0, "nwse-resize"],
        ["n", 0.5, 0, "ns-resize"],
        ["ne", 1, 0, "nesw-resize"],
        ["e", 1, 0.5, "ew-resize"],
        ["se", 1, 1, "nwse-resize"],
        ["s", 0.5, 1, "ns-resize"],
        ["sw", 0, 1, "nesw-resize"],
        ["w", 0, 0.5, "ew-resize"],
      ]
    : [];
  const oneLine = selected.length === 1 && ["line", "arrow"].includes(selected[0].data.type) ? selected[0] : null;
  const cursor = tool === "hand" ? "grab" : tool === "select" ? "default" : "crosshair";

  return (
    <div
      className="relative h-dvh select-none overflow-hidden bg-paper"
      // icons can be dragged from the library onto the board
      onDragOver={(e) => e.dataTransfer.types.includes(ICON_DRAG) && e.preventDefault()}
      onDrop={(e) => {
        const icon = e.dataTransfer.getData(ICON_DRAG);
        if (!icon) return;
        e.preventDefault();
        addIcon(icon, { x: e.clientX, y: e.clientY });
      }}
    >
      <svg
        ref={svg}
        aria-label="Whiteboard"
        className="h-full w-full touch-none"
        style={{ cursor: showComments ? "crosshair" : cursor }}
        {...gestures.handlers}
        onPointerDown={(e) => {
          // a second finger means zooming, not commenting
          press.current =
            showComments && e.button === 0 && !press.current
              ? { x: e.clientX, y: e.clientY, target: e.target as Element }
              : null;
          gestures.handlers.onPointerDown(e);
        }}
        onPointerUp={(e) => {
          gestures.handlers.onPointerUp(e);
          if (showComments) placeComment(e);
        }}
        onDoubleClick={showComments ? undefined : doubleClick}
      >
        {showGrid && view.zoom > 0.3 && (
          <>
            <defs>
              <pattern id="dots" width={20 * view.zoom} height={20 * view.zoom} x={view.x} y={view.y} patternUnits="userSpaceOnUse">
                <circle cx={1} cy={1} r={1} fill="#c9c1ae" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#dots)" />
          </>
        )}

        <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
          <g ref={content}>
            {list.map((element) => (
              <g key={element.id} opacity={gestures.erasing.includes(element.id) ? 0.25 : 1}>
                <ElementView
                  element={element}
                  elements={shown}
                  imageUrl={element.data.fileId ? images[element.data.fileId] : undefined}
                  hideText={typing === element.id}
                />
              </g>
            ))}
          </g>

          {/* what your teammates have selected */}
          {board.peers.map((peer) =>
            (peer.selection ?? []).map((id) => {
              const element = shown[id];
              if (!element || element.deleted) return null;
              const b = boundsOf(element, shown);
              return <rect key={peer.socketId + id} x={b.x - px(4)} y={b.y - px(4)} width={b.w + px(8)} height={b.h + px(8)} fill="none" stroke={colorOf(peer.userId)} strokeWidth={px(2)} pointerEvents="none" />;
            })
          )}

          {outline && !typing && (
            <g transform={turned && angle ? `rotate(${angle} ${centre(turned.data).join(" ")})` : undefined}>
              <rect x={outline.x} y={outline.y} width={outline.w} height={outline.h} fill="none" stroke="#1f6b47" strokeWidth={px(1.2)} strokeDasharray={`${px(5)} ${px(3)}`} pointerEvents="none" />
              {!locked && !oneLine &&
                handles.map(([name, fx, fy, pointer]) => (
                  <rect
                    key={name}
                    data-handle={name}
                    x={outline.x + outline.w * fx - px(5)}
                    y={outline.y + outline.h * fy - px(5)}
                    width={px(10)}
                    height={px(10)}
                    fill="#fff"
                    stroke="#1f6b47"
                    strokeWidth={px(1.5)}
                    style={{ cursor: pointer }}
                  />
                ))}
              {/* the round handle above turns it */}
              {!locked && !oneLine && rotatable.length > 0 && (
                <>
                  <line x1={outline.x + outline.w / 2} y1={outline.y} x2={outline.x + outline.w / 2} y2={outline.y - px(24)} stroke="#1f6b47" strokeWidth={px(1.2)} pointerEvents="none" />
                  <circle data-handle="rotate" cx={outline.x + outline.w / 2} cy={outline.y - px(24)} r={px(6)} fill="#fff" stroke="#1f6b47" strokeWidth={px(1.5)} style={{ cursor: "grab" }} />
                </>
              )}
              {!locked && oneLine &&
                [linePoints(oneLine.data, shown)[0], linePoints(oneLine.data, shown).at(-1)!].map(([x, y], i) => (
                  <circle key={i} data-handle={`p${i}`} cx={x} cy={y} r={px(6)} fill="#fff" stroke="#1f6b47" strokeWidth={px(2)} style={{ cursor: "move" }} />
                ))}
            </g>
          )}

          {gestures.marquee && (
            <rect x={gestures.marquee.x} y={gestures.marquee.y} width={gestures.marquee.w} height={gestures.marquee.h} fill="#1f6b47" fillOpacity={0.08} stroke="#1f6b47" strokeWidth={px(1)} />
          )}
        </g>
      </svg>

      {typed && !typed.deleted && (
        <textarea
          key={typed.id}
          autoFocus
          defaultValue={typed.data.text}
          maxLength={2000}
          aria-label="Text on board"
          onFocus={(e) => e.target.select()}
          onBlur={(e) => finishTyping(e.target.value)}
          onKeyDown={(e) => (e.key === "Escape" || (e.key === "Enter" && e.ctrlKey)) && e.currentTarget.blur()}
          className="absolute select-text resize-none rounded border-2 border-forest bg-white/90 p-1 text-ink outline-none"
          style={{
            left: view.x + normalize(typed.data).x * view.zoom,
            top: view.y + normalize(typed.data).y * view.zoom,
            width: Math.max(140, normalize(typed.data).w * view.zoom),
            height: Math.max(40, normalize(typed.data).h * view.zoom),
            fontSize: Math.max(12, typed.data.fontSize * view.zoom),
            transform: typed.data.angle ? `rotate(${typed.data.angle}deg)` : undefined,
          }}
        />
      )}

      {voting &&
        list
          .filter((e) => votable.includes(e.data.type))
          .map((e) => {
            const box = boundsOf(e, shown);
            return (
              <VoteBadge
                key={e.id}
                id={e.id}
                voting={voting}
                style={{ left: view.x + (box.x + box.w) * view.zoom, top: view.y + (box.y + box.h) * view.zoom }}
                onVote={(delta) => facilitation.vote(e.id, delta)}
              />
            );
          })}

      {/* comment pins. Resolved ones show only while you read them */}
      {threads.map((thread, i) => {
        if (thread.resolvedAt && thread.id !== openId) return null;
        const { x, y } = pinAt(thread);
        return (
          <button
            key={thread.id}
            onClick={() => showThread(thread.id)}
            aria-label={`Comment ${i + 1} by ${thread.author.name}`}
            title={thread.body.slice(0, 100)}
            className={`absolute flex h-7 w-7 -translate-y-full cursor-pointer items-center justify-center rounded-full rounded-bl-none border-2 border-white text-xs font-bold text-white shadow-md ${thread.id === openId ? "bg-clay" : "bg-forest"}`}
            style={{ left: view.x + x * view.zoom, top: view.y + y * view.zoom }}
          >
            {i + 1}
          </button>
        );
      })}
      {spot && (
        <span
          className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 animate-pulse rounded-full border-2 border-white bg-clay shadow-md"
          style={{ left: view.x + pinAt(spot).x * view.zoom, top: view.y + pinAt(spot).y * view.zoom }}
        />
      )}

      {/* teammates' mouse pointers */}
      {board.peers.map((peer) =>
        peer.cursor ? (
          <div key={peer.socketId} className="pointer-events-none absolute transition-[left,top] duration-75" style={{ left: view.x + peer.cursor.x * view.zoom, top: view.y + peer.cursor.y * view.zoom, color: colorOf(peer.userId) }}>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden><path d="M1 1l15 6-6.500 2.500L7 16z" /></svg>
            <span className="ml-3 whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-semibold text-white" style={{ backgroundColor: colorOf(peer.userId) }}>{peer.name}</span>
          </div>
        ) : null
      )}

      <header className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-start justify-between gap-2">
        <div className={`pointer-events-auto flex items-center gap-3 px-4 py-2 ${panel}`}>
          <Link href={`/dashboard/boards/${workspaceId}`} className="text-sm font-semibold text-forest hover:underline">
            &larr; Boards
          </Link>
          <span className="max-w-48 truncate font-display font-semibold">{board.board?.title ?? "Loading..."}</span>
          <span role="status" className="text-xs text-muted">
            {!board.connected ? "Offline" : !canEdit ? "View only" : board.saving ? "Saving..." : "Saved"}
          </span>
        </div>

        <div className={`pointer-events-auto flex flex-wrap items-center gap-1 p-1.5 ${panel}`}>
          {board.peers.map((peer) => (
            <button
              key={peer.socketId}
              title={`Go to ${peer.name}`}
              aria-label={`Go to ${peer.name}`}
              onClick={() => peer.cursor && fit({ x: peer.cursor.x - 200, y: peer.cursor.y - 150, w: 400, h: 300 })}
              className="cursor-pointer rounded-full"
              style={{ boxShadow: `0 0 0 2px ${colorOf(peer.userId)}` }}
            >
              <Avatar name={peer.name} src={peer.avatar} />
            </button>
          ))}
          <button
            onClick={() => (showComments ? closeComments() : (setShowComments(true), setSelection([])))}
            aria-pressed={showComments}
            title="Comments (C)"
            className={`${small} aria-pressed:bg-forest aria-pressed:text-white`}
          >
            Comments{threads.some((t) => !t.resolvedAt) && ` (${threads.filter((t) => !t.resolvedAt).length})`}
          </button>
          <details className={`relative ${canEdit ? "" : "hidden"}`}>
            <summary className={`list-none ${small}`}>Templates</summary>
            <div className={`absolute right-0 z-20 mt-2 w-44 p-1.5 ${panel}`}>
              {(Object.keys(templates) as (keyof typeof templates)[]).map((name) => (
                <button key={name} onClick={(e) => { insertTemplate(name); e.currentTarget.closest("details")!.open = false; }} className={`block w-full text-left ${small}`}>
                  {name}
                </button>
              ))}
            </div>
          </details>
          <details className="relative">
            <summary className={`list-none ${small}`}>Export</summary>
            <div className={`absolute right-0 z-20 mt-2 w-32 p-1.5 ${panel}`}>
              <button onClick={() => download("png")} className={`block w-full text-left ${small}`}>PNG picture</button>
              <button onClick={() => download("svg")} className={`block w-full text-left ${small}`}>SVG file</button>
            </div>
          </details>
          {canEdit && <TimerMenu onStart={facilitation.setTimer} />}
          {board.board?.manages && !voting?.open && <VoteMenu onStart={facilitation.startVoting} />}
          <button onClick={() => setShowMap(!showMap)} aria-pressed={showMap} className={`${small} aria-pressed:bg-line`}>Map</button>
          <button onClick={() => setShowGrid(!showGrid)} aria-pressed={showGrid} className={`${small} aria-pressed:bg-line`}>Grid</button>
          <button onClick={() => setGridSnap(!gridSnap)} aria-pressed={gridSnap} className={`${small} aria-pressed:bg-forest aria-pressed:text-white`}>Snap</button>
        </div>
      </header>

      <div className="pointer-events-none absolute inset-x-3 top-20 z-10 flex flex-col items-center gap-2 *:pointer-events-auto">
        {(board.error || facilitation.error) && (
          <div className="w-80 max-w-full rounded-xl bg-card">
            <ErrorNote>{board.error || facilitation.error}</ErrorNote>
          </div>
        )}
        {endsAt !== null && (
          // the key starts it fresh for every new countdown
          <TimerChip key={endsAt} endsAt={endsAt} canEdit={canEdit} onStop={() => facilitation.setTimer(0)} />
        )}
        {voting && (
          <VotingCard
            voting={voting}
            items={list}
            manages={board.board?.manages ?? false}
            onEnd={facilitation.endVoting}
            onClear={facilitation.clearVoting}
            onShow={(e) => fit(boundsOf(e, shown))}
          />
        )}
      </div>

      {/* settings for the selection, or for the drawing tool you picked.
          On phones it is shorter, so the board stays visible. */}
      {canEdit && (selected.length > 0 || !["select", "hand", "eraser"].includes(tool)) && (
        <aside className={`absolute left-3 top-32 max-h-[34dvh] w-60 overflow-y-auto p-3 md:top-24 md:max-h-[calc(100dvh-12rem)] ${panel}`}>
          <StylePanel style={selected[0]?.data ?? style} onChange={restyle} />
          {selected.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1 border-t border-line pt-2">
              <button onClick={() => (copy(), insert(clipboard.current, 24))} className={small}>Duplicate</button>
              <button onClick={() => reorder(true)} className={small}>To front</button>
              <button onClick={() => reorder(false)} className={small}>To back</button>
              {!locked && rotatable.length > 0 && <button onClick={() => rotate(90)} className={small}>Rotate 90&deg;</button>}
              {!locked && selected.some((e) => e.data.angle) && (
                <button onClick={() => change((d) => ({ ...d, angle: undefined }))} className={small}>Straighten</button>
              )}
              <button onClick={() => change((d) => ({ ...d, locked: !locked }))} className={small}>{locked ? "Unlock" : "Lock"}</button>
              {canGroup && <button onClick={group} title="Ctrl+G" className={small}>Group</button>}
              {canUngroup && <button onClick={ungroup} title="Ctrl+Shift+G" className={small}>Ungroup</button>}
              <button onClick={remove} className={`${small} text-clay`}>Delete</button>
              {selected.length > 1 &&
                (["left", "centre", "right", "top", "middle", "bottom"] as const).map((side) => (
                  <button key={side} onClick={() => align(side)} className={`${small} capitalize`}>Align {side}</button>
                ))}
            </div>
          )}
        </aside>
      )}

      <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-col items-center gap-2 lg:flex-row lg:items-end lg:justify-between">
        <div className={`pointer-events-auto flex p-1.5 ${panel} ${canEdit ? "" : "invisible"}`}>
          <button onClick={board.undo} disabled={!board.canUndo} aria-label="Undo" title="Undo (Ctrl+Z)" className={toolButton}>
            <Icon path="M9 7L4 12l5 5 M4 12h10a6 6 0 0 1 6 6" />
          </button>
          <button onClick={board.redo} disabled={!board.canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)" className={toolButton}>
            <Icon path="M15 7l5 5-5 5 M20 12H10a6 6 0 0 0-6 6" />
          </button>
        </div>
        <div className={`pointer-events-auto max-w-full ${canEdit ? "" : "hidden"}`}>
          <Toolbar tool={tool} onTool={(t) => { setTool(t); if (t !== "select") setSelection([]); }} onImage={() => picker.current?.click()} onIcons={() => setShowIcons(!showIcons)} iconsOpen={showIcons} />
        </div>
        <div className={`pointer-events-auto flex items-center gap-1 p-1.5 ${panel}`}>
          <button onClick={() => zoomCentre(1 / 1.2)} aria-label="Zoom out" className={small}>&minus;</button>
          <button onClick={() => setView((v) => ({ ...v, zoom: 1 }))} title="Reset zoom" className={`${small} w-14`}>{Math.round(view.zoom * 100)}%</button>
          <button onClick={() => zoomCentre(1.2)} aria-label="Zoom in" className={small}>+</button>
          <Button variant="soft" onClick={() => fit()} title="Show everything (Shift+1)">Fit</Button>
        </div>
      </div>

      {showMap && screen.w > 0 && (
        <div className="absolute bottom-20 right-3 z-10">
          <Minimap
            list={list}
            elements={shown}
            view={view}
            screen={screen}
            onMove={(x, y) => setView((v) => ({ ...v, x: screen.w / 2 - x * v.zoom, y: screen.h / 2 - y * v.zoom }))}
          />
        </div>
      )}

      {showComments && session && (
        <CommentsPanel
          actions={comments}
          threads={threads}
          openId={openId}
          spot={spot}
          myId={session.user.id}
          manages={board.board?.manages ?? false}
          canEdit={canEdit}
          onOpen={showThread}
          onStarted={(id) => {
            setSpot(null);
            setOpenThread(id);
          }}
          onClose={closeComments}
        />
      )}

      {showIcons && canEdit && <IconLibrary onPick={addIcon} onClose={() => setShowIcons(false)} />}

      <input
        ref={picker}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) addImage(file);
          e.target.value = "";
        }}
      />
    </div>
  );
}
