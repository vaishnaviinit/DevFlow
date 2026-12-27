"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/lib/session";

// "/" has nothing to show, it only sends you to the right page.
export default function Home() {
  const router = useRouter();
  const session = useSession();

  useEffect(() => {
    if (session === undefined) return; // still loading
    router.replace(session ? "/dashboard" : "/login");
  }, [session, router]);

  return null;
}
