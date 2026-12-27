import { Response } from "express";
import * as chatService from "./chat.service";
import { asyncHandler } from "../../utils/async-handler";
import { sendSuccess } from "../../utils/response";
import { WorkspaceRequest } from "../../middleware/authorize.middleware";

export const history = asyncHandler(async (req: WorkspaceRequest, res: Response) => {
  const before = typeof req.query.before === "string" ? req.query.before : undefined;
  sendSuccess(res, await chatService.getMessages(req.workspace!.id, before));
});
