import { useRef } from "react";
import { boundsOf, union, type Box } from "./geometry";
import type { BoardElement, Elements, View } from "./types";

// A small picture of the whole board. The outline is what you see now.
// Click or drag to go somewhere else.
export function Minimap({
  list,
  elements,
  view,
  screen,
  onMove,
}: {
  list: BoardElement[];
  elements: Elements;
  view: View;
  screen: { w: number; h: number };
  onMove: (x: number, y: number) => void; // the board point to put in the middle
}) {
  const map = useRef<SVGSVGElement>(null);
  const boxes = list.map((e) => ({ e, box: boundsOf(e, elements) }));
  const seen: Box = { x: -view.x / view.zoom, y: -view.y / view.zoom, w: screen.w / view.zoom, h: screen.h / view.zoom };
  const tight = union([...boxes.map((b) => b.box), seen])!;
  // some room, so nothing sits right on the edge
  const gap = Math.max(tight.w, tight.h) * 0.05;
  const all = { x: tight.x - gap, y: tight.y - gap, w: tight.w + gap * 2, h: tight.h + gap * 2 };

  const go = (event: React.PointerEvent) => {
    const svg = map.current!;
    // turns the screen position into a position inside the picture
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
    onMove(point.x, point.y);
  };

  return (
    <svg
      ref={map}
      role="img"
      aria-label="Map of the board"
      viewBox={`${all.x} ${all.y} ${all.w || 1} ${all.h || 1}`}
      className="h-32 w-48 cursor-pointer touch-none rounded-xl border border-line bg-card shadow-lg"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        go(e);
      }}
      onPointerMove={(e) => e.buttons === 1 && go(e)}
    >
      {boxes.map(({ e, box }) =>
        e.data.type === "frame" ? (
          <rect key={e.id} x={box.x} y={box.y} width={box.w} height={box.h} fill="none" stroke="#9aa39d" vectorEffect="non-scaling-stroke" />
        ) : (
          <rect
            key={e.id}
            x={box.x}
            y={box.y}
            width={Math.max(box.w, all.w / 150)}
            height={Math.max(box.h, all.h / 150)}
            fill={e.data.fill !== "transparent" ? e.data.fill : e.data.stroke}
            fillOpacity={0.7}
          />
        )
      )}
      <rect x={seen.x} y={seen.y} width={seen.w} height={seen.h} fill="#1f6b47" fillOpacity={0.08} stroke="#1f6b47" strokeWidth={2} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
