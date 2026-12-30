import { Response } from "express";
import * as github from "./github.service";
import { logActivity } from "../activity/activity.service";
import { kindSchema } from "./github.validation";
import { asyncHandler } from "../../utils/async-handler";
import { NotFound } from "../../utils/app-error";
import { sendSuccess } from "../../utils/response";
import { AuthRequest } from "../../middleware/auth.middleware";
import { ProjectRequest } from "../project/project.middleware";

/* ---- your own account ---- */

export const status = asyncHandler(async (req: AuthRequest, res: Response) => {
  sendSuccess(res, await github.getStatus(req.user!.id));
});

export const authorizeUrl = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { private: includePrivate, write } = req.query;
  sendSuccess(res, github.getAuthorizeUrl(req.user!.id, includePrivate === "true", write === "true"));
});

export const connect = asyncHandler(async (req: AuthRequest, res: Response) => {
  sendSuccess(res, await github.connect(req.user!.id, req.body.code, req.body.state));
});

export const disconnect = asyncHandler(async (req: AuthRequest, res: Response) => {
  sendSuccess(res, await github.disconnect(req.user!.id));
});

export const repos = asyncHandler(async (req: AuthRequest, res: Response) => {
  sendSuccess(res, { repos: await github.listRepos(req.user!.id) });
});

/* ---- one project ---- */

export const link = asyncHandler(async (req: ProjectRequest, res: Response) => {
  const project = await github.linkRepo(req.user!.id, req.project!.id, req.body.repo);
  sendSuccess(res, { project });
});

export const unlink = asyncHandler(async (req: ProjectRequest, res: Response) => {
  sendSuccess(res, { project: await github.unlinkRepo(req.project!.id) });
});

export const options = asyncHandler(async (req: ProjectRequest, res: Response) => {
  sendSuccess(res, { project: await github.setOptions(req.project!.id, req.body.closeIssues) });
});

export const createIssue = asyncHandler(async (req: ProjectRequest, res: Response) => {
  const task = await github.createIssue(req.user!.id, req.project!, req.body.taskId);
  await logActivity(task.projectId, req.user!.id, `made GitHub issue #${task.githubNumber} for "${task.title}"`);
  sendSuccess(res, { task }, 201);
});

export const data = asyncHandler(async (req: ProjectRequest, res: Response) => {
  const kind = kindSchema.safeParse((req.params as Record<string, string>).kind);
  if (!kind.success) throw NotFound("Unknown GitHub list");
  const items = await github.getRepoData(req.user!.id, req.project!.githubRepo, kind.data);
  sendSuccess(res, { items });
});

export const importTask = asyncHandler(async (req: ProjectRequest, res: Response) => {
  const task = await github.importTask(req.user!.id, req.workspace!.id, req.project!, req.body.number);
  await logActivity(task.projectId, req.user!.id, `created "${task.title}" from GitHub #${req.body.number}`);
  sendSuccess(res, { task }, 201);
});
