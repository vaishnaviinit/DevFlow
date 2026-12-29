import type { Task } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { logActivity } from "../activity/activity.service";

const columns = { TODO: "To do", IN_PROGRESS: "In progress", REVIEW: "Review", DONE: "Done" };

// Writes down what changed in a task, in words.
export const logTaskChange = async (actorId: string, before: Task, after: Task) => {
  const name = `"${after.title}"`;
  const changes: string[] = [];

  if (before.status !== after.status) changes.push(`moved ${name} to ${columns[after.status]}`);
  if (before.assigneeId !== after.assigneeId) {
    const person = after.assigneeId
      ? await prisma.user.findUnique({ where: { id: after.assigneeId }, select: { name: true } })
      : null;
    changes.push(person ? `assigned ${name} to ${person.name}` : `unassigned ${name}`);
  }
  const edited =
    before.title !== after.title ||
    before.description !== after.description ||
    before.priority !== after.priority ||
    before.dueDate?.getTime() !== after.dueDate?.getTime();
  if (edited) changes.push(`edited ${name}`);

  for (const text of changes) await logActivity(after.projectId, actorId, text);
};
