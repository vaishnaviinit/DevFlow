import { Response } from "express";
import * as notificationService from "./notification.service";
import { asyncHandler } from "../../utils/async-handler";
import { sendSuccess } from "../../utils/response";
import { AuthRequest } from "../../middleware/auth.middleware";

export const list = asyncHandler(async (req: AuthRequest, res: Response) => {
  const notifications = await notificationService.getNotifications(req.user!.id);
  sendSuccess(res, { notifications });
});

export const unread = asyncHandler(async (req: AuthRequest, res: Response) => {
  sendSuccess(res, await notificationService.getUnreadCounts(req.user!.id));
});

export const read = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { id } = req.params as Record<string, string | undefined>;
  await notificationService.markRead(req.user!.id, id);
  sendSuccess(res, { read: true });
});
