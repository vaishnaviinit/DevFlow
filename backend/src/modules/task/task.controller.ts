import { Response } from "express";
import * as taskService from "./task.service";
import { logActivity } from "../activity/activity.service";
import { logTaskChange } from "./task.activity";
import { taskDoneChanged } from "../github/github.service";
import { asyncHandler } from "../../utils/async-handler";
import { sendSuccess } from "../../utils/response";
import { TaskRequest } from "./task.middleware";
import {
  notifyTaskAssigned,
  removeNotifications,
} from "../notification/notification.service";

// a failed notification must never make the task request fail
const quietly = (work: Promise<unknown>) =>
  work.catch((error) => console.error("Could not update notifications:", error));

// keeps a linked GitHub issue open or closed to match the board
const followOnGithub = (userId: string, before: { status: string }, after: { id: string; status: string }) => {
  if ((before.status === "DONE") !== (after.status === "DONE")) taskDoneChanged(userId, after.id);
};

// Controllers stay small: take data from the request, call the service,
// send the answer back. The guard already filled req.workspace and friends.

export const create = asyncHandler(async (req: TaskRequest, res: Response) => {
  const task = await taskService.createTask(
    req.workspace!.id,
    req.user!.id,
    req.body
  );
  await quietly(notifyTaskAssigned(req.user!.id, req.workspace!.id, task));
  await logActivity(task.projectId, req.user!.id, `created "${task.title}"`);
  sendSuccess(res, { task }, 201);
});

export const list = asyncHandler(async (req: TaskRequest, res: Response) => {
  const tasks = await taskService.getProjectTasks(req.projectId!);
  sendSuccess(res, { tasks });
});

export const getById = asyncHandler(async (req: TaskRequest, res: Response) => {
  // the guard already loaded it, no need to fetch again
  sendSuccess(res, { task: req.task });
});

export const update = asyncHandler(async (req: TaskRequest, res: Response) => {
  const task = await taskService.updateTask(
    req.workspace!.id,
    req.task!.id,
    req.body
  );
  // only when it moved to a different person
  if (task.assigneeId !== req.task!.assigneeId) {
    await quietly(notifyTaskAssigned(req.user!.id, req.workspace!.id, task));
  }
  await logTaskChange(req.user!.id, req.task!, task);
  followOnGithub(req.user!.id, req.task!, task);
  sendSuccess(res, { task });
});

export const move = asyncHandler(async (req: TaskRequest, res: Response) => {
  const task = await taskService.moveTask(req.task!, req.body.status, req.body.beforeId);
  // only a change of column is news, not the order inside one
  await logTaskChange(req.user!.id, req.task!, task);
  followOnGithub(req.user!.id, req.task!, task);
  sendSuccess(res, { task });
});

export const remove = asyncHandler(async (req: TaskRequest, res: Response) => {
  const result = await taskService.deleteTask(req.task!.id);
  await quietly(removeNotifications({ taskId: req.task!.id }));
  await logActivity(req.task!.projectId, req.user!.id, `deleted "${req.task!.title}"`);
  sendSuccess(res, result);
});
