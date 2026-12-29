import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware";
import { validate } from "../../middleware/validate.middleware";
import { authorizeProjectScope, authorizeTask } from "./task.middleware";
import { createTaskSchema, updateTaskSchema, moveTaskSchema } from "./task.validation";
import * as task from "./task.controller";

const router = Router();

// you must be logged in for every task route
router.use(authenticate);

// Any workspace member can create, read and update tasks, because moving
// cards on the board is everyday work. Only OWNER and ADMIN can delete.
router.post("/", validate(createTaskSchema), authorizeProjectScope(), task.create);

// GET /tasks?projectId=...
router.get("/", authorizeProjectScope(), task.list);

router.get("/:id", authorizeTask(), task.getById);
router.post("/:id/move", authorizeTask(), validate(moveTaskSchema), task.move);
router.patch("/:id", authorizeTask(), validate(updateTaskSchema), task.update);
router.delete("/:id", authorizeTask("OWNER", "ADMIN"), task.remove);

export default router;
