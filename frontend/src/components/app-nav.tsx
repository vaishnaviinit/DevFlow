import Link from "next/link";
import { NotificationBell } from "./notification-bell";
import { Logo } from "./ui";

// The dark bar on top of the board, chat and profile pages.
export function AppNav() {
  return (
    <nav className="flex items-center justify-between gap-4 bg-night px-5 py-3 sm:px-8">
      <Logo light />
      <div className="flex items-center gap-4">
        <NotificationBell dark />
        <Link href="/dashboard" className="text-sm font-semibold text-paper/80 hover:text-white">
          &larr; Back to dashboard
        </Link>
      </div>
    </nav>
  );
}
