"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "@/lib/session";
import { Chat } from "@/components/chat/chat";

// /dashboard/chat/<workspace id>                 the General chat
// /dashboard/chat/<workspace id>/<channel id>    a channel or group
export default function ChatPage() {
  const router = useRouter();
  const session = useSession();
  const { workspaceId, channelId } = useParams<{ workspaceId: string; channelId?: string[] }>();

  useEffect(() => {
    if (session === null) router.replace("/login");
  }, [session, router]);

  if (!session) return null;

  return (
    <Chat
      key={workspaceId}
      workspaceId={workspaceId}
      channelId={channelId?.[0] ?? null}
      userId={session.user.id}
    />
  );
}
