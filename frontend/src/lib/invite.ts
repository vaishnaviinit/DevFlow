// Small helpers for invite links.

// remembers the code while you log in or register (only in this browser tab)
export const PENDING_INVITE = "devflow.join";

// People may paste the whole link or just the code, both should work.
export const extractCode = (text: string) =>
  text.trim().replace(/\/+$/, "").split("/").pop() ?? "";

export const joinPath = (code: string) => `/join/${encodeURIComponent(code)}`;
