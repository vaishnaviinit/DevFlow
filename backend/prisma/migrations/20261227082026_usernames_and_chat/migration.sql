-- AlterTable
ALTER TABLE "User" ADD COLUMN     "username" TEXT;

-- Accounts that already exist need a username before the column can be required.
-- We make it from the name, and add part of the id if two would be the same.
WITH base AS (
  SELECT "id",
         left('u' || regexp_replace(lower("name"), '[^a-z0-9]', '', 'g'), 13) AS raw
  FROM "User"
), named AS (
  SELECT "id",
         CASE WHEN length(raw) >= 4 AND substr(raw, 2, 1) ~ '[a-z]' THEN substr(raw, 2) ELSE 'user' END AS name
  FROM base
), counted AS (
  SELECT "id", name, count(*) OVER (PARTITION BY name) AS total FROM named
)
UPDATE "User" u
SET "username" = CASE WHEN c.total = 1 AND c.name <> 'user' THEN c.name ELSE c.name || '_' || right(u."id", 6) END
FROM counted c
WHERE u."id" = c."id";

ALTER TABLE "User" ALTER COLUMN "username" SET NOT NULL;

-- CreateTable
CREATE TABLE "Message" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "editedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Message_workspaceId_createdAt_idx" ON "Message"("workspaceId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Message_senderId_clientId_key" ON "Message"("senderId", "clientId");

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

