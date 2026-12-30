import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware";
import { validate } from "../../middleware/validate.middleware";
import { authorizeProject } from "../project/project.middleware";
import {
  connectSchema,
  createIssueSchema,
  importTaskSchema,
  linkRepoSchema,
  optionsSchema,
} from "./github.validation";
import * as github from "./github.controller";
import * as webhook from "./webhook.controller";

// Mounted at /api/github : your own GitHub account
export const accountRoutes = Router();
accountRoutes.use(authenticate);
accountRoutes.get("/status", github.status);
accountRoutes.get("/authorize-url", github.authorizeUrl);
accountRoutes.post("/connect", validate(connectSchema), github.connect);
accountRoutes.delete("/connection", github.disconnect);
accountRoutes.get("/repos", github.repos);

// Mounted at /api/projects/:id/github : the repository of a project
export const projectGithubRoutes = Router({ mergeParams: true });
projectGithubRoutes.use(authenticate);
projectGithubRoutes.put("/", authorizeProject("OWNER", "ADMIN"), validate(linkRepoSchema), github.link);
projectGithubRoutes.delete("/", authorizeProject("OWNER", "ADMIN"), github.unlink);
projectGithubRoutes.post("/tasks", authorizeProject(), validate(importTaskSchema), github.importTask);
projectGithubRoutes.post("/issues", authorizeProject(), validate(createIssueSchema), github.createIssue);
projectGithubRoutes.put("/options", authorizeProject("OWNER", "ADMIN"), validate(optionsSchema), github.options);
// before "/:kind", or "webhook" would be taken for a list name
projectGithubRoutes.get("/webhook", authorizeProject("OWNER", "ADMIN"), webhook.status);
projectGithubRoutes.post("/webhook", authorizeProject("OWNER", "ADMIN"), webhook.create);
projectGithubRoutes.delete("/webhook", authorizeProject("OWNER", "ADMIN"), webhook.remove);
projectGithubRoutes.get("/:kind", authorizeProject(), github.data);
