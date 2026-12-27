import { Request, Response } from "express";
import {
  registerUser,
  loginUser,
  getUserById,
  refreshSession,
  logoutUser,
  updateProfile,
  changePassword,
} from "./auth.service";
import * as emailTokens from "./email-token.service";
import { asyncHandler } from "../../utils/async-handler";
import { sendSuccess } from "../../utils/response";
import { AuthRequest } from "../../middleware/auth.middleware";

export const register = asyncHandler(async (req: Request, res: Response) => {
  const result = await registerUser(req.body);
  sendSuccess(res, result, 201);
});

export const login = asyncHandler(async (req: Request, res: Response) => {
  const result = await loginUser(req.body);
  sendSuccess(res, result, 200);
});

export const refresh = asyncHandler(async (req: Request, res: Response) => {
  const result = await refreshSession(req.body);
  sendSuccess(res, result);
});

export const logout = asyncHandler(async (req: Request, res: Response) => {
  const result = await logoutUser(req.body);
  sendSuccess(res, result);
});

export const updateMe = asyncHandler(async (req: AuthRequest, res: Response) => {
  const user = await updateProfile(req.user!.id, req.body);
  sendSuccess(res, { user });
});

export const password = asyncHandler(async (req: AuthRequest, res: Response) => {
  const tokens = await changePassword(req.user!.id, req.body);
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
