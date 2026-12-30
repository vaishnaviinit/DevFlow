// What is on a whiteboard.

export type ElementType =
  | "pen"
  | "highlighter"
  | "line"
  | "arrow"
  | "rect"
  | "ellipse"
  | "diamond"
  | "text"
  | "sticky"
  | "image"
  | "icon"
  | "frame";

export interface ElementData {
  type: ElementType;
  x: number;
  y: number;
  w: number;
  h: number;
  z: number; // drawing order, bigger is on top
  stroke: string;
  fill: string;
  strokeWidth: number;
  dashed: boolean;
  opacity: number;
  fontSize: number;
  text: string;
  points?: [number, number][]; // for lines and pen, measured from x,y
  fileId?: string; // for pictures
  icon?: string; // which library icon, see icons.ts
  startId?: string; // arrow start holds on to this shape
  endId?: string;
  angle?: number; // turned around its middle, in degrees. Not used by lines.
  locked?: boolean;
  groupId?: string; // items with the same id move together
}

export interface BoardElement {
  id: string;
  version: number;
  deleted: boolean;
  data: ElementData;
}

export type Elements = Record<string, BoardElement>;

export type Tool = "select" | "hand" | "eraser" | Exclude<ElementType, "image" | "icon">;

// the look used for the next thing you draw
export type Style = Pick<ElementData, "stroke" | "fill" | "strokeWidth" | "dashed" | "opacity" | "fontSize">;

// how the board is moved and zoomed on your screen
export interface View {
  x: number;
  y: number;
  zoom: number;
}
