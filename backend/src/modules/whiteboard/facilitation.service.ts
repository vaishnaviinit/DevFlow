import { prisma } from "../../config/prisma";
import { BadRequest, Forbidden, NotFound } from "../../utils/app-error";
import { sendToBoard } from "../../realtime/emit";
import { openBoard } from "./whiteboard.service";

// Running a workshop on a board: the shared timer and voting.

interface Who {
  workspaceId: string;
  boardId: string;
  userId: string;
}

const open = async ({ workspaceId, boardId, userId }: Who) => {
  const board = await openBoard(boardId, userId);
  if (board.workspaceId !== workspaceId) throw NotFound("Board not found");
  return board;
};

// screens then load the new state, each with what that person may see
const changed = (boardId: string) => sendToBoard(boardId, "board:session", { boardId });

export const getState = async (who: Who) => {
  await open(who);
  const board = await prisma.whiteboard.findUniqueOrThrow({
    where: { id: who.boardId },
    select: { timerEndsAt: true, votesPerPerson: true, votingOpen: true, votes: true },
  });

  // sent as time left, so a wrong clock on someone's computer does not matter
  const remainingMs = board.timerEndsAt ? board.timerEndsAt.getTime() - Date.now() : null;

  let voting = null;
  if (board.votesPerPerson !== null) {
    const mine: Record<string, number> = {};
    const totals: Record<string, number> = {};
    let used = 0;
    for (const vote of board.votes) {
      totals[vote.elementId] = (totals[vote.elementId] ?? 0) + vote.count;
      if (vote.userId !== who.userId) continue;
      mine[vote.elementId] = vote.count;
      used += vote.count;
    }
    voting = {
      open: board.votingOpen,
      perPerson: board.votesPerPerson,
      used,
      mine,
      voters: new Set(board.votes.map((v) => v.userId)).size,
      // hidden while voting, so people do not just follow the others
      totals: board.votingOpen ? null : totals,
    };
  }
  // an old finished timer is not shown again
  return { timerMs: remainingMs !== null && remainingMs > -60_000 ? remainingMs : null, voting };
};

export const setTimer = async (who: Who, seconds: number) => {
  const board = await open(who);
  if (!board.canEdit) throw Forbidden("You can only view this board");
  await prisma.whiteboard.update({
    where: { id: who.boardId },
    // raw dates only, so this does not count as a change to the drawing
    data: { timerEndsAt: seconds ? new Date(Date.now() + seconds * 1000) : null, updatedAt: board.updatedAt },
  });
  changed(who.boardId);
};

const facilitate = async (who: Who) => {
  const board = await open(who);
  if (!board.manages) throw Forbidden("Only the creator, an admin or the owner can run a vote");
  return board;
};

// a new vote starts from zero
export const startVoting = async (who: Who, votesPerPerson: number) => {
  const board = await facilitate(who);
  await prisma.$transaction([
    prisma.boardVote.deleteMany({ where: { boardId: who.boardId } }),
    prisma.whiteboard.update({
      where: { id: who.boardId },
      data: { votesPerPerson, votingOpen: true, updatedAt: board.updatedAt },
    }),
  ]);
  changed(who.boardId);
};

export const endVoting = async (who: Who) => {
  const board = await facilitate(who);
  await prisma.whiteboard.updateMany({
    where: { id: who.boardId, votesPerPerson: { not: null } },
    data: { votingOpen: false, updatedAt: board.updatedAt },
  });
  changed(who.boardId);
};

export const clearVoting = async (who: Who) => {
  const board = await facilitate(who);
  await prisma.$transaction([
    prisma.boardVote.deleteMany({ where: { boardId: who.boardId } }),
    prisma.whiteboard.update({
      where: { id: who.boardId },
      data: { votesPerPerson: null, votingOpen: false, updatedAt: board.updatedAt },
    }),
  ]);
  changed(who.boardId);
};

// add or take back one vote. Everyone who can open the board may vote,
// also people who can only view it.
export const vote = async (who: Who, elementId: string, delta: 1 | -1) => {
  await open(who);
  const { boardId, userId } = who;

  await prisma.$transaction(async (tx) => {
    // one change at a time per board, or two quick clicks could pass the limit
    await tx.$queryRaw`SELECT id FROM "Whiteboard" WHERE id = ${boardId} FOR UPDATE`;
    const board = await tx.whiteboard.findUniqueOrThrow({ where: { id: boardId } });
    if (!board.votingOpen || board.votesPerPerson === null) throw BadRequest("Voting is closed");

    const key = { boardId_elementId_userId: { boardId, elementId, userId } };
    const current = await tx.boardVote.findUnique({ where: key });

    if (delta === -1) {
      if (!current) return;
      if (current.count === 1) await tx.boardVote.delete({ where: key });
      else await tx.boardVote.update({ where: key, data: { count: current.count - 1 } });
      return;
    }

    const element = await tx.boardElement.findFirst({ where: { boardId, id: elementId, deleted: false } });
    if (!element) throw NotFound("This item is no longer on the board");
    const used = await tx.boardVote.aggregate({ where: { boardId, userId }, _sum: { count: true } });
    if ((used._sum.count ?? 0) >= board.votesPerPerson) throw BadRequest("You have used all your votes");

    await tx.boardVote.upsert({
      where: key,
      create: { boardId, elementId, userId, count: 1 },
      update: { count: { increment: 1 } },
    });
  });
  changed(boardId);
};
