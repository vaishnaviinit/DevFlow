"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, ApiError } from "@/lib/api";
import { acquireSocket, releaseSocket, useLiveUpdates } from "@/lib/realtime";
import type { GithubCommit, GithubItem, GithubStatus, Project, Role, Task } from "@/lib/types";
import { AppNav } from "../app-nav";
import { Button, ErrorNote } from "../ui";
import { ConnectCard } from "./connect-card";
import { RepoPicker } from "./repo-picker";
import { WebhookCard } from "./webhook-card";
import { toast } from "@/components/toast";

// The GitHub page of one project.

const tabs = [
  { key: "pulls", label: "Pull requests" },
  { key: "issues", label: "Issues" },
  { key: "commits", label: "Commits" },
] as const;

type Tab = (typeof tabs)[number]["key"];

const stateStyle: Record<string, string> = {
  open: "bg-forest text-white",
  draft: "bg-line text-muted",
  merged: "bg-teal text-white",
  closed: "bg-clay text-white",
};

const date = (value: string) =>
  new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export function ProjectGithub({ projectId }: { projectId: string }) {
  const [project, setProject] = useState<Project | null>(null);
  const [role, setRole] = useState<Role>("MEMBER");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [status, setStatus] = useState<GithubStatus | null>(null);
  const [error, setError] = useState("");

  const load = () => {
    const work = async () => {
      const { project } = await api<{ project: Project }>(`/projects/${projectId}`);
      const [{ workspace }, { tasks }, github] = await Promise.all([
        api<{ workspace: { role: Role } }>(`/workspaces/${project.workspaceId}`),
        api<{ tasks: Task[] }>(`/tasks?projectId=${projectId}`),
        api<GithubStatus>("/github/status"),
      ]);
      setProject(project);
      setRole(workspace.role);
      setTasks(tasks);
      setStatus(github);
    };
    work().catch((err: ApiError) => setError(err.message));
  };

  useEffect(load, [projectId]);
  useLiveUpdates((workspaceId) => {
    if (!workspaceId || workspaceId === project?.workspaceId) load();
  });

  const canManage = role !== "MEMBER";

  // goes up when GitHub tells us something changed
  const [githubVersion, setGithubVersion] = useState(0);
  useEffect(() => {
    const socket = acquireSocket();
    const onEvent = (event: { projectId: string }) => {
      if (event.projectId === projectId) setGithubVersion((v) => v + 1);
    };
    socket.on("github:event", onEvent);
    return () => {
      socket.off("github:event", onEvent);
      releaseSocket();
    };
  }, [projectId]);

  const unlink = async () => {
    setError("");
    try {
      await api(`/projects/${projectId}/github`, { method: "DELETE" });
      toast.success("Repository unlinked");
      load();
    } catch (err) {
      setError((err as ApiError).message);
    }
  };

  const setCloseIssues = async (closeIssues: boolean) => {
    setError("");
    try {
      await api(`/projects/${projectId}/github/options`, { method: "PUT", body: { closeIssues } });
      toast.success("Setting saved");
      load();
    } catch (err) {
      setError((err as ApiError).message);
    }
  };

  return (
    <div className="min-h-screen">
      <AppNav />
      <main className="mx-auto max-w-4xl space-y-6 p-5 sm:p-8">
        {error && <ErrorNote>{error}</ErrorNote>}
        {!project && !error && <p className="text-muted">Loading...</p>}

        {project && status && (
          <>
            <header className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="font-display text-3xl font-semibold">{project.title}</h1>
                <p className="mt-1 text-muted">
                  {project.githubRepo ? (
                    <a href={`https://github.com/${project.githubRepo}`} target="_blank" rel="noreferrer" className="font-semibold text-forest hover:underline">
                      {project.githubRepo}
                    </a>
                  ) : (
                    "No repository linked"
                  )}
                </p>
              </div>
              <div className="flex gap-2">
                {canManage && project.githubRepo && (
                  <Button variant="soft" onClick={unlink}>Unlink repository</Button>
                )}
                <Link href={`/dashboard/projects/${projectId}`} className="rounded-xl bg-forest px-4 py-2.5 text-sm font-semibold text-white hover:bg-forest-dark">
                  Task board
                </Link>
              </div>
            </header>

            {!status.connection ? (
              // connecting changes what we can show, so read the status again
              <ConnectCard onChange={setStatus} />
            ) : !project.githubRepo ? (
              canManage ? (
                <RepoPicker projectId={projectId} onLinked={load} />
              ) : (
                <p className="text-muted">Ask an owner or admin to link a repository.</p>
              )
            ) : (
              <>
                {canManage && (
                  <WebhookCard
                    key={project.githubRepo}
                    projectId={projectId}
                    repo={project.githubRepo}
                    version={githubVersion}
                  />
                )}
                {canManage && (
                  <label className="flex items-start gap-3 rounded-2xl border border-line bg-card p-4 text-sm">
                    <input
                      type="checkbox"
                      checked={project.githubCloseIssues}
                      onChange={(e) => setCloseIssues(e.target.checked)}
                      className="mt-1"
                    />
                    <span>
                      <span className="font-semibold">Close issues from the board</span>
                      <span className="block text-muted">
                        Moving a task to Done closes its GitHub issue, moving it back opens it again. It is done
                        with the GitHub account of the person who moves the task.
                      </span>
                    </span>
                  </label>
                )}
                <RepoData
                  // start fresh when the repository changes
                  key={project.githubRepo}
                  projectId={projectId}
                  tasks={tasks}
                  version={githubVersion}
                  onImported={(task) => setTasks((old) => [task, ...old])}
                />
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}

function RepoData({
  projectId,
  tasks,
  version,
  onImported,
}: {
  projectId: string;
  tasks: Task[];
  version: number;
  onImported: (task: Task) => void;
}) {
  const [tab, setTab] = useState<Tab>("pulls");
  // what we loaded for each tab
  const [lists, setLists] = useState<Partial<Record<Tab, (GithubItem | GithubCommit)[]>>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(0); // the number being turned into a task
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let ignore = false;
    api<{ items: (GithubItem | GithubCommit)[] }>(`/projects/${projectId}/github/${tab}`)
      .then((data) => !ignore && setLists((old) => ({ ...old, [tab]: data.items })))
      .catch((err: ApiError) => !ignore && setError(err.message));
    return () => {
      ignore = true;
    };
  }, [projectId, tab, reload, version]);

  const makeTask = async (number: number) => {
    setBusy(number);
    setError("");
    try {
      const { task } = await api<{ task: Task }>(`/projects/${projectId}/github/tasks`, {
        method: "POST",
        body: { number },
      });
      onImported(task);
      toast.success("Task created");
    } catch (err) {
      setError((err as ApiError).message);
    }
    setBusy(0);
  };

  const items = lists[tab];

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => {
              setTab(t.key);
              setError("");
            }}
            aria-pressed={tab === t.key}
            className="cursor-pointer rounded-full border border-line bg-card px-4 py-1.5 text-sm font-semibold aria-pressed:border-forest aria-pressed:bg-forest aria-pressed:text-white"
          >
            {t.label}
          </button>
        ))}
        <button
          onClick={() => {
            setError("");
            setReload(reload + 1);
          }}
          className="ml-auto cursor-pointer text-sm font-semibold text-forest hover:underline"
        >
          Refresh
        </button>
      </div>

      {error && <div className="mb-3"><ErrorNote>{error}</ErrorNote></div>}
      {!items && !error && <p className="text-muted">Loading from GitHub...</p>}
      {items?.length === 0 && <p className="rounded-2xl border border-dashed border-line p-8 text-center text-muted">Nothing here yet.</p>}

      <ul className="space-y-2">
        {items?.map((item) =>
          "sha" in item ? (
            <li key={item.url} className="rounded-xl border border-line bg-card px-4 py-3">
              <a href={item.url} target="_blank" rel="noreferrer" className="break-words text-sm font-semibold hover:text-forest">
                {item.message}
              </a>
              <p className="text-xs text-muted">
                <code>{item.sha}</code> by {item.author} on {date(item.date)}
              </p>
            </li>
          ) : (
            <li key={item.url} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-card px-4 py-3">
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${stateStyle[item.state] ?? "bg-line"}`}>
                {item.state}
              </span>
              <span className="min-w-0 flex-1">
                <a href={item.url} target="_blank" rel="noreferrer" className="break-words text-sm font-semibold hover:text-forest">
                  {item.title}
                </a>
                <span className="block text-xs text-muted">
                  #{item.number} by {item.author}, updated {date(item.updatedAt)}
                </span>
              </span>
              {tasks.some((t) => t.githubUrl === item.url) ? (
                <span className="text-xs font-semibold text-forest">On the board</span>
              ) : (
                <Button variant="soft" disabled={busy !== 0} onClick={() => makeTask(item.number)}>
                  {busy === item.number ? "Adding..." : "Make task"}
                </Button>
              )}
            </li>
          )
        )}
      </ul>
    </section>
  );
}
