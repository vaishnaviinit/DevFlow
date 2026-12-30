import { Response } from "express";
import * as chatService from "./chat.service";
import { accessChat } from "./channel.service";
import { markChatRead } from "../notification/notification.service";
import { asyncHandler } from "../../utils/async-handler";
import { sendSuccess } from "../../utils/response";
import { WorkspaceRequest } from "../../middleware/authorize.middleware";

// ?channel=<id>, without it the General chat is meant
const channelOf = (req: WorkspaceRequest) =>
  typeof req.query.channel === "string" && req.query.channel ? req.query.channel : null;

export const history = asyncHandler(async (req: WorkspaceRequest, res: Response) => {
  const before = typeof req.query.before === "string" ? req.query.before : undefined;
  const channelId = channelOf(req);
  sendSuccess(res, await chatService.getMessages(req.workspace!.id, req.user!.id, channelId, before));
});

export const read = asyncHandler(async (req: WorkspaceRequest, res: Response) => {
  const channelId = channelOf(req);
  await accessChat(req.workspace!.id, req.user!.id, channelId);
  await markChatRead(req.user!.id, req.workspace!.id, channelId);
  res.locals.quiet = true; // only you care that you read it
  sendSuccess(res, { read: true });
});
