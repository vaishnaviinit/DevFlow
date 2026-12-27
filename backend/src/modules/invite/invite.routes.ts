import { Router } from "express";
import rateLimit from "express-rate-limit";
import { authenticate } from "../../middleware/auth.middleware";
import { authorize } from "../../middleware/authorize.middleware";
import { validate } from "../../middleware/validate.middleware";
import { createInviteSchema } from "./invite.validation";
import * as invite from "./invite.controller";

// Mounted at /api/workspaces/:id/invites
// mergeParams lets authorize() see the workspace ":id" from that path.
export const workspaceInviteRoutes = Router({ mergeParams: true });

workspaceInviteRoutes.use(authenticate, authorize("OWNER", "ADMIN"));
workspaceInviteRoutes.post("/", validate(createInviteSchema), invite.create);
workspaceInviteRoutes.get("/", invite.list);
workspaceInviteRoutes.delete("/:inviteId", invite.revoke);

// Mounted at /api/invites, used by the person who was invited.
export const inviteRoutes = Router();

// stops someone from trying thousands of codes
inviteRoutes.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 50,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: "Too many requests, try again later" },
  })
);
inviteRoutes.use(authenticate);
inviteRoutes.get("/:code", invite.preview);
inviteRoutes.post("/:code/accept", invite.accept);
