import { Response, Router } from "express";
import rateLimit from "express-rate-limit";
import { authenticate, AuthRequest } from "../../middleware/auth.middleware";
import { authorize, WorkspaceRequest } from "../../middleware/authorize.middleware";
import { validate } from "../../middleware/validate.middleware";
import { asyncHandler } from "../../utils/async-handler";
import { sendSuccess } from "../../utils/response";
import { directEditSchema, directSendSchema } from "./direct.validation";
import * as direct from "./direct.service";

// Mounted at /api/workspaces/:id/direct

const sendLimit = rateLimit({
  windowMs: 10 * 1000,
  max: 10,
  keyGenerator: (req) => (req as AuthRequest).user!.id,
  message: { success: false, message: "You are sending too fast, wait a moment" },
});

// every handler gets the workspace, me, and the ids from the address
type Handler = (req: WorkspaceRequest, workspaceId: string, me: string, params: Record<string, string>) => Promise<object>;

const run = (handler: Handler, status = 200) =>
  asyncHandler(async (req: WorkspaceRequest, res: Response) => {
    // private: the rest of the workspace must not even hear that something happened
    res.locals.quiet = true;
    const data = await handler(req, req.workspace!.id, req.user!.id, req.params as Record<string, string>);
    sendSuccess(res, data, status);
  });

const router = Router({ mergeParams: true });
router.use(authenticate, authorize());

router.get("/", run(async (_req, ws, me) => ({ conversations: await direct.listConversations(ws, me) })));
router.get("/:userId", run(async (req, ws, me, p) =>
  direct.getMessages(ws, me, p.userId, typeof req.query.before === "string" ? req.query.before : undefined)
));
router.post("/:userId", sendLimit, validate(directSendSchema), run(async (req, ws, me, p) => ({
  message: await direct.sendMessage(ws, me, p.userId, req.body),
}), 201));
router.post("/:userId/read", run(async (_req, ws, me, p) => direct.markRead(ws, me, p.userId)));
router.patch("/messages/:messageId", validate(directEditSchema), run(async (req, ws, me, p) => ({
  message: await direct.editMessage(ws, me, p.messageId, req.body.body),
})));
router.delete("/messages/:messageId", run(async (_req, ws, me, p) => ({
  message: await direct.deleteMessage(ws, me, p.messageId),
})));

export default router;
