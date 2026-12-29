import { Response, Router } from "express";
import rateLimit from "express-rate-limit";
import type { AuthRequest } from "../../middleware/auth.middleware";
import type { WorkspaceRequest } from "../../middleware/authorize.middleware";
import { validate } from "../../middleware/validate.middleware";
import { asyncHandler } from "../../utils/async-handler";
import { sendSuccess } from "../../utils/response";
import { commentCreateSchema, commentEditSchema, commentResolveSchema } from "./whiteboard.validation";
import * as comments from "./comment.service";

// Mounted at /api/workspaces/:id/boards/:boardId/comments, after the login
// and membership checks of the board routes.

const writeLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  keyGenerator: (req) => (req as AuthRequest).user!.id,
  message: { success: false, message: "You are commenting too fast, wait a moment" },
});

type Who = Parameters<typeof comments.listComments>[0];
type Handler = (who: Who, req: WorkspaceRequest, params: Record<string, string>) => Promise<object>;

const run = (handler: Handler, status = 200) =>
  asyncHandler(async (req: WorkspaceRequest, res: Response) => {
    // only the people on this board need to hear about it
    res.locals.quiet = true;
    const params = req.params as Record<string, string>;
    const who = {
      workspaceId: req.workspace!.id,
      boardId: params.boardId,
      userId: req.user!.id,
      role: req.membership!.role,
    };
    sendSuccess(res, await handler(who, req, params), status);
  });

const router = Router({ mergeParams: true });

router.get("/", run(async (who) => ({ comments: await comments.listComments(who) })));
router.post("/", writeLimit, validate(commentCreateSchema), run(async (who, req) => ({
  comment: await comments.addComment(who, req.body),
}), 201));
router.patch("/:commentId", writeLimit, validate(commentEditSchema), run(async (who, req, p) => ({
  comment: await comments.editComment(who, p.commentId, req.body.body),
})));
router.put("/:commentId/resolved", validate(commentResolveSchema), run(async (who, req, p) => ({
  comment: await comments.resolveThread(who, p.commentId, req.body.resolved),
})));
router.delete("/:commentId", run(async (who, _req, p) => comments.deleteComment(who, p.commentId)));

export default router;
