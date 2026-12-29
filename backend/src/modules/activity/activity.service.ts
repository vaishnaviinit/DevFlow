import { prisma } from "../../config/prisma";

// A short history per project: who did what.

// never lets the real action fail just because the history could not be saved
// "actor" is a user id, or the name of someone on GitHub we do not know
export const logActivity = async (
  projectId: string,
  actor: string | { github: string },
  text: string
) => {
  try {
    const who = typeof actor === "string" ? { actorId: actor } : { externalActor: actor.github };
    await prisma.activity.create({ data: { projectId, ...who, text: text.slice(0, 300) } });
  } catch (error) {
    console.error("Could not save activity:", error);
  }
};

export const getActivity = async (projectId: string) => {
  const rows = await prisma.activity.findMany({
    where: { projectId },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { id: true, text: true, createdAt: true, externalActor: true, actor: { select: { name: true } } },
  });
  return rows.map(({ externalActor, actor, ...row }) => ({
    ...row,
    actor: actor ?? { name: `${externalActor} on GitHub` },
  }));
};
