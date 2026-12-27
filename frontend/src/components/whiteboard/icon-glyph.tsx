import { createElement } from "react";
import type { IconDef } from "./icons";

// Draws one icon in a 24 x 24 square, inside an SVG.
export function Glyph({ icon, color }: { icon: IconDef; color: string }) {
  if (icon.kind === "brand") return <path d={icon.path} fill={icon.color} />;
  return (
    <g fill="none" stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
      {icon.nodes.map(([tag, attributes], i) => createElement(tag, { key: i, ...attributes }))}
    </g>
  );
}
