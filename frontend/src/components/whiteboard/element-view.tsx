import { boundsOfPoints, centre, hasPoints, linePoints, normalize, wrapText } from "./geometry";
import { Glyph } from "./icon-glyph";
import { iconById } from "./icons";
import type { BoardElement, Elements } from "./types";

// Draws one thing from the board as SVG.
// Colours are plain SVG attributes, so the export looks the same as the screen.

const FONT = "Figtree, system-ui, sans-serif";

function Label({
  text,
  x,
  y,
  width,
  height,
  size,
  color,
  centered,
}: {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  size: number;
  color: string;
  centered: boolean;
}) {
  if (!text) return null;
  const lines = wrapText(text, width - 16, size);
  const lineHeight = size * 1.3;
  const top = centered ? y + (height - lines.length * lineHeight) / 2 : y + 8;
  return (
    <text fontSize={size} fill={color} fontFamily={FONT} textAnchor={centered ? "middle" : "start"} style={{ userSelect: "none" }}>
      {lines.map((line, i) => (
        <tspan key={i} x={centered ? x + width / 2 : x + 8} y={top + lineHeight * i + size}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

export function ElementView({
  element,
  elements,
  imageUrl,
  hideText,
}: {
  element: BoardElement;
  elements: Elements;
  imageUrl?: string;
  hideText?: boolean; // while you are typing in it
}) {
  const d = element.data;
  const dash = d.dashed ? `${d.strokeWidth * 4} ${d.strokeWidth * 3}` : undefined;
  const stroke = { stroke: d.stroke, strokeWidth: d.strokeWidth, strokeDasharray: dash };
  const box = normalize(d);
  const text = hideText ? "" : d.text;

  const body = () => {
    switch (d.type) {
      case "pen":
      case "highlighter":
      case "line":
      case "arrow": {
        const points = linePoints(d, elements);
        if (points.length === 0) return null;
        const path = `M ${points.map((p) => p.join(" ")).join(" L ")}${points.length === 1 ? " l 0.1 0" : ""}`;
        const [ax, ay] = points[points.length - 2] ?? points[0];
        const [bx, by] = points[points.length - 1];
        const angle = Math.atan2(by - ay, bx - ax);
        const size = 10 + d.strokeWidth * 2;
        const wing = (turn: number) =>
          `${bx - size * Math.cos(angle + turn)} ${by - size * Math.sin(angle + turn)}`;
        const middle = boundsOfPoints(points);
        const width = d.type === "highlighter" ? d.strokeWidth * 5 : d.strokeWidth;
        return (
          <>
            {/* a wide invisible line, so thin lines are easy to click */}
            <path d={path} fill="none" stroke="transparent" strokeWidth={Math.max(14, width + 8)} pointerEvents="stroke" />
            <path d={path} fill="none" {...stroke} strokeWidth={width} strokeOpacity={d.type === "highlighter" ? 0.4 : 1} strokeLinecap="round" strokeLinejoin="round" />
            {d.type === "arrow" && (
              <path d={`M ${wing(0.45)} L ${bx} ${by} L ${wing(-0.45)}`} fill="none" stroke={d.stroke} strokeWidth={d.strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
            )}
            <Label text={text} x={middle.x + middle.w / 2 - 80} y={middle.y + middle.h / 2 - 30} width={160} height={30} size={d.fontSize} color={d.stroke} centered />
          </>
        );
      }
      case "rect":
        return <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={8} fill={d.fill} {...stroke} pointerEvents="all" />;
      case "ellipse":
        return <ellipse cx={box.x + box.w / 2} cy={box.y + box.h / 2} rx={box.w / 2} ry={box.h / 2} fill={d.fill} {...stroke} pointerEvents="all" />;
      case "diamond":
        return (
          <polygon
            points={`${box.x + box.w / 2},${box.y} ${box.x + box.w},${box.y + box.h / 2} ${box.x + box.w / 2},${box.y + box.h} ${box.x},${box.y + box.h / 2}`}
            fill={d.fill}
            {...stroke}
            strokeLinejoin="round"
            pointerEvents="all"
          />
        );
      case "sticky":
        return (
          <>
            <rect x={box.x + 3} y={box.y + 4} width={box.w} height={box.h} rx={4} fill="#000000" opacity={0.1} />
            <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={4} fill={d.fill === "transparent" ? "#fde68a" : d.fill} pointerEvents="all" />
          </>
        );
      case "frame":
        return (
          <>
            {/* only the edge and title can be grabbed, so you can draw inside */}
            <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={6} fill="#ffffff" fillOpacity={0.5} stroke="#9aa39d" strokeWidth={1.5} pointerEvents="stroke" />
            <text x={box.x} y={box.y - 8} fontSize={14} fontWeight={700} fill="#66706a" fontFamily={FONT} style={{ userSelect: "none" }}>
              {d.text || "Frame"}
            </text>
          </>
        );
      case "icon": {
        // a card with the icon on top and its name below
        const icon = iconById.get(d.icon ?? "");
        const labelHeight = text || hideText ? Math.min(box.h * 0.35, d.fontSize * 2.6) : 0;
        const size = Math.max(8, Math.min(box.w, box.h - labelHeight) * 0.6);
        return (
          <>
            <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={12} fill={d.fill === "transparent" ? "#ffffff" : d.fill} stroke="#d9d1bf" strokeWidth={1.5} strokeDasharray={d.dashed ? "6 5" : undefined} pointerEvents="all" />
            {icon && (
              <g transform={`translate(${box.x + (box.w - size) / 2} ${box.y + (box.h - labelHeight - size) / 2}) scale(${size / 24})`}>
                <Glyph icon={icon} color={d.stroke} />
              </g>
            )}
            <Label text={text} x={box.x} y={box.y + box.h - labelHeight - 4} width={box.w} height={labelHeight} size={Math.min(d.fontSize, box.h * 0.16)} color="#1d2721" centered />
          </>
        );
      }
      case "text":
        return <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="transparent" pointerEvents="all" />;
      case "image":
        return imageUrl ? (
          <image href={imageUrl} x={box.x} y={box.y} width={box.w} height={box.h} preserveAspectRatio="none" />
        ) : (
          <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="#e7e0d2" />
        );
    }
  };

  const labelled = ["rect", "ellipse", "diamond", "sticky", "text"].includes(d.type);

  return (
    <g
      data-id={element.id}
      opacity={d.opacity}
      transform={d.angle && !hasPoints(d.type) ? `rotate(${d.angle} ${centre(d).join(" ")})` : undefined}
    >
      {body()}
      {labelled && (
        <Label
          text={text}
          x={box.x}
          y={box.y}
          width={box.w}
          height={box.h}
          size={d.fontSize}
          color={d.type === "text" ? d.stroke : "#1d2721"}
          centered={d.type !== "text" && d.type !== "sticky"}
        />
      )}
    </g>
  );
}
