import { prisma } from "../../config/prisma";
import { BadRequest } from "../../utils/app-error";
import type { CreateTaskInput, UpdateTaskInput } from "./task.validation";

// All database work for tasks is here.
// Permission checks already happened in task.middleware.ts.

// You can only give a task to someone who is in the same workspace.
const ensureAssigneeIsMember = async (
  workspaceId: string,
  assigneeId: string
) => {
  const member = await prisma.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId: assigneeId } },
  });
  if (!member) {
    throw BadRequest("Assignee must be a member of this workspace");
  }
};

export const createTask = async (
  workspaceId: string,
  createdBy: string,
  input: CreateTaskInput
) => {
  if (input.assigneeId) {
    await ensureAssigneeIsMember(workspaceId, input.assigneeId);
  }

  // status and priority get their default from the database if not sent
  return prisma.task.create({
    data: {
      projectId: input.projectId,
      createdBy,
      title: input.title,
      description: input.description,
      status: input.status,
      priority: input.priority,
      assigneeId: input.assigneeId,
      dueDate: input.dueDate,
    },
  });
};

// All live tasks of one project, newest first.
// The board screen can group them into columns using "status".
export const getProjectTasks = async (projectId: string) => {
  return prisma.task.findMany({
    where: { projectId, deletedAt: null },
    orderBy: { createdAt: "desc" },
  });
};

export const updateTask = async (
  workspaceId: string,
  taskId: string,
  input: UpdateTaskInput
) => {
  // only check when a new person is given, null just means unassign
  if (input.assigneeId) {
    await ensureAssigneeIsMember(workspaceId, input.assigneeId);
  }

  // Prisma skips fields that are undefined and clears fields that are null
  return prisma.task.update({
    where: { id: taskId },
    data: {
      title: input.title,
      description: input.description,
      status: input.status,
      priority: input.priority,
      assigneeId: input.assigneeId,
      dueDate: input.dueDate,
    },
  });
};

// Soft delete: we keep the row and only mark when it was deleted.
export const deleteTask = async (taskId: string) => {
  await prisma.task.update({
    where: { id: taskId },
    data: { deletedAt: new Date() },
  });
  return { id: taskId };
};
