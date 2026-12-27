"use client";

import { dueInfo } from "@/lib/task-status";
import type { Member, Task, TaskPriority } from "@/lib/types";

// Search box and filters above the board. All tasks are already loaded,
// so we filter them here and nothing is asked from the server.

export interface Filters {
  text: string;
  assignee: string; // "" = anyone, "none" = nobody, or a user id
  priority: "" | TaskPriority;
  due: "" | "late" | "week" | "none";
}

export const noFilters: Filters = { text: "", assignee: "", priority: "", due: "" };

const inSevenDays = () => {
  const date = new Date();
  date.setDate(date.getDate() + 7);
  return date.toLocaleDateString("en-CA"); // 2026-12-31
};

const matchesDue = (task: Task, due: Filters["due"]) => {
  if (!due) return true;
  if (due === "none") return !task.dueDate;
  // "overdue" and "this week" are only about unfinished work
  if (!task.dueDate || task.status === "DONE") return false;
  const { isLate } = dueInfo(task.dueDate);
  if (due === "late") return isLate;
  return !isLate && task.dueDate.slice(0, 10) <= inSevenDays();
};

// a task is shown only if it passes every filter
export const matches = (task: Task, filters: Filters) => {
  const text = filters.text.trim().toLowerCase();
  const assignee = filters.assignee === "none" ? null : filters.assignee;
  return (
    (!text || `${task.title} ${task.description ?? ""}`.toLowerCase().includes(text)) &&
    (!filters.assignee || task.assigneeId === assignee) &&
    (!filters.priority || task.priority === filters.priority) &&
    matchesDue(task, filters.due)
  );
};

const box = "rounded-xl border border-line bg-card px-3 py-2 text-sm focus:border-forest";

export function FilterBar({
  filters,
  onChange,
  members,
  myId,
  shown,
  total,
}: {
  filters: Filters;
  onChange: (filters: Filters) => void;
  members: Member[];
  myId: string;
  shown: number;
  total: number;
}) {
  const set = (changes: Partial<Filters>) => onChange({ ...filters, ...changes });
  const isFiltering = Object.values(filters).some(Boolean);

  return (
    <div className="mb-5 flex flex-wrap items-center gap-2">
      <input
        type="search"
        value={filters.text}
        onChange={(e) => set({ text: e.target.value })}
        placeholder="Search tasks..."
        aria-label="Search tasks"
        className={`${box} w-full sm:w-64`}
      />
      <select value={filters.assignee} onChange={(e) => set({ assignee: e.target.value })} aria-label="Filter by person" className={box}>
        <option value="">Anyone</option>
        <option value={myId}>Only me</option>
        <option value="none">Not assigned</option>
        {members
          .filter((m) => m.user.id !== myId)
          .map((m) => (
            <option key={m.user.id} value={m.user.id}>{m.user.name}</option>
          ))}
      </select>
      <select value={filters.priority} onChange={(e) => set({ priority: e.target.value as Filters["priority"] })} aria-label="Filter by priority" className={box}>
        <option value="">Any priority</option>
        <option value="HIGH">High</option>
        <option value="MEDIUM">Medium</option>
        <option value="LOW">Low</option>
      </select>
      <select value={filters.due} onChange={(e) => set({ due: e.target.value as Filters["due"] })} aria-label="Filter by due date" className={box}>
        <option value="">Any due date</option>
        <option value="late">Overdue</option>
        <option value="week">Due in 7 days</option>
        <option value="none">No due date</option>
      </select>

      {isFiltering && (
        <p role="status" className="text-sm text-muted">
          Showing {shown} of {total}.{" "}
          <button onClick={() => onChange(noFilters)} className="cursor-pointer font-semibold text-forest hover:underline">
            Clear filters
          </button>
        </p>
      )}
    </div>
  );
}
