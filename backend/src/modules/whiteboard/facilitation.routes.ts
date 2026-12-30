import { Response, Router } from "express";
import rateLimit from "express-rate-limit";
import type { AuthRequest } from "../../middleware/auth.middleware";
import type { WorkspaceRequest } from "../../middleware/authorize.middleware";
import { validate } from "../../middleware/validate.middleware";
import { asyncHandler } from "../../utils/async-handler";
import { sendSuccess } from "../../utils/response";
import { timerSchema, voteSchema, votingSchema } from "./whiteboard.validation";
import * as facilitation from "./facilitation.service";

// Mounted at /api/workspaces/:id/boards/:boardId/session, after the login and
// membership checks of the board routes.

const writeLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 90,
  keyGenerator: (req) => (req as AuthRequest).user!.id,
  message: { success: false, message: "Too fast, wait a moment" },
});

type Who = Parameters<typeof facilitation.getState>[0];
type Handler = (who: Who, req: WorkspaceRequest) => Promise<object | void>;

const run = (handler: Handler) =>
  asyncHandler(async (req: WorkspaceRequest, res: Response) => {
    res.locals.quiet = true; // only the people on this board need to hear about it
    const who = {
      workspaceId: req.workspace!.id,
      boardId: (req.params as Record<string, string>).boardId,
      userId: req.user!.id,
    };
    sendSuccess(res, (await handler(who, req)) ?? { done: true });
  });

const router = Router({ mergeParams: true });

router.get("/", run((who) => facilitation.getState(who)));
router.put("/timer", writeLimit, validate(timerSchema), run((who, req) => facilitation.setTimer(who, req.body.seconds)));
router.post("/voting", writeLimit, validate(votingSchema), run((who, req) => facilitation.startVoting(who, req.body.votesPerPerson)));
router.post("/voting/end", writeLimit, run((who) => facilitation.endVoting(who)));
router.delete("/voting", writeLimit, run((who) => facilitation.clearVoting(who)));
router.post("/votes", writeLimit, validate(voteSchema), run((who, req) => facilitation.vote(who, req.body.elementId, req.body.delta)));

export default router;
