import { z } from "zod";

export const boardTitleSchema = z.object({
  title: z.string().trim().min(1, "Give the board a name").max(80),
});

export const boardAccessSchema = z.object({
  viewOnlyIds: z.array(z.string().min(1).max(40)).max(500),
});

const id = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);
const number = z.number().finite().min(-1_000_000).max(1_000_000);
// only real colour codes, so nothing strange ends up in the page
const color = z.string().regex(/^(#[0-9a-fA-F]{6}|transparent)$/);

// everything that describes one item on the board
export const elementDataSchema = z.object({
  type: z.enum(["pen", "highlighter", "line", "arrow", "rect", "ellipse", "diamond", "text", "sticky", "image", "icon", "frame"]),
  x: number,
  y: number,
  w: number,
  h: number,
  z: number, // drawing order
  stroke: color,
  fill: color,
  strokeWidth: z.number().min(1).max(40),
  dashed: z.boolean(),
  opacity: z.number().min(0.1).max(1),
  fontSize: z.number().min(8).max(96),
  text: z.string().max(2000),
  points: z.array(z.tuple([number, number])).max(1500).optional(),
  fileId: z.string().max(40).optional(), // for pictures
  icon: z.string().regex(/^[a-z0-9-]{1,40}$/).optional(), // a library icon
  startId: id.optional(), // an arrow can hold on to a shape
  endId: id.optional(),
  angle: z.number().min(-360).max(360).optional(), // turned, in degrees
  locked: z.boolean().optional(),
  groupId: id.optional(), // items with the same id move together
});

const element = z.object({
  id,
  version: z.number().int().min(1).max(1_000_000_000),
  deleted: z.boolean(),
  data: elementDataSchema,
});

const boardId = z.string().min(1).max(40);

const commentText = z.string().trim().min(1, "Comment is empty").max(2000, "Comment is too long");

// a new thread has a position, a reply only names the thread
export const commentCreateSchema = z.object({
  body: commentText,
  parentId: id.optional(),
  x: number.default(0),
  y: number.default(0),
  elementId: id.optional(),
  dx: number.default(0),
  dy: number.default(0),
});
export const commentEditSchema = z.object({ body: commentText });
export const commentResolveSchema = z.object({ resolved: z.boolean() });

export const timerSchema = z.object({ seconds: z.number().int().min(0).max(2 * 60 * 60) }); // 0 stops it
export const votingSchema = z.object({ votesPerPerson: z.number().int().min(1).max(20) });
export const voteSchema = z.object({ elementId: id, delta: z.union([z.literal(1), z.literal(-1)]) });

export type CommentInput = z.infer<typeof commentCreateSchema>;

export const joinSchema = z.object({ boardId });
export const opsSchema = z.object({ boardId, elements: z.array(element).min(1).max(200) });
export const previewSchema = z.object({ boardId, elements: z.array(element).max(100) });
export const cursorSchema = z.object({ boardId, x: number, y: number });
export const selectionSchema = z.object({ boardId, ids: z.array(id).max(200) });

export type BoardElementInput = z.infer<typeof element>;
