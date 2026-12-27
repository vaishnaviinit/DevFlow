import type { TaskPriority, TaskStatus } from "./types";

// The four columns of the board, used on the dashboard too.
export const statuses: { key: TaskStatus; label: string; color: string }[] = [
  { key: "TODO", label: "To do", color: "bg-honey" },
  { key: "IN_PROGRESS", label: "In progress", color: "bg-clay" },
  { key: "REVIEW", label: "In review", color: "bg-teal" },
  { key: "DONE", label: "Done", color: "bg-forest" },
];

export const priorityStyle: Record<TaskPriority, string> = {
  HIGH: "bg-clay/15 text-clay",
  MEDIUM: "bg-honey/20 text-ink",
  LOW: "bg-moss/20 text-forest-dark",
};

const today = () => new Date().toLocaleDateString("en-CA"); // 2026-12-31

// "31 Dec", and whether the date is already in the past
export const dueInfo = (dueDate: string) => {
  const day = dueDate.slice(0, 10);
  const label = new Date(day).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  return { label, isLate: day < today() };
};
