import { Response } from "express";
import * as webhook from "./webhook.service";
import { asyncHandler } from "../../utils/async-handler";
import { sendSuccess } from "../../utils/response";
import { ProjectRequest } from "../project/project.middleware";

// Turning automatic updates on and off (owners and admins).

export const status = asyncHandler(async (req: ProjectRequest, res: Response) => {
  sendSuccess(res, await webhook.getStatus(req.project!.id));
});

export const create = asyncHandler(async (req: ProjectRequest, res: Response) => {
  sendSuccess(res, await webhook.createWebhook(req.project!.id, req.project!.githubRepo), 201);
});

export const remove = asyncHandler(async (req: ProjectRequest, res: Response) => {
  sendSuccess(res, await webhook.removeWebhook(req.project!.id));
});
