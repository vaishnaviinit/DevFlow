import { Response } from "express";
import * as taskService from "./task.service";
import { asyncHandler } from "../../utils/async-handler";
import { sendSuccess } from "../../utils/response";
import { TaskRequest } from "./task.middleware";

// Controllers stay small: take data from the request, call the service,
// send the answer back. The guard already filled req.workspace and friends.

export const create = asyncHandler(async (req: TaskRequest, res: Response) => {
  const task = await taskService.createTask(
    req.workspace!.id,
    req.user!.id,
    req.body
  );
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
  sendSuccess(res, { task });
});

export const remove = asyncHandler(async (req: TaskRequest, res: Response) => {
  const result = await taskService.deleteTask(req.task!.id);
  sendSuccess(res, result);
});
