import { Response } from "express";
import * as taskService from "./task.service";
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

// Controllers stay small: take data from the request, call the service,
// send the answer back. The guard already filled req.workspace and friends.

export const create = asyncHandler(async (req: TaskRequest, res: Response) => {
  const task = await taskService.createTask(
    req.workspace!.id,
    req.user!.id,
    req.body
  );
  await quietly(notifyTaskAssigned(req.user!.id, req.workspace!.id, task));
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
  sendSuccess(res, { task });
});

export const remove = asyncHandler(async (req: TaskRequest, res: Response) => {
  const result = await taskService.deleteTask(req.task!.id);
  await quietly(removeNotifications({ taskId: req.task!.id }));
  sendSuccess(res, result);
});
