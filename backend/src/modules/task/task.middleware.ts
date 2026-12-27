import { Response, NextFunction } from "express";
import { WorkspaceRole, Task } from "@prisma/client";
import { asyncHandler } from "../../utils/async-handler";
import { Forbidden, NotFound, BadRequest } from "../../utils/app-error";
import { loadMembership } from "../workspace/workspace.service";
import { prisma } from "../../config/prisma";
import { WorkspaceRequest } from "../../middleware/authorize.middleware";

// A task does not know its workspace directly. We find it like this:
//   task -> project -> workspace -> is this user a member?
// Both guards below do that before the controller runs.

export interface TaskRequest extends WorkspaceRequest {
  projectId?: string;
  task?: Task;
}

// Checks that the project is alive and the user belongs to its workspace.
// If roles are passed, the user must have one of them.
const checkProjectAccess = async (
  req: TaskRequest,
  projectId: string,
  allowed: WorkspaceRole[]
): Promise<void> => {
  const project = await prisma.project.findFirst({
    where: { id: projectId, deletedAt: null },
  });
  if (!project) {
    throw NotFound("Project not found");
  }

  // this also throws if the workspace is deleted or the user is not a member
  const { workspace, membership } = await loadMembership(
    project.workspaceId,
    req.user!.id
  );
  if (allowed.length > 0 && !allowed.includes(membership.role)) {
    throw Forbidden("You do not have permission to perform this action");
  }

  req.projectId = project.id;
  req.workspace = workspace;
  req.membership = membership;
};

// For create and list, where the projectId comes in the body or the query.
export const authorizeProjectScope = (...allowed: WorkspaceRole[]) =>
  asyncHandler(async (req: TaskRequest, _res: Response, next: NextFunction) => {
    const projectId = req.body?.projectId ?? req.query?.projectId;

    // ?projectId=a&projectId=b gives an array, so make sure it is one string
    if (typeof projectId !== "string" || !projectId) {
      throw BadRequest("projectId is required");
    }

    await checkProjectAccess(req, projectId, allowed);
    next();
  });

// For /tasks/:id routes. Loads the task first, then checks its project.
export const authorizeTask = (...allowed: WorkspaceRole[]) =>
  asyncHandler(async (req: TaskRequest, _res: Response, next: NextFunction) => {
    const taskId = (req.params as Record<string, string>).id;
    const task = await prisma.task.findFirst({
      where: { id: taskId, deletedAt: null },
    });
    if (!task) {
      throw NotFound("Task not found");
    }

    await checkProjectAccess(req, task.projectId, allowed);
    req.task = task;
    next();
  });
