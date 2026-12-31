"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api, ApiError } from "@/lib/api";
import { useLiveUpdates } from "@/lib/realtime";
import { dueInfo, priorityStyle, statuses } from "@/lib/task-status";
import type { Member, Project, Role, Task, TaskStatus, User } from "@/lib/types";
import { AppNav } from "../app-nav";
import { Avatar, Button, ErrorNote } from "../ui";
import { TaskDialog } from "./task-dialog";
import { ProjectSettings } from "./project-settings";
import { FilterBar, matches, noFilters } from "./filters";
import { ActivityDialog } from "./activity-dialog";
import { toast } from "@/components/toast";

// The task board of one project: four columns, and cards you can drag.

interface Data {
  project: Project;
  role: Role;
  members: Member[];
  tasks: Task[];
}

const loadBoard = async (projectId: string): Promise<Data> => {
  const { project } = await api<{ project: Project }>(`/projects/${projectId}`);
  const [{ workspace }, { members }, { tasks }] = await Promise.all([
    api<{ workspace: { role: Role } }>(`/workspaces/${project.workspaceId}`),
    api<{ members: Member[] }>(`/workspaces/${project.workspaceId}/members`),
    api<{ tasks: Task[] }>(`/tasks?projectId=${projectId}`),
  ]);
  return { project, role: workspace.role, members, tasks };
};

// which popup is open: a new task in some column, or editing one task
type Open = { task?: Task; status: TaskStatus } | null;

export function Board({ projectId, user }: { projectId: string; user: User }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<Open>(null);
  const [editing, setEditing] = useState(false);
  const [showActivity, setShowActivity] = useState(false);
  const [overColumn, setOverColumn] = useState<TaskStatus | null>(null);

  const [filters, setFilters] = useState(noFilters);

  // each load gets a number, so a slow old answer cannot replace a newer one
  const latestLoad = useRef(0);
  const load = () => {
    const mine = ++latestLoad.current;
    loadBoard(projectId)
      .then((result) => mine === latestLoad.current && setData(result))
      .catch((err: ApiError) => {
        if (mine !== latestLoad.current) return;
        // the project was deleted, or we were removed from the workspace
        if (err.status === 403 || err.status === 404) setData(null);
        setError(err.message);
      });
  };

  useEffect(load, [projectId]);

  // a teammate changed something, load the board again
  useLiveUpdates((workspaceId) => {
    if (!workspaceId || !data || workspaceId === data.project.workspaceId) load();
  });

  // change the list of tasks, always starting from the newest one
  const setTasks = (change: (tasks: Task[]) => Task[]) =>
    setData((old) => old && { ...old, tasks: change(old.tasks) });

  // Move the card on screen first so it feels quick,
  // and load the board again if the server says no.
  const move = async (taskId: string, status: TaskStatus, beforeId: string | null = null) => {
    const task = data?.tasks.find((t) => t.id === taskId);
    if (!task || beforeId === taskId) return;
    setError("");
    setTasks((tasks) => {
      const rest = tasks.filter((t) => t.id !== taskId);
      const at = beforeId ? rest.findIndex((t) => t.id === beforeId) : -1;
      rest.splice(at < 0 ? rest.length : at, 0, { ...task, status });
      return rest;
    });
    try {
      await api(`/tasks/${taskId}/move`, { method: "POST", body: { status, beforeId } });
    } catch (err) {
      toast.error(`Could not move the task: ${(err as ApiError).message}`);
      load();
    }
  };

  // the first card whose middle is below the mouse: we drop above it
  const cardBelow = (column: HTMLElement, y: number) =>
    [...column.querySelectorAll<HTMLElement>("[data-task]")].find((card) => {
      const box = card.getBoundingClientRect();
      return y < box.top + box.height / 2;
    })?.dataset.task ?? null;

  const personOf = (userId: string | null) => data?.members.find((m) => m.user.id === userId)?.user;

  return (
    <div className="min-h-screen">
      <AppNav />

      <main className="p-5 sm:p-8">
        {error && <div className="mb-4"><ErrorNote>{error}</ErrorNote></div>}
        {!data && !error && <p className="text-muted">Loading the board...</p>}

        {data && (
          <>
            <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="flex items-center gap-3 font-display text-3xl font-semibold">
                  <span className="h-4 w-4 rounded-full" style={{ backgroundColor: data.project.color ?? "#1f6b47" }} />
                  {data.project.title}
                </h1>
                <p className="mt-1 text-muted">
                  {data.tasks.filter((t) => t.status === "DONE").length} of {data.tasks.length} tasks done. Drag a card to move or reorder it.
                </p>
              </div>
              <div className="flex gap-2">
                {data.role !== "MEMBER" && (
                  <Button variant="soft" onClick={() => setEditing(true)}>Project settings</Button>
                )}
                <Link href={`/dashboard/projects/${projectId}/github`} className="rounded-xl border border-line bg-card px-4 py-2.5 text-sm font-semibold hover:border-forest/50">
                  GitHub
                </Link>
                <Button variant="soft" onClick={() => setShowActivity(true)}>Activity</Button>
                <Button onClick={() => setOpen({ status: "TODO" })}>Add task</Button>
              </div>
            </header>

            <FilterBar
              filters={filters}
              onChange={setFilters}
              members={data.members}
              myId={user.id}
              shown={data.tasks.filter((t) => matches(t, filters)).length}
              total={data.tasks.length}
            />

            <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {statuses.map((column) => {
                const cards = data.tasks.filter((t) => t.status === column.key && matches(t, filters));
                return (
                  <section
                    key={column.key}
                    aria-label={column.label}
                    onDragOver={(e) => {
                      e.preventDefault(); // without this the browser will not allow a drop
                      setOverColumn(column.key);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      setOverColumn(null);
                      move(e.dataTransfer.getData("text/plain"), column.key, cardBelow(e.currentTarget, e.clientY));
                    }}
                    className={`min-h-48 rounded-2xl border p-3 transition ${overColumn === column.key ? "border-forest bg-forest/10" : "border-line bg-line/40"}`}
                  >
                    <h2 className="mb-3 flex items-center gap-2 px-1 text-sm font-bold">
                      <span className={`h-2.5 w-2.5 rounded-full ${column.color}`} />
                      {column.label}
                      <span className="ml-auto text-muted">{cards.length}</span>
                    </h2>

                    <ul className="space-y-3">
                      {cards.map((task) => (
                        <Card
                          key={task.id}
                          task={task}
                          assignee={personOf(task.assigneeId)}
                          onOpen={() => setOpen({ task, status: task.status })}
                          onMove={(status) => status !== task.status && move(task.id, status)}
                          onDragEnd={() => setOverColumn(null)}
                        />
                      ))}
                    </ul>

                    <button
                      onClick={() => setOpen({ status: column.key })}
                      className="mt-3 w-full cursor-pointer rounded-xl py-2 text-sm font-semibold text-muted hover:bg-card hover:text-forest"
                    >
                      + Add task
                    </button>
                  </section>
                );
              })}
            </div>

            {showActivity && <ActivityDialog projectId={projectId} onClose={() => setShowActivity(false)} />}

            {editing && (
              <ProjectSettings
                project={data.project}
                onClose={() => setEditing(false)}
                onSaved={(project) => {
                  setData({ ...data, project });
                  setEditing(false);
                }}
              />
            )}

            {open && (
              <TaskDialog
                projectId={projectId}
                repo={data.project.githubRepo}
                task={open.task}
                startStatus={open.status}
                members={data.members}
                myId={user.id}
                canDelete={data.role !== "MEMBER"}
                onClose={() => setOpen(null)}
                onSaved={(saved) => {
                  setTasks((tasks) =>
                    open.task ? tasks.map((t) => (t.id === saved.id ? saved : t)) : [saved, ...tasks]
                  );
                  setOpen(null);
                }}
                onDeleted={(id) => {
                  setTasks((tasks) => tasks.filter((t) => t.id !== id));
                  setOpen(null);
                }}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}

function Card({
  task,
  assignee,
  onOpen,
  onMove,
  onDragEnd,
}: {
  task: Task;
  assignee?: User;
  onOpen: () => void;
  onMove: (status: TaskStatus) => void;
  onDragEnd: () => void;
}) {
  const due = task.dueDate ? dueInfo(task.dueDate) : null;
  const isLate = due?.isLate && task.status !== "DONE";

  return (
    <li
      data-task={task.id}
      draggable
      onDragStart={(e) => e.dataTransfer.setData("text/plain", task.id)}
      onDragEnd={onDragEnd}
      className="cursor-grab rounded-xl border border-line bg-card p-3 shadow-sm active:cursor-grabbing"
    >
      <button onClick={onOpen} className="w-full cursor-pointer text-left text-sm font-semibold hover:text-forest">
        {task.title}
      </button>

      <div className="mt-2 flex items-center gap-2 text-xs">
        <span className={`rounded-full px-2 py-0.5 font-semibold capitalize ${priorityStyle[task.priority]}`}>
          {task.priority.toLowerCase()}
        </span>
        {due && <span className={isLate ? "font-semibold text-clay" : "text-muted"}>{due.label}</span>}
        {assignee && (
          <span className="ml-auto" title={assignee.name}>
            <Avatar name={assignee.name} src={assignee.avatar} />
          </span>
        )}
      </div>

      {task.githubUrl && (
        <a href={task.githubUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-semibold text-teal hover:underline">
          GitHub #{task.githubNumber}
        </a>
      )}

      {/* dragging does not work on phones, so there is a menu too */}
      <select
        value={task.status}
        onChange={(e) => onMove(e.target.value as TaskStatus)}
        aria-label={`Move "${task.title}"`}
        className="mt-3 w-full cursor-pointer rounded-lg border border-line bg-white px-2 py-1.5 text-xs text-muted"
      >
        {statuses.map((s) => (
          <option key={s.key} value={s.key}>{s.label}</option>
        ))}
      </select>
    </li>
  );
}
