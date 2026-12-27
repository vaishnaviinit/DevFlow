import { Response, NextFunction } from "express";
import type { WorkspaceRequest } from "../middleware/authorize.middleware";
import { notifyWorkspace } from "./socket";

// After any successful change inside a workspace, tell its members.
// Our guards put req.workspace on the request, so one place covers tasks,
// projects, members and settings. New routes get this for free.
export const broadcastChanges = (req: WorkspaceRequest, res: Response, next: NextFunction) => {
  res.on("finish", () => {
    // a route can set res.locals.quiet when its change concerns only you
    if (req.method !== "GET" && res.statusCode < 400 && req.workspace && !res.locals.quiet) {
      notifyWorkspace(req.workspace.id).catch((error) =>
        console.error("Could not send live update:", error)
      );
    }
  });
  next();
};
