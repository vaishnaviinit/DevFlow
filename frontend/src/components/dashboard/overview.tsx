"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, ApiError } from "@/lib/api";
import { useLiveUpdates } from "@/lib/realtime";
import { dueInfo, priorityStyle, statuses } from "@/lib/task-status";
import type { Member, Project, Task, TaskStatus, User, Workspace } from "@/lib/types";
import { Button, ErrorNote } from "../ui";
import { NewProjectDialog } from "./create-dialogs";
import { InviteDialog } from "./invite-dialog";
import { Team } from "./team";

// Everything shown for one workspace: numbers, projects, my tasks and team.

interface Data {
  projects: Project[];
  tasks: Task[];
  members: Member[];
}

const loadWorkspace = async (workspaceId: string): Promise<Data> => {
  const [{ projects }, { members }] = await Promise.all([
    api<{ projects: Project[] }>(`/projects?workspaceId=${workspaceId}`),
    api<{ members: Member[] }>(`/workspaces/${workspaceId}/members`),
  ]);
  // the backend lists tasks per project, so we ask for each one
  const lists = await Promise.all(
    projects.map((p) => api<{ tasks: Task[] }>(`/tasks?projectId=${p.id}`))
  );
  return { projects, members, tasks: lists.flatMap((l) => l.tasks) };
};

const panel = "rounded-2xl border border-line bg-card p-5";

export function Overview({ workspace, user }: { workspace: Workspace; user: User }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [inviting, setInviting] = useState(false);

  // used after the team changes (removing someone also unassigns their tasks)
  const reload = () =>
    loadWorkspace(workspace.id)
      .then(setData)
      .catch((err: ApiError) => setError(err.message));

  // a teammate changed something in this workspace
  useLiveUpdates((changedId) => {
    if (!changedId || changedId === workspace.id) reload();
  });

  // The parent gives this component a new "key" for every workspace,
  // so we always start empty and load once.
  useEffect(() => {
    let ignore = false;
    loadWorkspace(workspace.id)
      .then((result) => !ignore && setData(result))
      .catch((err: ApiError) => !ignore && setError(err.message));
    return () => {
      ignore = true;
    };
  }, [workspace.id]);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <p className="text-muted">Loading your workspace...</p>;

  const { projects, tasks, members } = data;
  const canManage = workspace.role !== "MEMBER";
  const count = (status: TaskStatus) => tasks.filter((t) => t.status === status).length;

  // my open tasks, the closest due date first, no date at the end
  const myTasks = tasks
    .filter((t) => t.assigneeId === user.id && t.status !== "DONE")
    .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"));

  return (
    <div className="space-y-8">
      <section className={panel}>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {statuses.map((s) => (
            <div key={s.key}>
              <dt className="flex items-center gap-2 text-sm text-muted">
                <span className={`h-2.5 w-2.5 rounded-full ${s.color}`} />
                {s.label}
              </dt>
              <dd className="mt-1 font-display text-3xl font-semibold">{count(s.key)}</dd>
            </div>
          ))}
        </dl>
        {/* one bar showing how the work is split */}
        <div aria-hidden className="mt-5 flex h-2.5 overflow-hidden rounded-full bg-line">
          {statuses.map((s) => (
            <span key={s.key} className={s.color} style={{ width: `${tasks.length ? (count(s.key) / tasks.length) * 100 : 0}%` }} />
          ))}
        </div>
      </section>

      <div className="grid gap-8 xl:grid-cols-[1fr_20rem]">
        <section>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-xl font-semibold">Projects</h2>
            {canManage && (
              <div className="flex gap-2">
                <Button variant="soft" onClick={() => setInviting(true)}>Invite people</Button>
                <Button onClick={() => setAdding(true)}>New project</Button>
              </div>
            )}
          </div>

          {projects.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-line p-10 text-center text-muted">
              {canManage ? "No projects yet. Create the first one to get started." : "No projects yet. An admin can create one."}
            </p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2">
              {projects.map((project) => (
                <ProjectCard key={project.id} project={project} tasks={tasks.filter((t) => t.projectId === project.id)} />
              ))}
            </ul>
          )}
        </section>

        <div className="space-y-6">
          <section className={panel}>
            <h2 className="font-display text-lg font-semibold">Assigned to you</h2>
            {myTasks.length === 0 ? (
              <p className="mt-3 text-sm text-muted">Nothing waiting for you right now.</p>
            ) : (
              <ul className="mt-2 divide-y divide-line">
                {myTasks.slice(0, 6).map((task) => (
                  <MyTask key={task.id} task={task} />
                ))}
              </ul>
            )}
          </section>

          <Team
            workspaceId={workspace.id}
            myRole={workspace.role}
            user={user}
            members={members}
            onChange={reload}
            onInvite={() => setInviting(true)}
          />
        </div>
      </div>

      {inviting && (
        <InviteDialog
          workspaceId={workspace.id}
          myRole={workspace.role}
          onClose={() => {
            setInviting(false);
            reload(); // someone may have joined while this was open
          }}
          onInvited={() => {
            setInviting(false);
            reload();
          }}
        />
      )}

      {adding && (
        <NewProjectDialog
          workspaceId={workspace.id}
          onClose={() => setAdding(false)}
          onCreated={(project) => {
            setData({ ...data, projects: [project, ...projects] });
            setAdding(false);
          }}
        />
      )}
    </div>
  );
}

function ProjectCard({ project, tasks }: { project: Project; tasks: Task[] }) {
  const done = tasks.filter((t) => t.status === "DONE").length;
  const percent = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  const color = project.color ?? "#1f6b47";

  return (
    <li className="overflow-hidden rounded-2xl border border-line bg-card transition hover:border-forest/50 hover:shadow-md">
      <Link href={`/dashboard/projects/${project.id}`} className="block">
      <div className="h-2" style={{ backgroundColor: color }} />
      <div className="p-5">
        <div className="flex items-center gap-2">
          <h3 className="min-w-0 flex-1 truncate font-semibold">{project.title}</h3>
          {project.status !== "ACTIVE" && (
            <span className="rounded-full bg-line px-2 py-0.5 text-xs font-semibold capitalize text-muted">
              {project.status.toLowerCase()}
            </span>
          )}
        </div>
        <p className="mt-1 line-clamp-2 min-h-10 text-sm text-muted">{project.description ?? "No description"}</p>
        <div className="mt-4 flex justify-between text-xs text-muted">
          <span>{tasks.length ? `${done} of ${tasks.length} tasks done` : "No tasks yet"}</span>
          <span className="font-semibold text-ink">{percent}%</span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
          <div className="h-full" style={{ width: `${percent}%`, backgroundColor: color }} />
        </div>
        <p className="mt-4 text-sm font-semibold text-forest">Open task board &rarr;</p>
      </div>
      </Link>
    </li>
  );
}

function MyTask({ task }: { task: Task }) {
  const due = task.dueDate ? dueInfo(task.dueDate) : null;

  return (
    <li className="py-3">
      <Link href={`/dashboard/projects/${task.projectId}`} className="text-sm font-medium hover:text-forest hover:underline">
        {task.title}
      </Link>
      <p className="mt-1.5 flex items-center gap-2 text-xs">
        <span className={`rounded-full px-2 py-0.5 font-semibold capitalize ${priorityStyle[task.priority]}`}>
          {task.priority.toLowerCase()}
        </span>
        {due && (
          <span className={due.isLate ? "font-semibold text-clay" : "text-muted"}>
            {due.isLate ? "Overdue: " : "Due "}
            {due.label}
          </span>
        )}
      </p>
    </li>
  );
}
