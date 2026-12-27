"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "@/lib/session";
import { Board } from "@/components/board/board";

// /dashboard/projects/<project id>
export default function ProjectBoardPage() {
  const router = useRouter();
  const session = useSession();
  const { id } = useParams<{ id: string }>();

  useEffect(() => {
    if (session === null) router.replace("/login");
  }, [session, router]);

  if (!session) return null;

  return <Board key={id} projectId={id} user={session.user} />;
}
