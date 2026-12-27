"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "@/lib/session";
import { ProjectGithub } from "@/components/github/project-github";

// /dashboard/projects/<project id>/github
export default function ProjectGithubPage() {
  const router = useRouter();
  const session = useSession();
  const { id } = useParams<{ id: string }>();

  useEffect(() => {
    if (session === null) router.replace("/login");
  }, [session, router]);

  if (!session) return null;

  return <ProjectGithub key={id} projectId={id} />;
}
