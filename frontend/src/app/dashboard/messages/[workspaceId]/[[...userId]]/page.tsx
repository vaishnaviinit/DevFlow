"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "@/lib/session";
import { DirectMessages } from "@/components/direct/direct-messages";

// /dashboard/messages/<workspace id>
// /dashboard/messages/<workspace id>/<person id>
export default function MessagesPage() {
  const router = useRouter();
  const session = useSession();
  const { workspaceId, userId } = useParams<{ workspaceId: string; userId?: string[] }>();

  useEffect(() => {
    if (session === null) router.replace("/login");
  }, [session, router]);

  if (!session) return null;

  return (
    <DirectMessages
      key={workspaceId}
      workspaceId={workspaceId}
      myId={session.user.id}
      partnerId={userId?.[0]}
    />
  );
}
