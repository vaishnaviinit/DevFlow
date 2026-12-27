import { z } from "zod";

// Socket messages come from the browser, so they are checked like any
// request body.

const id = z.string().min(1).max(60);
const body = z.string().trim().min(1, "Message is empty").max(2000, "Message is too long");

export const sendSchema = z.object({ workspaceId: id, clientId: id, body });
export const editSchema = z.object({ messageId: id, body });
export const deleteSchema = z.object({ messageId: id });
export const typingSchema = z.object({ workspaceId: id, isTyping: z.boolean() });
export const presenceSchema = z.object({ workspaceId: id });

export type SendInput = z.infer<typeof sendSchema>;
