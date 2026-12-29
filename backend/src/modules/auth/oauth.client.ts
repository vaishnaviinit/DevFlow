import { env } from "../../config/env";
import { AppError, BadRequest } from "../../utils/app-error";

// The only file that talks to Google and GitHub for signing in.

export type Provider = "google" | "github";

export interface Profile {
  providerId: string;
  email: string; // confirmed by the provider
  name: string;
}

export const isProviderConfigured = (provider: Provider) =>
  provider === "google"
    ? Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)
    : Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET);

export const authorizeUrl = (provider: Provider, state: string) => {
  if (provider === "google") {
    const query = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID!,
      redirect_uri: `${env.APP_URL}/oauth/google`,
      response_type: "code",
      scope: "openid email profile",
      prompt: "select_account",
      state,
    });
    return `${env.GOOGLE_AUTH_URL}?${query}`;
  }
  // the same address as "connect GitHub", so the GitHub app needs no change
  const query = new URLSearchParams({
    client_id: env.GITHUB_CLIENT_ID!,
    redirect_uri: `${env.APP_URL}/github/callback`,
    scope: "user:email",
    state,
  });
  return `${env.GITHUB_WEB_URL}/login/oauth/authorize?${query}`;
};

const call = async (url: string, init: RequestInit) => {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
  } catch {
    throw new AppError("Could not reach the sign in service, try again", 502);
  }
  return { ok: res.ok, status: res.status, body: (await res.json().catch(() => null)) as any };
};

const rejected = () => BadRequest("The sign in was not accepted, please try again");

const googleProfile = async (code: string): Promise<Profile> => {
  const tokens = await call(env.GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID!,
      client_secret: env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: `${env.APP_URL}/oauth/google`,
      grant_type: "authorization_code",
    }),
  });
  if (!tokens.body?.access_token) throw rejected();

  const info = await call(env.GOOGLE_USERINFO_URL, {
    headers: { Authorization: `Bearer ${tokens.body.access_token}` },
  });
  if (!info.ok || !info.body?.sub) throw rejected();
  if (!info.body.email || info.body.email_verified !== true) {
    throw BadRequest("Your Google account has no confirmed email address");
  }
  return { providerId: String(info.body.sub), email: info.body.email, name: info.body.name ?? "" };
};

const githubProfile = async (code: string): Promise<Profile> => {
  const tokens = await call(`${env.GITHUB_WEB_URL}/login/oauth/access_token`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
    }),
  });
  if (!tokens.body?.access_token) throw rejected();

  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${tokens.body.access_token}`,
    "User-Agent": "DevFlow",
  };
  const user = await call(`${env.GITHUB_API_URL}/user`, { headers });
  if (!user.ok || !user.body?.id) throw rejected();

  const emails = await call(`${env.GITHUB_API_URL}/user/emails`, { headers });
  if (emails.status === 403 || emails.status === 404) {
    throw new AppError(
      "This GitHub app may not read email addresses. Allow 'Email addresses: read' in its settings.",
      503
    );
  }
  const main = Array.isArray(emails.body)
    ? emails.body.find((e: { primary: boolean; verified: boolean }) => e.primary && e.verified)
    : null;
  if (!main) throw BadRequest("Your GitHub account has no confirmed primary email address");

  return { providerId: String(user.body.id), email: main.email, name: user.body.name || user.body.login };
};

export const fetchProfile = (provider: Provider, code: string) =>
  provider === "google" ? googleProfile(code) : githubProfile(code);
