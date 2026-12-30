import { z } from "zod";

export const connectSchema = z.object({
  code: z.string().min(1).max(200),
  state: z.string().min(1).max(500),
});

// "owner/name". Strict, because it becomes part of a GitHub address.
export const linkRepoSchema = z.object({
  repo: z
    .string()
    .trim()
    // people often paste the whole address
    .transform((v) => v.replace(/^https:\/\/github\.com\//i, "").replace(/(\.git)?\/*$/, ""))
    .pipe(
      z
        .string()
        .regex(/^[A-Za-z0-9-]{1,39}\/(?!\.\.?$)[A-Za-z0-9_.-]{1,100}$/, "Write it like owner/repository")
    ),
});

export const importTaskSchema = z.object({
  number: z.number().int().positive(),
});

export const createIssueSchema = z.object({ taskId: z.string().min(1).max(60) });
export const optionsSchema = z.object({ closeIssues: z.boolean() });

export const kindSchema = z.enum(["pulls", "issues", "commits"]);
