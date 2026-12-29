import express, { Request, Response, Router } from "express";
import rateLimit from "express-rate-limit";
import { asyncHandler } from "../../utils/async-handler";
import { sendSuccess } from "../../utils/response";
import { receive } from "./webhook.service";

// Mounted at /api/webhooks. Called by GitHub, not by our website, so there is
// no login here. The signature proves who is calling.

const limit = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  message: { success: false, message: "Too many requests" },
});

const router = Router();

router.post(
  "/github/:projectId",
  limit,
  // keep the raw bytes, the signature is made from them
  express.raw({ type: () => true, limit: "5mb" }),
  asyncHandler(async (req: Request, res: Response) => {
    const result = await receive(String(req.params.projectId), {
      body: Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0),
      signature: req.get("x-hub-signature-256") ?? "",
      event: req.get("x-github-event") ?? "",
      delivery: req.get("x-github-delivery") ?? "",
    });
    sendSuccess(res, result);
  })
);

export default router;
