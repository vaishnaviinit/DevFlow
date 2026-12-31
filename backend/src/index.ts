import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";

import { env } from "./config/env";
import authRoutes from "./modules/auth/auth.routes";
import { avatarRoutes, myAvatarRoutes } from "./modules/auth/avatar";
import workspaceRoutes from "./modules/workspace/workspace.routes";
import projectRoutes from "./modules/project/project.routes";
import taskRoutes from "./modules/task/task.routes";
import chatRoutes from "./modules/chat/chat.routes";
import channelRoutes from "./modules/chat/channel.routes";
import directRoutes from "./modules/direct/direct.routes";
import { accountRoutes, projectGithubRoutes } from "./modules/github/github.routes";
import webhookRoutes from "./modules/github/webhook.routes";
import pushRoutes from "./modules/push/push.routes";
import boardRoutes from "./modules/whiteboard/whiteboard.routes";
import notificationRoutes from "./modules/notification/notification.routes";
import { downloadRoutes, uploadRoutes } from "./modules/file/file.routes";
import {
  inviteRoutes,
  workspaceInviteRoutes,
} from "./modules/invite/invite.routes";
import { errorHandler, notFoundHandler } from "./middleware/error.middleware";
import { startRealtime } from "./realtime/socket";
import { startFileCleanup } from "./modules/file/file.cleanup";
import { broadcastChanges } from "./realtime/broadcast.middleware";

const app = express();

// Security headers.
app.use(helmet());

// CORS — restrict to configured origins.
app.use(
  cors({
    origin: env.corsOrigins,
    credentials: true,
  })
);

// GitHub webhooks sign the exact bytes they send, so this must come before
// the JSON parser below.
app.use("/api/webhooks", webhookRoutes);

// Body parsing with a sane size limit.
app.use(express.json({ limit: "1mb" }));

// Basic rate limit on auth endpoints to slow credential-stuffing/brute force.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many requests, try again later" },
  // These need a valid token and run often (every page load), so counting
  // them would lock out normal users.
  skip: (req) =>
    // (a photo upload has its own limit)
    ["/me", "/me/avatar", "/refresh", "/logout", "/oauth/providers"].includes(req.path) ||
    req.path.startsWith("/sessions"),
});

app.get("/health", (_req, res) => {
  res.json({ success: true, data: { status: "ok" } });
});

app.use("/api/auth", authLimiter, authRoutes);
app.use("/api/auth/me/avatar", myAvatarRoutes);
app.use("/api/avatars", avatarRoutes);
// must come before the routes below, so it can watch their responses
app.use(broadcastChanges);
app.use("/api/workspaces", workspaceRoutes);
app.use("/api/projects/:id/github", projectGithubRoutes);
app.use("/api/projects", projectRoutes);
app.use("/api/github", accountRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/workspaces/:id/messages", chatRoutes);
app.use("/api/workspaces/:id/channels", channelRoutes);
app.use("/api/workspaces/:id/direct", directRoutes);
app.use("/api/workspaces/:id/files", uploadRoutes);
app.use("/api/workspaces/:id/boards", boardRoutes);
app.use("/api/files", downloadRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/push", pushRoutes);
app.use("/api/workspaces/:id/invites", workspaceInviteRoutes);
app.use("/api/invites", inviteRoutes);

// 404 + centralized error handling — must be registered after routes.
app.use(notFoundHandler);
app.use(errorHandler);

const server = app.listen(env.PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`DevFlow backend running on port ${env.PORT} [${env.NODE_ENV}]`);
});

// Socket.IO shares the same port as the API
startRealtime(server);

// deletes files that were uploaded but never sent
startFileCleanup();
