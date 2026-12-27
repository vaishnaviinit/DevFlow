"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "@/lib/session";
import { Profile } from "@/components/profile";
import { Logo } from "@/components/ui";

export default function ProfilePage() {
  const router = useRouter();
  const session = useSession();

  useEffect(() => {
    if (session === null) router.replace("/login");
  }, [session, router]);

  if (!session) return null;

  return (
    <div className="min-h-screen">
      <nav className="flex items-center justify-between bg-night px-5 py-4 sm:px-8">
        <Logo light />
        <Link href="/dashboard" className="text-sm font-semibold text-paper/80 hover:text-white">
          &larr; Back to dashboard
        </Link>
      </nav>
      <Profile key={session.user.id} />
    </div>
  );
}
