import { prisma } from "../../config/prisma";

// A short history per project: who did what.

// never lets the real action fail just because the history could not be saved
export const logActivity = async (projectId: string, actorId: string, text: string) => {
  try {
    await prisma.activity.create({ data: { projectId, actorId, text: text.slice(0, 300) } });
  } catch (error) {
    console.error("Could not save activity:", error);
  }
};

export const getActivity = (projectId: string) =>
  prisma.activity.findMany({
    where: { projectId },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { id: true, text: true, createdAt: true, actor: { select: { name: true } } },
  });
