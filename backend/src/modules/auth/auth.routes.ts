import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware";
import { register, login, me, refresh, logout } from "./auth.controller";
import { validate } from "../../middleware/validate.middleware";
import {
  registerSchema,
  loginSchema,
  refreshTokenSchema,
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

export default router;