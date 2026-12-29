-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "boardId" TEXT,
ADD COLUMN     "commentId" TEXT;

-- CreateTable
CREATE TABLE "BoardComment" (
    "id" TEXT NOT NULL,
    "boardId" TEXT NOT NULL,
    "parentId" TEXT,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "x" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "y" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "elementId" TEXT,
    "dx" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "dy" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "editedAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "BoardComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BoardComment_boardId_createdAt_idx" ON "BoardComment"("boardId", "createdAt");

-- CreateIndex
CREATE INDEX "BoardComment_parentId_idx" ON "BoardComment"("parentId");

-- CreateIndex
CREATE INDEX "Notification_commentId_idx" ON "Notification"("commentId");

-- AddForeignKey
ALTER TABLE "BoardComment" ADD CONSTRAINT "BoardComment_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Whiteboard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardComment" ADD CONSTRAINT "BoardComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardComment" ADD CONSTRAINT "BoardComment_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "BoardComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

