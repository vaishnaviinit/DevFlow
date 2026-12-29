import { Response, Router } from "express";
import { z } from "zod";
import { authenticate, AuthRequest } from "../../middleware/auth.middleware";
import { validate } from "../../middleware/validate.middleware";
import { asyncHandler } from "../../utils/async-handler";
import { Unauthorized } from "../../utils/app-error";
import { sendSuccess } from "../../utils/response";
import * as push from "./push.service";

// Mounted at /api/push

const endpoint = z.string().url().max(1000);
const key = z.string().regex(/^[A-Za-z0-9_-]+={0,2}$/).max(200);
const subscribeSchema = z.object({ endpoint, keys: z.object({ p256dh: key, auth: key }) });
const endpointSchema = z.object({ endpoint });

const session = (req: AuthRequest) => {
  if (!req.user!.sessionId) throw Unauthorized("Please log in again");
  return req.user!.sessionId;
};

const run = (handler: (req: AuthRequest) => unknown) =>
  asyncHandler(async (req: AuthRequest, res: Response) => {
    sendSuccess(res, await handler(req));
  });

const router = Router();
router.use(authenticate);

router.get("/key", run(() => push.getPublicKey()));
router.post("/status", validate(endpointSchema), run((req) => push.hasSubscription(session(req), req.body.endpoint)));
router.put("/subscription", validate(subscribeSchema), run((req) => push.subscribe(req.user!.id, session(req), req.body)));
router.delete("/subscription", validate(endpointSchema), run((req) => push.unsubscribe(req.user!.id, req.body.endpoint)));

export default router;
