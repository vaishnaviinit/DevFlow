-- AlterTable
ALTER TABLE "GithubConnection" ADD COLUMN     "canWrite" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "githubCloseIssues" BOOLEAN NOT NULL DEFAULT false;

