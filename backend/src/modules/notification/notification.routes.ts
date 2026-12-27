import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware";
import * as notification from "./notification.controller";

const router = Router();

// every query is limited to the logged in user, so nothing else is needed
router.use(authenticate);

router.get("/", notification.list);
router.get("/unread", notification.unread);
router.post("/read-all", notification.read);
router.post("/:id/read", notification.read);

export default router;
