// Calls to the AI service (ai-service/), which runs next to the backend.

import { api } from "@/lib/api";
import { getSession } from "@/lib/session";

const BASE_URL = process.env.NEXT_PUBLIC_AI_URL ?? "http://localhost:8000";

export interface Source {
  number: number;
  kind: string;
  title: string;
  location: string;
  link: string;
}

// a task change the assistant suggests. Nothing happens until the user confirms.
export interface Action {
  id: string;
  type: "create" | "update";
  title: string;
  project: string;
  projectId: string;
  taskId?: string; // only for "update"
  changes: { label: string; from?: string; to: string }[];
  body: Record<string, unknown>; // what the backend gets
  state: "pending" | "done" | "dismissed" | "replaced";
  replaces?: string; // the id of an older suggestion
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  sources: Source[];
  actions?: Action[];
}

export interface Conversation {
  id: string;
  title: string;
}

const send = async (path: string, init: RequestInit = {}): Promise<Response> => {
  const call = () =>
    fetch(BASE_URL + path, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${getSession()?.token}`,
      },
    });

  let res: Response;
  try {
    res = await call();
    if (res.status === 401) {
      // a call to the backend renews an expired login, then we try again
      await api("/auth/me");
      res = await call();
    }
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new Error("Cannot reach the AI service. Is it running?");
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(typeof body?.detail === "string" ? body.detail : "The AI service had a problem");
  }
  return res;
};

const path = (workspaceId: string) => `/workspaces/${workspaceId}/conversations`;

export const listConversations = async (workspaceId: string): Promise<Conversation[]> =>
  (await send(path(workspaceId))).json();

export const readConversation = async (workspaceId: string, id: string): Promise<ChatMessage[]> =>
  (await send(`${path(workspaceId)}/${id}`)).json();

export const deleteConversation = async (workspaceId: string, id: string) => {
  await send(`${path(workspaceId)}/${id}`, { method: "DELETE" });
};

// The normal task routes, so the backend checks what this user may do.
export const saveTask = (action: Action) =>
  api(action.type === "create" ? "/tasks" : `/tasks/${action.taskId}`, {
    method: action.type === "create" ? "POST" : "PATCH",
    body: action.body,
  });

export const setActionState = async (
  workspaceId: string,
  conversationId: string,
  actionId: string,
  state: "done" | "dismissed"
) => {
  await send(`${path(workspaceId)}/${conversationId}/actions/${actionId}`, {
    method: "POST",
    body: JSON.stringify({ state }),
  });
};

export type AnswerEvent =
  | { name: "status"; data: string }
  | { name: "sources"; data: Source[] }
  | { name: "token"; data: string }
  | { name: "actions"; data: Action[] }
  | { name: "error"; data: string }
  | { name: "done"; data: { conversationId: string } };

// Asks a question. The answer arrives in small pieces.
export async function ask(
  workspaceId: string,
  question: string,
  conversationId: string | null,
  onEvent: (event: AnswerEvent) => void,
  signal: AbortSignal
) {
  const res = await send(`/workspaces/${workspaceId}/chat`, {
    method: "POST",
    // our own date, so "tomorrow" means our tomorrow. en-CA gives 2026-12-31.
    body: JSON.stringify({ question, conversationId, today: new Date().toLocaleDateString("en-CA") }),
    signal,
  });
  if (!res.body) throw new Error("The AI service sent no answer");

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let finished = false;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    // events are separated by an empty line
    const parts = buffer.split("\n\n");
    buffer = parts.pop() ?? "";
    for (const part of parts) {
      const [first, second] = part.split("\n");
      if (!first?.startsWith("event: ") || !second?.startsWith("data: ")) continue;
      const event = { name: first.slice(7), data: JSON.parse(second.slice(6)) } as AnswerEvent;
      if (event.name === "done" || event.name === "error") finished = true;
      onEvent(event);
    }
  }
  if (!finished) throw new Error("The connection was lost before the answer finished");
}
