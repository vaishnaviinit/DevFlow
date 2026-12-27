"use client";

import { useRouter } from "next/navigation";
import { extractCode, joinPath } from "@/lib/invite";
import { Button, Field, Modal } from "../ui";

// "Join with a code": takes you to the join page for that code.
export function JoinDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const code = extractCode(String(new FormData(event.currentTarget).get("code")));
    if (code) router.push(joinPath(code));
  };

  return (
    <Modal title="Join a workspace" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Invite code or link" name="code" placeholder="K7QM-2XPD-9RTA" required />
        <Button type="submit" className="w-full">Continue</Button>
      </form>
    </Modal>
  );
}
