import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import type { TaskStatus } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { env } from "../../config/env";
import { AppError, BadRequest, NotFound } from "../../utils/app-error";
import { decrypt, encrypt } from "../../utils/secret-box";
import { sendToUser } from "../../realtime/emit";
import { notifyWorkspace } from "../../realtime/socket";
import { logActivity } from "../activity/activity.service";
import { topOfColumn } from "../task/task.service";

// GitHub calls us when something happens in a linked repository. Then tasks
// move by themselves and the project history gets a line.

/* ---- settings ---- */

const address = (projectId: string) => {
  const base = (env.WEBHOOK_URL || `http://localhost:${env.PORT}`).replace(/\/+$/, "");
  return `${base}/api/webhooks/github/${projectId}`;
};

export const getStatus = async (projectId: string) => {
  const hook = await prisma.githubWebhook.findUnique({ where: { projectId } });
  const url = address(projectId);
  return {
    enabled: Boolean(hook),
    lastEventAt: hook?.lastEventAt ?? null,
    url,
    // GitHub cannot call an address that only exists on your computer
    isLocal: /\/\/(localhost|127\.|\[::1\])/.test(url),
  };
};

// The secret is shown only now. Calling this again replaces it.
export const createWebhook = async (projectId: string, repo: string | null) => {
  if (!repo) throw BadRequest("Link a repository first");
  const secret = randomBytes(32).toString("hex");
  const data = { secret: encrypt(secret), lastEventAt: null };
  await prisma.githubWebhook.upsert({
    where: { projectId },
    create: { projectId, ...data },
    update: data,
  });
  return { ...(await getStatus(projectId)), secret };
};

export const removeWebhook = async (projectId: string) => {
  await prisma.githubWebhook.deleteMany({ where: { projectId } });
  return getStatus(projectId);
};

/* ---- receiving ---- */

interface Delivery {
  body: Buffer;
  signature: string;
  event: string;
  delivery: string;
}

interface Payload {
  action?: string;
  ref?: string;
  deleted?: boolean;
  commits?: unknown[];
  repository?: { full_name: string; html_url: string; default_branch: string };
  sender?: { login: string };
  pull_request?: {
    number: number;
    title: string;
    body: string | null;
    html_url: string;
    draft?: boolean;
    merged?: boolean;
    base: { ref: string };
  };
  issue?: { number: number; html_url: string; state_reason?: string | null };
}

const signatureOk = (body: Buffer, secret: string, given: string) => {
  const expected = Buffer.from("sha256=" + createHmac("sha256", secret).update(body).digest("hex"));
  const received = Buffer.from(given);
  return received.length === expected.length && timingSafeEqual(received, expected);
};

// GitHub may send one delivery twice. We remember the latest ones.
const seen = new Set<string>();
const isRepeat = (id: string) => {
  if (!id) return false;
  if (seen.has(id)) return true;
  seen.add(id);
  if (seen.size > 500) seen.delete(seen.values().next().value!);
  return false;
};

export const receive = async (projectId: string, delivery: Delivery) => {
  const hook = await prisma.githubWebhook.findUnique({
    where: { projectId },
    include: { project: { include: { workspace: true } } },
  });
  const project = hook?.project;
  const secret = hook && decrypt(hook.secret);
  if (!hook || !project || !secret || project.deletedAt || project.workspace.deletedAt) {
    throw NotFound("Webhook not found");
  }
  if (!signatureOk(delivery.body, secret, delivery.signature)) {
    throw new AppError("Wrong signature", 401);
  }

  let payload: Payload;
  try {
    payload = JSON.parse(delivery.body.toString("utf8"));
  } catch {
    throw BadRequest('Set the content type of the webhook to "application/json"');
  }
  // the same secret pasted into another repository must not move our tasks
  if (payload.repository?.full_name.toLowerCase() !== project.githubRepo?.toLowerCase()) {
    throw BadRequest("This webhook belongs to a different repository");
  }

  await prisma.githubWebhook.update({ where: { projectId }, data: { lastEventAt: new Date() } });
  if (isRepeat(`${projectId}:${delivery.delivery}`)) return { handled: false };

  const handled = await apply(projectId, delivery.event, payload);
  if (handled) await tellMembers(project.workspaceId, projectId);
  return { handled };
};

// refreshes boards, and the GitHub page of this project
const tellMembers = async (workspaceId: string, projectId: string) => {
  await notifyWorkspace(workspaceId);
  const members = await prisma.workspaceMember.findMany({
    where: { workspaceId },
    select: { userId: true },
  });
  for (const { userId } of members) sendToUser(userId, "github:event", { projectId });
};

// The DevFlow user with this GitHub name, if one of the members connected it.
const findActor = async (projectId: string, login: string) => {
  const connection = await prisma.githubConnection.findFirst({
    where: {
      login,
      user: { memberships: { some: { workspace: { projects: { some: { id: projectId } } } } } },
    },
  });
  return connection?.userId ?? { github: login };
};

const columnNames = { TODO: "To do", IN_PROGRESS: "In progress", REVIEW: "Review", DONE: "Done" };

// Moves every task made from one of these GitHub links.
const moveTasks = async (
  projectId: string,
  urls: string[],
  from: TaskStatus[],
  to: TaskStatus,
  actor: Awaited<ReturnType<typeof findActor>>,
  because: string
) => {
  if (urls.length === 0) return false;
  const tasks = await prisma.task.findMany({
    where: { projectId, deletedAt: null, githubUrl: { in: urls }, status: { in: from } },
  });
  for (const task of tasks) {
    await prisma.task.update({
      where: { id: task.id },
      data: { status: to, position: await topOfColumn(projectId, to) },
    });
    await logActivity(projectId, actor, `moved "${task.title}" to ${columnNames[to]} (${because})`);
  }
  return tasks.length > 0;
};

// issue numbers in text like "Closes #12" or "fixes: #3"
const closedIssues = (text: string) =>
  [...text.matchAll(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\b:?\s+#(\d+)/gi)].map((m) => m[1]);

const NOT_DONE: TaskStatus[] = ["TODO", "IN_PROGRESS", "REVIEW"];

const apply = async (projectId: string, event: string, payload: Payload) => {
  const repo = payload.repository!;
  const login = payload.sender?.login ?? "someone";
  const actor = await findActor(projectId, login);
  const { action, pull_request: pr, issue } = payload;

  if (event === "pull_request" && pr) {
    // the pull request's own task, and the tasks of issues it says it closes
    const urls = [
      pr.html_url,
      ...closedIssues(`${pr.title}\n${pr.body ?? ""}`).map((n) => `${repo.html_url}/issues/${n}`),
    ];
    const name = `pull request #${pr.number}`;

    if ((action === "opened" || action === "reopened" || action === "ready_for_review") && !pr.draft) {
      await logActivity(projectId, actor, `${action === "reopened" ? "reopened" : "opened"} ${name}: ${pr.title}`);
      await moveTasks(projectId, urls, ["TODO", "IN_PROGRESS"], "REVIEW", actor, `${name} is ready`);
      return true;
    }
    if (action === "closed") {
      await logActivity(projectId, actor, `${pr.merged ? "merged" : "closed"} ${name}: ${pr.title}`);
      if (pr.merged) {
        // like GitHub, "closes #1" only counts on the main branch
        const done = pr.base.ref === repo.default_branch ? urls : [pr.html_url];
        await moveTasks(projectId, done, NOT_DONE, "DONE", actor, `${name} was merged`);
      }
      return true;
    }
  }

  if (event === "issues" && issue) {
    const name = `issue #${issue.number}`;
    if (action === "closed" && issue.state_reason !== "not_planned") {
      return moveTasks(projectId, [issue.html_url], NOT_DONE, "DONE", actor, `${name} was closed`);
    }
    if (action === "reopened") {
      return moveTasks(projectId, [issue.html_url], ["DONE"], "TODO", actor, `${name} was reopened`);
    }
  }

  // only pushes to the main branch, or the history fills up
  if (event === "push" && !payload.deleted && payload.ref === `refs/heads/${repo.default_branch}`) {
    const count = payload.commits?.length ?? 0;
    if (count === 0) return false;
    await logActivity(projectId, actor, `pushed ${count} commit${count === 1 ? "" : "s"} to ${repo.default_branch}`);
    return true;
  }

  // "ping" and everything else: nothing to change
  return false;
};
