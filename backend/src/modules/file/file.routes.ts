import express, { Router } from "express";
import rateLimit from "express-rate-limit";
import { authenticate, AuthRequest } from "../../middleware/auth.middleware";
import { authorize } from "../../middleware/authorize.middleware";
import * as file from "./file.controller";

export const MAX_FILE_SIZE = "10mb";

// each person can upload 40 files in 10 minutes
const uploadLimit = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 40,
  keyGenerator: (req) => (req as AuthRequest).user!.id,
  message: { success: false, message: "Too many uploads, try again later" },
});

// Mounted at /api/workspaces/:id/files
export const uploadRoutes = Router({ mergeParams: true });

uploadRoutes.post(
  "/",
  authenticate,
  authorize(), // check who you are before reading a big file
  uploadLimit,
  (_req, res, next) => {
    res.locals.quiet = true; // an upload alone changes nothing for others
    next();
  },
  express.raw({ type: "application/octet-stream", limit: MAX_FILE_SIZE }),
  file.upload
);

uploadRoutes.get("/usage", authenticate, authorize(), file.usage);

// Mounted at /api/files
export const downloadRoutes = Router();
downloadRoutes.get("/:fileId", authenticate, file.download);
