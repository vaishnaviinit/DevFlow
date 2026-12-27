import { Response } from "express";
import * as chatService from "./chat.service";
import { markChatRead } from "../notification/notification.service";
import { asyncHandler } from "../../utils/async-handler";
import { sendSuccess } from "../../utils/response";
import { WorkspaceRequest } from "../../middleware/authorize.middleware";

export const history = asyncHandler(async (req: WorkspaceRequest, res: Response) => {
  const before = typeof req.query.before === "string" ? req.query.before : undefined;
  sendSuccess(res, await chatService.getMessages(req.workspace!.id, before));
});

export const read = asyncHandler(async (req: WorkspaceRequest, res: Response) => {
  await markChatRead(req.user!.id, req.workspace!.id);
  res.locals.quiet = true; // only you care that you read it
  sendSuccess(res, { read: true });
});
