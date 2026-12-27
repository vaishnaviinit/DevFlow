"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "@/lib/session";
import { BoardList } from "@/components/whiteboard/board-list";

// /dashboard/boards/<workspace id>
export default function BoardsPage() {
  const router = useRouter();
  const session = useSession();
  const { workspaceId } = useParams<{ workspaceId: string }>();

  useEffect(() => {
    if (session === null) router.replace("/login");
  }, [session, router]);

  if (!session) return null;

  return <BoardList key={workspaceId} workspaceId={workspaceId} userId={session.user.id} />;
}
