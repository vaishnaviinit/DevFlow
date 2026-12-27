import { clearSession, getSession, saveSession, type Session } from "./session";

// Every call to the backend goes through this file.

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000/api";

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
    return await fetch(BASE_URL + path, {
      method,
      headers: {
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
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

// For pages that need a logged in user.
export const api = async <T>(
  path: string,
  { method = "GET", body }: { method?: string; body?: unknown } = {}
): Promise<T> => {
  const token = getSession()?.token;
  let res = await send(path, method, body, token);

  // token expired? get a new one and try the same request once more
  if (res.status === 401 && token && (await refresh(token))) {
    res = await send(path, method, body, getSession()?.token);
  }
  return read<T>(res);
};

export const signIn = async (
  mode: "login" | "register",
  body: Record<string, string>
) => {
  const res = await send(`/auth/${mode}`, "POST", body);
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
