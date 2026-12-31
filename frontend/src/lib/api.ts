import { clearSession, getSession, saveSession, type Session } from "./session";

// Every call to the backend goes through this file.

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000/api";

// An uploaded photo is saved as "/avatars/...", which lives on the backend.
export const photoUrl = (avatar: string) => (avatar.startsWith("/") ? BASE_URL + avatar : avatar);

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    // one list of messages per form field, when the input was wrong
    public fields: Record<string, string[]> = {}
  ) {
    super(message);
  }
}

const send = async (path: string, method: string, body?: unknown, token?: string) => {
  try {
    // a file is sent as it is, everything else as JSON
    const isFile = body instanceof Blob;
    return await fetch(BASE_URL + path, {
      method,
      headers: {
        ...(body ? { "Content-Type": isFile ? "application/octet-stream" : "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: isFile ? body : body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("Cannot reach the server. Is the backend running?", 0);
  }
};

const read = async <T>(res: Response): Promise<T> => {
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    const fields: Record<string, string[]> = json?.errors ?? {};
    const message =
      json?.message ?? Object.values(fields)[0]?.[0] ?? "Something went wrong";
    throw new ApiError(message, res.status, fields);
  }
  return json.data as T;
};

// Gets a new token pair. A refresh token works only once, so two refreshes
// must never run together. Otherwise the second one fails and logs us out.
const doRefresh = async (expiredToken: string): Promise<boolean> => {
  const session = getSession();
  if (!session) return false;
  // someone else (another request or tab) already got a new token
  if (session.token !== expiredToken) return true;

  const res = await send("/auth/refresh", "POST", {
    refreshToken: session.refreshToken,
  });
  if (res.status === 401) {
    clearSession();
    return false;
  }
  const tokens = await read<Omit<Session, "user">>(res);
  saveSession({ ...session, ...tokens });
  return true;
};

let refreshing: Promise<boolean> | null = null;

const refresh = (expiredToken: string) => {
  refreshing ??= (async () => {
    // the browser lock also makes other tabs wait their turn
    if (navigator.locks) {
      return navigator.locks.request("devflow-refresh", () =>
        doRefresh(expiredToken)
      );
    }
    return doRefresh(expiredToken);
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
};

// Sends a request as the logged in user.
const sendAsUser = async (path: string, method: string, body?: unknown) => {
  const token = getSession()?.token;
  let res = await send(path, method, body, token);

  // token expired? get a new one and try the same request once more
  if (res.status === 401 && token && (await refresh(token))) {
    res = await send(path, method, body, getSession()?.token);
  }
  return res;
};

// For pages that need a logged in user.
export const api = async <T>(
  path: string,
  { method = "GET", body }: { method?: string; body?: unknown } = {}
): Promise<T> => read<T>(await sendAsUser(path, method, body));

// Files need the login too, so we cannot just put their address in <img src>.
export const downloadFile = async (fileId: string): Promise<Blob> => {
  const res = await sendAsUser(`/files/${fileId}`, "GET");
  if (!res.ok) await read(res); // throws with the server's message
  return res.blob();
};

export const signIn = async (
  mode: "login" | "register",
  body: Record<string, string>
) => {
  const res = await send(`/auth/${mode}`, "POST", body);
  saveSession(await read<Session>(res));
};

// Google or GitHub sent us back with a one-time code.
export const signInWithProvider = async (provider: string, code: string, state: string) => {
  const res = await send(`/auth/oauth/${provider}`, "POST", { code, state });
  saveSession(await read<Session>(res));
};

export const signOut = async () => {
  const session = getSession();
  clearSession(); // log out on screen right away
  if (session) {
    // tell the server too. If it is down we are still logged out here.
    await send("/auth/logout", "POST", {
      refreshToken: session.refreshToken,
    }).catch(() => undefined);
  }
};
