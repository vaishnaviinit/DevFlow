import { NotificationType } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { env } from "../../config/env";
import { sendMail } from "../../utils/mailer";

// Emails for mentions and new tasks.

// a busy chat must not fill someone's inbox: one email of a kind per workspace
// in this time. (Kept in memory, so it starts again after a restart.)
const QUIET_TIME = 10 * 60 * 1000;
const lastSent = new Map<string, number>();

export const emailNotification = async (
  userIds: string[],
  data: { type: NotificationType; actorId: string; workspaceId: string; preview: string; projectId?: string; boardId?: string; channelId?: string }
) => {
  const users = await prisma.user.findMany({
    // only confirmed addresses, so we never email a stranger's inbox
    where: { id: { in: userIds }, emailNotifications: true, emailVerifiedAt: { not: null }, isActive: true },
    select: { id: true, email: true, name: true },
  });
  if (users.length === 0) return;

  const [actor, workspace] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: data.actorId }, select: { name: true } }),
    prisma.workspace.findUniqueOrThrow({ where: { id: data.workspaceId }, select: { name: true } }),
  ]);

  const mention = data.type === "MENTION";
  const subject = mention
    ? `${actor.name} mentioned you in ${workspace.name}`
    : `${actor.name} gave you a task in ${workspace.name}`;
  let link = `${env.APP_URL}/dashboard/projects/${data.projectId}`;
  if (mention) {
    link = data.boardId
      ? `${env.APP_URL}/dashboard/boards/${data.workspaceId}/${data.boardId}`
      : `${env.APP_URL}/dashboard/chat/${data.workspaceId}${data.channelId ? `/${data.channelId}` : ""}`;
  }

  for (const user of users) {
    const key = `${user.id}:${data.workspaceId}:${data.type}`;
    if (Date.now() - (lastSent.get(key) ?? 0) < QUIET_TIME) continue;
    lastSent.set(key, Date.now());
    await sendMail(
      user.email,
      subject,
      `Hi ${user.name},\n\n${subject}:\n\n"${data.preview.slice(0, 140)}"\n\nOpen it: ${link}\n\nYou can turn these emails off on your profile page: ${env.APP_URL}/profile`
    ).catch((error) => console.error("Could not send notification email:", error.message));
  }
};
