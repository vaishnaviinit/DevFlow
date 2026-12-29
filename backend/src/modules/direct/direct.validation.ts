import { z } from "zod";

const id = z.string().min(1).max(60);
const text = z.string().trim().max(2000, "Message is too long");

// a message needs text, files, or both
export const directSendSchema = z
  .object({
    clientId: id,
    body: text.default(""),
    attachmentIds: z.array(id).max(5, "Up to 5 files per message").default([]),
  })
  .refine((m) => m.body.length > 0 || m.attachmentIds.length > 0, {
    message: "Message is empty",
    path: ["body"],
  });

export const directEditSchema = z.object({ body: text.min(1, "Message is empty") });

export type DirectSendInput = z.infer<typeof directSendSchema>;
