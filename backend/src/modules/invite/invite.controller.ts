import { Response } from "express";
import * as inviteService from "./invite.service";
import { notifyWorkspace } from "../../realtime/socket";
import { asyncHandler } from "../../utils/async-handler";
import { sendSuccess } from "../../utils/response";
import { AuthRequest } from "../../middleware/auth.middleware";
import { WorkspaceRequest } from "../../middleware/authorize.middleware";

const param = (req: AuthRequest, name: string) =>
  (req.params as Record<string, string>)[name];

/* ---- for owners and admins of a workspace ---- */

export const create = asyncHandler(async (req: WorkspaceRequest, res: Response) => {
  const result = await inviteService.createInvite(
    req.workspace!.id,
    req.user!.id,
    req.membership!.role,
    req.body
  );
  sendSuccess(res, result, 201);
});

export const list = asyncHandler(async (req: WorkspaceRequest, res: Response) => {
  const invites = await inviteService.getActiveInvites(req.workspace!.id);
  sendSuccess(res, { invites });
});

export const revoke = asyncHandler(async (req: WorkspaceRequest, res: Response) => {
  const result = await inviteService.revokeInvite(req.workspace!.id, param(req, "inviteId"));
  sendSuccess(res, result);
});

/* ---- for the person who has the code ---- */

export const preview = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await inviteService.previewInvite(param(req, "code"), req.user!.id);
  sendSuccess(res, result);
});

export const accept = asyncHandler(async (req: AuthRequest, res: Response) => {
  const result = await inviteService.acceptInvite(param(req, "code"), req.user!.id);
  sendSuccess(res, result);
  notifyWorkspace(result.workspace.id).catch((error) =>
    console.error("Could not send live update:", error)
  );
});
