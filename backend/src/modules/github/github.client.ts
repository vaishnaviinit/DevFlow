import { env } from "../../config/env";
import { AppError, BadRequest, NotFound } from "../../utils/app-error";

// The only file that talks to GitHub.

// GitHub tokens that stopped working get this, so we can forget them
export class GithubTokenRejected extends Error {}

// "write" is given to change something, without it we only read
export const githubFetch = async <T>(
  token: string,
  path: string,
  write?: { method: "POST" | "PATCH"; body: object }
): Promise<T> => {
  let res: Response;
  try {
    res = await fetch(env.GITHUB_API_URL + path, {
      method: write?.method ?? "GET",
      body: write && JSON.stringify(write.body),
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "User-Agent": "DevFlow",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new AppError("Could not reach GitHub, try again", 502);
  }

  if (res.status === 401) throw new GithubTokenRejected();
  if (res.status === 403 || res.status === 429) {
    throw new AppError("GitHub refused the request (rate limit or no permission)", 429);
  }
  if (res.status === 404) throw NotFound("Not found on GitHub, or your account has no access");
  if (res.status === 410) throw BadRequest("Issues are switched off in this repository");
  // GitHub uses 409 for a repository without any commit
  if (res.status === 409) return [] as T;
  if (!res.ok) throw new AppError("GitHub returned an error", 502);
  return (await res.json()) as T;
};

export interface GithubTokens {
  accessToken: string;
  refreshToken: string | null;
  accessTokenExpiresAt: Date | null;
  refreshTokenExpiresAt: Date | null;
  scope: string;
}

// GitHub sends lifetimes in seconds, we store the date they end
const after = (seconds?: number) => (seconds ? new Date(Date.now() + seconds * 1000) : null);

// The one address GitHub has for both getting and renewing tokens.
const requestTokens = async (params: Record<string, string>): Promise<GithubTokens> => {
  let res: Response;
  try {
    res = await fetch(`${env.GITHUB_WEB_URL}/login/oauth/access_token`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: env.GITHUB_CLIENT_ID,
        client_secret: env.GITHUB_CLIENT_SECRET,
        ...params,
      }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new AppError("Could not reach GitHub, try again", 502);
  }
  // GitHub having a bad day must not disconnect anyone
  if (!res.ok) throw new AppError("GitHub returned an error", 502);

  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    refresh_token_expires_in?: number;
    scope?: string;
    error?: string;
  };
  // the refresh token is used up, expired or cancelled
  if (json.error === "bad_refresh_token") throw new GithubTokenRejected();
  if (!json.access_token) {
    throw BadRequest("GitHub did not accept the login, please try again");
  }

  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token ?? null,
    accessTokenExpiresAt: after(json.expires_in),
    refreshTokenExpiresAt: after(json.refresh_token_expires_in),
    scope: json.scope ?? "",
  };
};

// Swaps the one-time code from GitHub for tokens.
export const exchangeCode = (code: string) => requestTokens({ code });

// A refresh token works only once. GitHub gives a new pair back.
export const renewTokens = (refreshToken: string) =>
  requestTokens({ grant_type: "refresh_token", refresh_token: refreshToken });

// tells GitHub to cancel our access when the user disconnects
export const revokeToken = async (token: string) => {
  const basic = Buffer.from(`${env.GITHUB_CLIENT_ID}:${env.GITHUB_CLIENT_SECRET}`).toString("base64");
  await fetch(`${env.GITHUB_API_URL}/applications/${env.GITHUB_CLIENT_ID}/grant`, {
    method: "DELETE",
    headers: { Authorization: `Basic ${basic}`, "User-Agent": "DevFlow" },
    body: JSON.stringify({ access_token: token }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => undefined);
};
