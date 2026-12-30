import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware";
import { authorize } from "../../middleware/authorize.middleware";
import { validate } from "../../middleware/validate.middleware";
import { boardAccessSchema, boardTitleSchema } from "./whiteboard.validation";
import * as board from "./whiteboard.controller";
import commentRoutes from "./comment.routes";
import facilitationRoutes from "./facilitation.routes";

// Mounted at /api/workspaces/:id/boards
// Drawing itself happens over the socket (whiteboard.socket.ts).
const router = Router({ mergeParams: true });

router.use(authenticate, authorize());
router.use("/:boardId/comments", commentRoutes);
router.use("/:boardId/session", facilitationRoutes);
router.get("/", board.list);
router.post("/", validate(boardTitleSchema), board.create);
router.patch("/:boardId", validate(boardTitleSchema), board.rename);
router.put("/:boardId/access", validate(boardAccessSchema), board.access);
router.delete("/:boardId", board.remove);

export default router;
