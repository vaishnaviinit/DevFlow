import { createHmac, timingSafeEqual } from "crypto";
import { prisma } from "../../config/prisma";
import { env } from "../../config/env";
import { AppError, BadRequest, Conflict, NotFound } from "../../utils/app-error";
import { decrypt, encrypt } from "../../utils/secret-box";
import {
  exchangeCode,
  githubFetch,
  GithubTokenRejected,
  renewTokens,
  revokeToken,
  type GithubTokens,
} from "./github.client";
import { createTask } from "../task/task.service";
import { logActivity } from "../activity/activity.service";

export const isConfigured = () => Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET);

const ensureConfigured = () => {
  if (!isConfigured()) {
    throw new AppError("GitHub is not set up on this server yet", 503);
  }
};

/* ---- connecting an account ---- */

// "state" goes to GitHub and comes back. It is signed and names the user, so
// someone cannot trick you into connecting THEIR GitHub to your account.
const sign = (text: string) =>
  createHmac("sha256", env.JWT_SECRET).update(`github-state:${text}`).digest("base64url");

export const getAuthorizeUrl = (userId: string, includePrivate: boolean, write: boolean) => {
  ensureConfigured();
  const payload = `${userId}.${Date.now() + 10 * 60 * 1000}.${includePrivate ? 1 : 0}`;
  const query = new URLSearchParams({
    client_id: env.GITHUB_CLIENT_ID!,
    redirect_uri: `${env.APP_URL}/github/callback`,
    state: `${payload}.${sign(payload)}`,
    // no scope = read public information. "public_repo" also writes to public
    // repositories, "repo" reads and writes private ones too.
    scope: includePrivate ? "repo" : write ? "public_repo" : "",
  });
  return { url: `${env.GITHUB_WEB_URL}/login/oauth/authorize?${query}` };
};

const checkState = (state: string, userId: string) => {
  const [id, expires, , signature = ""] = state.split(".");
  const payload = state.slice(0, state.lastIndexOf("."));
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  const ok =
    given.length === expected.length &&
    timingSafeEqual(given, expected) &&
    id === userId &&
    Number(expires) > Date.now();
  if (!ok) throw BadRequest("This GitHub login has expired, please start again");
};

export const connect = async (userId: string, code: string, state: string) => {
  ensureConfigured();
  checkState(state, userId);

  const tokens = await exchangeCode(code);
  const profile = await githubFetch<{ login: string; avatar_url: string }>(tokens.accessToken, "/user");

  const data = {
    login: profile.login,
    avatarUrl: profile.avatar_url,
    ...boxTokens(tokens),
    includesPrivate: tokens.scope.split(",").includes("repo"),
    canWrite: tokens.scope.split(",").some((s) => s === "repo" || s === "public_repo"),
  };
  await prisma.githubConnection.upsert({
    where: { userId },
    create: { userId, ...data },
    update: data,
  });
  return getStatus(userId);
};

// never returns the token
export const getStatus = async (userId: string) => {
  const found = await prisma.githubConnection.findUnique({
    where: { userId },
    select: { login: true, avatarUrl: true, includesPrivate: true, canWrite: true },
  });
  // connections made before "canWrite" existed: "repo" could always write
  const connection = found && { ...found, canWrite: found.canWrite || found.includesPrivate };
  return { configured: isConfigured(), connection };
};

/* ---- tokens ---- */

// how tokens are written to the database: always encrypted
const boxTokens = (tokens: GithubTokens) => ({
  accessToken: encrypt(tokens.accessToken),
  refreshToken: tokens.refreshToken ? encrypt(tokens.refreshToken) : null,
  accessTokenExpiresAt: tokens.accessTokenExpiresAt,
  refreshTokenExpiresAt: tokens.refreshTokenExpiresAt,
});

// renew a bit early, so a token does not end in the middle of a request
const EARLY = 5 * 60 * 1000;

// Renewals that are running now, one per user. A refresh token works only
// once, so two requests must share one renewal. (With more than one backend
// server this would need a lock in the database or Redis.)
const renewing = new Map<string, Promise<string>>();

// Gets a new access token. "oldToken" is the one that stopped working.
const renew = (userId: string, oldToken: string) => {
  let running = renewing.get(userId);
  if (running) return running;

  running = (async () => {
    const connection = await prisma.githubConnection.findUnique({ where: { userId } });
    if (!connection) throw new GithubTokenRejected();

    // another request already renewed it a moment ago
    const current = decrypt(connection.accessToken);
    if (current && current !== oldToken) return current;

    const refreshToken = connection.refreshToken && decrypt(connection.refreshToken);
    if (
      !refreshToken ||
      (connection.refreshTokenExpiresAt && connection.refreshTokenExpiresAt < new Date())
    ) {
      throw new GithubTokenRejected();
    }

    const tokens = await renewTokens(refreshToken);
    await prisma.githubConnection.update({ where: { userId }, data: boxTokens(tokens) });
    return tokens.accessToken;
  })().finally(() => renewing.delete(userId));

  renewing.set(userId, running);
  return running;
};

// Runs something with the user's token, renewing it when needed. If GitHub
// says we lost access for good, we remove the connection so the website asks
// to connect again.
const withToken = async <T>(userId: string, work: (token: string) => Promise<T>) => {
  const connection = await prisma.githubConnection.findUnique({ where: { userId } });
  let token = connection && decrypt(connection.accessToken);
  if (!connection || !token) throw Conflict("Connect your GitHub account first");

  try {
    const expiresAt = connection.accessTokenExpiresAt;
    if (expiresAt && expiresAt.getTime() - Date.now() < EARLY) {
      token = await renew(userId, token);
    }
    try {
      return await work(token);
    } catch (error) {
      // refused before its time: try once more with a fresh token
      if (!(error instanceof GithubTokenRejected) || !connection.refreshToken) throw error;
      return await work(await renew(userId, token));
    }
  } catch (error) {
    if (!(error instanceof GithubTokenRejected)) throw error;
    await prisma.githubConnection.deleteMany({ where: { userId } });
    // not 401: the website would think your DevFlow login ended
    throw Conflict("GitHub access ended, please connect again");
  }
};

export const disconnect = async (userId: string) => {
  if (isConfigured()) {
    // GitHub only cancels with a working token, so renew it first if needed.
    // If that fails there is nothing left to cancel.
    await withToken(userId, async (token) => {
      await githubFetch(token, "/user");
      await revokeToken(token);
    }).catch(() => undefined);
  }
  await prisma.githubConnection.deleteMany({ where: { userId } });
  return { disconnected: true };
};

/* ---- repository data ---- */

interface RawItem {
  number: number;
  title: string;
  state: string;
  html_url: string;
  updated_at: string;
  user: { login: string } | null;
  draft?: boolean;
  merged_at?: string | null;
  pull_request?: unknown;
}

interface RawCommit {
  sha: string;
  html_url: string;
  commit: { message: string; author: { name: string; date: string } };
  author: { login: string } | null;
}

const toItem = (raw: RawItem) => ({
  number: raw.number,
  title: raw.title,
  url: raw.html_url,
  author: raw.user?.login ?? "unknown",
  updatedAt: raw.updated_at,
  state: raw.merged_at ? "merged" : raw.draft && raw.state === "open" ? "draft" : raw.state,
});

export const listRepos = (userId: string) =>
  withToken(userId, async (token) => {
    const repos = await githubFetch<{ full_name: string; private: boolean }[]>(
      token,
      "/user/repos?sort=updated&per_page=100"
    );
    return repos.map((r) => ({ name: r.full_name, isPrivate: r.private }));
  });

export const linkRepo = async (userId: string, projectId: string, repo: string) => {
  // only link what you can really open
  const found = await withToken(userId, (token) =>
    githubFetch<{ full_name: string }>(token, `/repos/${repo}`)
  );
  // a webhook belongs to one repository, so a different one needs a new webhook
  const current = await prisma.project.findUnique({ where: { id: projectId } });
  if (current?.githubRepo !== found.full_name) {
    await prisma.githubWebhook.deleteMany({ where: { projectId } });
  }
  return prisma.project.update({
    where: { id: projectId },
    data: {
      githubRepo: found.full_name,
      // switching it on was meant for the old repository only
      ...(current?.githubRepo !== found.full_name ? { githubCloseIssues: false } : {}),
    },
  });
};

export const unlinkRepo = async (projectId: string) => {
  await prisma.githubWebhook.deleteMany({ where: { projectId } });
  return prisma.project.update({
    where: { id: projectId },
    data: { githubRepo: null, githubCloseIssues: false },
  });
};

const needRepo = (repo: string | null) => {
  if (!repo) throw BadRequest("No repository is linked to this project");
  return repo;
};

export const getRepoData = (
  userId: string,
  repo: string | null,
  kind: "pulls" | "issues" | "commits"
) => {
  const name = needRepo(repo);
  return withToken(userId, async (token) => {
    if (kind === "commits") {
      const commits = await githubFetch<RawCommit[]>(token, `/repos/${name}/commits?per_page=30`);
      return commits.map((c) => ({
        sha: c.sha.slice(0, 7),
        message: c.commit.message.split("\n")[0],
        url: c.html_url,
        author: c.author?.login ?? c.commit.author.name,
        date: c.commit.author.date,
      }));
    }
    const items = await githubFetch<RawItem[]>(
      token,
      `/repos/${name}/${kind}?state=all&sort=updated&direction=desc&per_page=50`
    );
    // GitHub's issue list also contains pull requests, take those out
    return items.filter((i) => kind === "pulls" || !i.pull_request).map(toItem);
  });
};

/* ---- writing to GitHub ---- */

export const setOptions = (projectId: string, closeIssues: boolean) =>
  prisma.project.update({ where: { id: projectId }, data: { githubCloseIssues: closeIssues } });

const ensureCanWrite = async (userId: string) => {
  const { connection } = await getStatus(userId);
  if (!connection) throw Conflict("Connect your GitHub account first");
  if (!connection.canWrite) {
    throw Conflict("Connect GitHub again and allow creating and closing issues");
  }
};

// tasks whose issue is being made right now, so a double click makes only one
const creating = new Set<string>();

export const createIssue = async (
  userId: string,
  project: { id: string; githubRepo: string | null },
  taskId: string
) => {
  const name = needRepo(project.githubRepo);
  await ensureCanWrite(userId);
  if (creating.has(taskId)) throw Conflict("The issue is already being made");
  creating.add(taskId);
  try {
    const task = await prisma.task.findFirst({
      where: { id: taskId, projectId: project.id, deletedAt: null },
    });
    if (!task) throw NotFound("Task not found");
    if (task.githubUrl) throw Conflict("This task is already linked to GitHub");

    const issue = await withToken(userId, (token) =>
      githubFetch<RawItem>(token, `/repos/${name}/issues`, {
        method: "POST",
        body: { title: task.title, body: task.description ?? "" },
      })
    );
    return await prisma.task.update({
      where: { id: task.id },
      data: { githubUrl: issue.html_url, githubNumber: issue.number },
    });
  } finally {
    creating.delete(taskId);
  }
};

// one change after another for each task, or quick moves could arrive mixed up
const syncing = new Map<string, Promise<void>>();

const syncIssue = async (userId: string, taskId: string) => {
  const task = await prisma.task.findFirst({
    where: { id: taskId, deletedAt: null },
    include: { project: true },
  });
  const repo = task?.project.githubRepo;
  if (!task?.project.githubCloseIssues || !repo || !task.githubUrl) return;
  // only issues of the linked repository, pull requests are left alone
  const match = task.githubUrl.match(/\/([^/]+\/[^/]+)\/issues\/(\d+)$/);
  if (!match || match[1].toLowerCase() !== repo.toLowerCase()) return;

  // decided from how the task is now, not how it was when this was asked
  const done = task.status === "DONE";
  const what = `GitHub issue #${match[2]}`;
  try {
    await ensureCanWrite(userId);
    await withToken(userId, (token) =>
      githubFetch(token, `/repos/${repo}/issues/${match[2]}`, {
        method: "PATCH",
        body: done ? { state: "closed", state_reason: "completed" } : { state: "open" },
      })
    );
    await logActivity(task.projectId, userId, `${done ? "closed" : "reopened"} ${what}`);
  } catch (error) {
    // the task has moved already, so only say what did not happen
    const reason = error instanceof AppError ? error.message : "something went wrong";
    if (!(error instanceof AppError)) console.error("Could not update GitHub issue:", error);
    await logActivity(task.projectId, userId, `could not ${done ? "close" : "reopen"} ${what}: ${reason}`);
  }
};

// Called after someone moves a task into or out of Done. It runs on its own,
// so a slow GitHub never slows down the board.
export const taskDoneChanged = (userId: string, taskId: string) => {
  const next = (syncing.get(taskId) ?? Promise.resolve())
    .then(() => syncIssue(userId, taskId))
    .catch((error) => console.error("Could not update GitHub issue:", error))
    .finally(() => {
      if (syncing.get(taskId) === next) syncing.delete(taskId);
    });
  syncing.set(taskId, next);
};

// Makes a task on the board from an issue or pull request.
export const importTask = async (
  userId: string,
  workspaceId: string,
  project: { id: string; githubRepo: string | null },
  number: number
) => {
  const name = needRepo(project.githubRepo);

  // the title and link come from GitHub, not from the browser
  const item = await withToken(userId, (token) =>
    githubFetch<RawItem>(token, `/repos/${name}/issues/${number}`)
  );

  const existing = await prisma.task.findFirst({
    where: { projectId: project.id, githubUrl: item.html_url, deletedAt: null },
  });
  if (existing) throw Conflict("There is already a task for this");

  const task = await createTask(workspaceId, userId, {
    projectId: project.id,
    title: item.title.slice(0, 200).padEnd(2, "."),
  });
  return prisma.task.update({
    where: { id: task.id },
    data: { githubUrl: item.html_url, githubNumber: item.number },
  });
};
