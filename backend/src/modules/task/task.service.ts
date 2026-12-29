import type { Task, TaskStatus } from "@prisma/client";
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

// a number above every card in the column
export const topOfColumn = async (projectId: string, status: TaskStatus) => {
  const result = await prisma.task.aggregate({
    where: { projectId, status, deletedAt: null },
    _min: { position: true },
  });
  return (result._min.position ?? 1) - 1;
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
      position: await topOfColumn(input.projectId, input.status ?? "TODO"),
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

// All live tasks of one project, in the order shown on the board.
// The board screen can group them into columns using "status".
export const getProjectTasks = async (projectId: string) => {
  return prisma.task.findMany({
    where: { projectId, deletedAt: null },
    orderBy: [{ position: "asc" }, { createdAt: "desc" }],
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

  // a card that changes column goes to the top of the new one
  const old = input.status
    ? await prisma.task.findUniqueOrThrow({ where: { id: taskId } })
    : null;
  const position =
    old && old.status !== input.status
      ? await topOfColumn(old.projectId, input.status!)
      : undefined;

  // Prisma skips fields that are undefined and clears fields that are null
  return prisma.task.update({
    where: { id: taskId },
    data: {
      title: input.title,
      description: input.description,
      status: input.status,
      position,
      priority: input.priority,
      assigneeId: input.assigneeId,
      dueDate: input.dueDate,
    },
  });
};

// Puts a card into a column, above the card "beforeId" (or at the bottom).
export const moveTask = async (task: Task, status: TaskStatus, beforeId: string | null) => {
  return prisma.$transaction(async (tx) => {
    const column = await tx.task.findMany({
      where: { projectId: task.projectId, status, deletedAt: null, id: { not: task.id } },
      orderBy: [{ position: "asc" }, { createdAt: "desc" }],
      select: { id: true },
    });
    const ids = column.map((t) => t.id);
    const index = beforeId ? ids.indexOf(beforeId) : -1;
    ids.splice(index < 0 ? ids.length : index, 0, task.id);

    // number the whole column again, simple and always correct
    for (const [position, id] of ids.entries()) {
      await tx.task.update({ where: { id }, data: { position, ...(id === task.id ? { status } : {}) } });
    }
    return tx.task.findUniqueOrThrow({ where: { id: task.id } });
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
