"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "@/lib/session";
import { Assistant } from "@/components/assistant/assistant";

// /dashboard/assistant/<workspace id>
export default function AssistantPage() {
  const router = useRouter();
  const session = useSession();
  const { workspaceId } = useParams<{ workspaceId: string }>();

  useEffect(() => {
    if (session === null) router.replace("/login");
  }, [session, router]);

  if (!session) return null;

  return <Assistant key={workspaceId} workspaceId={workspaceId} />;
}
