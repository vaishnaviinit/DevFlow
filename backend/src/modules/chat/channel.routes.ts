import { Response, Router } from "express";
import rateLimit from "express-rate-limit";
import { authenticate, AuthRequest } from "../../middleware/auth.middleware";
import { authorize, WorkspaceRequest } from "../../middleware/authorize.middleware";
import { validate } from "../../middleware/validate.middleware";
import { asyncHandler } from "../../utils/async-handler";
import { sendSuccess } from "../../utils/response";
import { addMembersSchema, channelSchema, renameChannelSchema } from "./chat.validation";
import * as channels from "./channel.service";

// Mounted at /api/workspaces/:id/channels
// After a change the members get the usual "something changed" signal, and
// their screens load the channel list again.

const createLimit = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 20,
  keyGenerator: (req) => (req as AuthRequest).user!.id,
  message: { success: false, message: "Too many new channels, try again later" },
});

type Handler = (req: WorkspaceRequest, workspaceId: string, me: string, params: Record<string, string>) => Promise<object | void>;

const run = (handler: Handler, status = 200) =>
  asyncHandler(async (req: WorkspaceRequest, res: Response) => {
    const data = await handler(req, req.workspace!.id, req.user!.id, req.params as Record<string, string>);
    sendSuccess(res, data ?? { done: true }, status);
  });

const router = Router({ mergeParams: true });
router.use(authenticate, authorize());

router.get("/", run(async (req, ws, me) => channels.listChannels(ws, me, req.membership!.joinedAt)));
router.post("/", createLimit, validate(channelSchema), run(async (req, ws, me) => ({
  channel: await channels.createChannel(ws, me, req.body),
}), 201));
router.patch("/:channelId", validate(renameChannelSchema), run(async (req, ws, me, p) =>
  channels.renameChannel(ws, me, p.channelId, req.body.name)
));
router.delete("/:channelId", run(async (_req, ws, me, p) => channels.deleteChannel(ws, me, p.channelId)));
router.post("/:channelId/members", validate(addMembersSchema), run(async (req, ws, me, p) =>
  channels.addMembers(ws, me, p.channelId, req.body.userIds)
));
router.delete("/:channelId/members/:userId", run(async (_req, ws, me, p) =>
  channels.removeMember(ws, me, p.channelId, p.userId)
));

export default router;
