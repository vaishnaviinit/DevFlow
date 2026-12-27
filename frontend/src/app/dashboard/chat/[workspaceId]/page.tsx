"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "@/lib/session";
import { Chat } from "@/components/chat/chat";

// /dashboard/chat/<workspace id>
export default function ChatPage() {
  const router = useRouter();
  const session = useSession();
  const { workspaceId } = useParams<{ workspaceId: string }>();

  useEffect(() => {
    if (session === null) router.replace("/login");
  }, [session, router]);

  if (!session) return null;

  return <Chat key={workspaceId} workspaceId={workspaceId} userId={session.user.id} />;
}
