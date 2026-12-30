import { NotificationType } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { sendPush } from "../push/push.service";

// Push notifications for mentions and new tasks.

export const pushNotification = async (
  userIds: string[],
  data: {
    type: NotificationType;
    actorId: string;
    workspaceId: string;
    preview: string;
    projectId?: string;
    boardId?: string;
    commentId?: string;
    channelId?: string;
  }
) => {
  const actor = await prisma.user.findUnique({ where: { id: data.actorId }, select: { name: true } });

  let url = `/dashboard/projects/${data.projectId}`;
  if (data.type === "MENTION") {
    url = data.boardId
      ? `/dashboard/boards/${data.workspaceId}/${data.boardId}#comment-${data.commentId}`
      : `/dashboard/chat/${data.workspaceId}${data.channelId ? `/${data.channelId}` : ""}`;
  }

  await sendPush(userIds, {
    title: `${actor?.name ?? "Someone"} ${data.type === "MENTION" ? "mentioned you" : "gave you a task"}`,
    body: data.preview,
    url,
    tag: `${data.type}:${data.workspaceId}`,
  });
};
