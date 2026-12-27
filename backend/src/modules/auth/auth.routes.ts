import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware";
import {
  register,
  login,
  me,
  refresh,
  logout,
  updateMe,
  password,
  sendVerification,
  verify,
  forgotPassword,
  reset,
} from "./auth.controller";
import { validate } from "../../middleware/validate.middleware";
import {
  registerSchema,
  loginSchema,
  refreshTokenSchema,
  updateProfileSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from "./auth.validation";

const router = Router();

router.post(
  "/register",
  validate(registerSchema),
  register
);
router.post(
  "/login",
  validate(loginSchema),
  login
);
// No access token needed for these two, because it may have expired already.
// The refresh token itself shows who you are.
router.post("/refresh", validate(refreshTokenSchema), refresh);
router.post("/logout", validate(refreshTokenSchema), logout);
router.get("/me", authenticate, me);
router.patch("/me", authenticate, validate(updateProfileSchema), updateMe);
router.post("/change-password", authenticate, validate(changePasswordSchema), password);

// email links
router.post("/send-verification", authenticate, sendVerification);
router.post("/verify-email", validate(verifyEmailSchema), verify);
router.post("/forgot-password", validate(forgotPasswordSchema), forgotPassword);
router.post("/reset-password", validate(resetPasswordSchema), reset);

export default router;