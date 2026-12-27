import { z } from "zod";

// Socket messages come from the browser, so they are checked like any
// request body.

const id = z.string().min(1).max(60);
const body = z.string().trim().min(1, "Message is empty").max(2000, "Message is too long");

// a message needs text, files, or both
export const sendSchema = z
  .object({
    workspaceId: id,
    clientId: id,
    body: z.string().trim().max(2000, "Message is too long").default(""),
    attachmentIds: z.array(id).max(5, "Up to 5 files per message").default([]),
  })
  .refine((m) => m.body.length > 0 || m.attachmentIds.length > 0, "Message is empty");
export const editSchema = z.object({ messageId: id, body });
export const deleteSchema = z.object({ messageId: id });
export const typingSchema = z.object({ workspaceId: id, isTyping: z.boolean() });
export const presenceSchema = z.object({ workspaceId: id });

export type SendInput = z.infer<typeof sendSchema>;
