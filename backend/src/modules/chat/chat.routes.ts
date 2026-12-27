import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware";
import { authorize } from "../../middleware/authorize.middleware";
import * as chat from "./chat.controller";

// Mounted at /api/workspaces/:id/messages
// Only the history is a normal request. Sending, editing and typing go over
// the socket (see chat.socket.ts).
const router = Router({ mergeParams: true });

router.get("/", authenticate, authorize(), chat.history);
router.post("/read", authenticate, authorize(), chat.read);

export default router;
