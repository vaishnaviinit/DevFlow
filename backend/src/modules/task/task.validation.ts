import { z } from "zod";

// These schemas check the request body before it reaches our code.
// The types at the bottom are made from the schemas, so both always match.

export const taskStatusSchema = z.enum(["TODO", "IN_PROGRESS", "REVIEW", "DONE"]);

export const taskPrioritySchema = z.enum(["LOW", "MEDIUM", "HIGH"]);

// Accepts "2026-12-31" or a full time like "2026-12-31T18:00:00Z".
// Prisma wants a Date object, so we convert the string after checking it.
const dueDateSchema = z
  .union([z.iso.date(), z.iso.datetime({ offset: true })], {
    error: "dueDate must look like 2026-12-31 or 2026-12-31T18:00:00Z",
  })
  .transform((value) => new Date(value));

export const createTaskSchema = z.object({
  projectId: z.string().min(1, "projectId is required"),
  title: z.string().trim().min(2, "Title must be at least 2 characters").max(200),
  description: z.string().trim().max(5000).optional(),
  status: taskStatusSchema.optional(),
  priority: taskPrioritySchema.optional(),
  assigneeId: z.string().min(1).optional(),
  dueDate: dueDateSchema.optional(),
});

// For update, everything is optional.
// Sending null means "clear it", for example to unassign someone.
// Leaving a field out means "do not touch it".
export const updateTaskSchema = z
  .object({
    title: z.string().trim().min(2, "Title must be at least 2 characters").max(200).optional(),
    description: z.string().trim().max(5000).nullable().optional(),
    status: taskStatusSchema.optional(),
    priority: taskPrioritySchema.optional(),
    assigneeId: z.string().min(1).nullable().optional(),
    dueDate: dueDateSchema.nullable().optional(),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: "Provide at least one field to update",
  });

export const moveTaskSchema = z.object({
  status: taskStatusSchema,
  beforeId: z.string().min(1).nullable().default(null), // null = bottom
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
