"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/lib/session";
import { Profile } from "@/components/profile";
import { AppNav } from "@/components/app-nav";

export default function ProfilePage() {
  const router = useRouter();
  const session = useSession();

  useEffect(() => {
    if (session === null) router.replace("/login");
  }, [session, router]);

  if (!session) return null;

  return (
    <div className="min-h-screen">
      <AppNav />
      <Profile key={session.user.id} />
    </div>
  );
}
