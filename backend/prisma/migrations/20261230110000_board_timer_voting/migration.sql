-- AlterTable
ALTER TABLE "Whiteboard" ADD COLUMN     "timerEndsAt" TIMESTAMP(3),
ADD COLUMN     "votesPerPerson" INTEGER,
ADD COLUMN     "votingOpen" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "BoardVote" (
    "boardId" TEXT NOT NULL,
    "elementId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "count" INTEGER NOT NULL,

    CONSTRAINT "BoardVote_pkey" PRIMARY KEY ("boardId","elementId","userId")
);

-- AddForeignKey
ALTER TABLE "BoardVote" ADD CONSTRAINT "BoardVote_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Whiteboard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardVote" ADD CONSTRAINT "BoardVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

