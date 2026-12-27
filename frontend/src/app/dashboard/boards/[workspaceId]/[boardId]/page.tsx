"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "@/lib/session";
import { Editor } from "@/components/whiteboard/editor";

// /dashboard/boards/<workspace id>/<board id>
export default function BoardPage() {
  const router = useRouter();
  const session = useSession();
  const { workspaceId, boardId } = useParams<{ workspaceId: string; boardId: string }>();

  useEffect(() => {
    if (session === null) router.replace("/login");
  }, [session, router]);

  if (!session) return null;

  return <Editor key={boardId} workspaceId={workspaceId} boardId={boardId} />;
}
