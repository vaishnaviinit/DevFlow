import { Request, Response } from "express";
import {
  registerUser,
  loginUser,
  getUserById,
  updateProfile,
  changePassword,
} from "./auth.service";
import * as emailTokens from "./email-token.service";
import * as sessions from "./session.service";
import * as oauth from "./oauth.service";
import type { Provider } from "./oauth.client";
import { NotFound } from "../../utils/app-error";
import { asyncHandler } from "../../utils/async-handler";
import { sendSuccess } from "../../utils/response";
import { AuthRequest } from "../../middleware/auth.middleware";

export const register = asyncHandler(async (req: Request, res: Response) => {
  const result = await registerUser(req.body, req.get("user-agent"));
  sendSuccess(res, result, 201);
});

export const login = asyncHandler(async (req: Request, res: Response) => {
  const result = await loginUser(req.body, req.get("user-agent"));
  sendSuccess(res, result, 200);
});

export const refresh = asyncHandler(async (req: Request, res: Response) => {
  const result = await sessions.refreshSession(req.body);
  sendSuccess(res, result);
});

export const logout = asyncHandler(async (req: Request, res: Response) => {
  const result = await sessions.logoutSession(req.body);
  sendSuccess(res, result);
});

export const updateMe = asyncHandler(async (req: AuthRequest, res: Response) => {
  const user = await updateProfile(req.user!.id, req.body);
  sendSuccess(res, { user });
});

export const password = asyncHandler(async (req: AuthRequest, res: Response) => {
  const tokens = await changePassword(req.user!.id, req.body, req.get("user-agent"));
  sendSuccess(res, tokens);
});

export const sendVerification = asyncHandler(async (req: AuthRequest, res: Response) => {
  await emailTokens.sendVerificationEmail(req.user!.id);
  sendSuccess(res, { sent: true });
});

export const verify = asyncHandler(async (req: Request, res: Response) => {
  await emailTokens.verifyEmail(req.body.token);
  sendSuccess(res, { verified: true });
});

export const forgotPassword = asyncHandler(async (req: Request, res: Response) => {
  // Not awaited on purpose. The answer is the same, and takes the same time,
  // whether the email has an account or not.
  emailTokens
    .sendPasswordResetEmail(req.body.email)
    .catch((error) => console.error("Could not send reset email:", error));
  sendSuccess(res, { sent: true });
});

export const reset = asyncHandler(async (req: Request, res: Response) => {
  await emailTokens.resetPassword(req.body);
  sendSuccess(res, { reset: true });
});

export const me = asyncHandler(async (req: AuthRequest, res: Response) => {
  // Fetch the current record rather than trusting the (possibly stale) token
  // payload — the user may have been updated or deactivated since sign-in.
  const user = await getUserById(req.user!.id);
  sendSuccess(res, { user }, 200);
});

/* ---- devices ---- */

export const listSessions = asyncHandler(async (req: AuthRequest, res: Response) => {
  const list = await sessions.listSessions(req.user!.id, req.user!.sessionId);
  sendSuccess(res, { sessions: list });
});

export const endSession = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { sessionId } = req.params as Record<string, string>;
  sendSuccess(res, await sessions.endSession(req.user!.id, sessionId));
});

export const endOtherSessions = asyncHandler(async (req: AuthRequest, res: Response) => {
  sendSuccess(res, await sessions.endOtherSessions(req.user!.id, req.user!.sessionId));
});

/* ---- Google and GitHub ---- */

const providerFrom = (req: Request): Provider => {
  const { provider } = req.params as Record<string, string>;
  if (provider !== "google" && provider !== "github") throw NotFound("Unknown sign in method");
  return provider;
};

export const providers = asyncHandler(async (_req: Request, res: Response) => {
  sendSuccess(res, oauth.getProviders());
});

export const oauthUrl = asyncHandler(async (req: Request, res: Response) => {
  sendSuccess(res, oauth.getLoginUrl(providerFrom(req)));
});

export const oauthLogin = asyncHandler(async (req: Request, res: Response) => {
  const result = await oauth.finishLogin(providerFrom(req), req.body, req.get("user-agent"));
  sendSuccess(res, result);
});
