import { z } from "zod";
import { usernameSchema } from "../../utils/username";

export const registerSchema = z.object({
  // optional: we make one from the name if it is not given
  username: usernameSchema.optional(),
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(60),
  email: z.string().trim().toLowerCase().email("A valid email is required"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("A valid email is required"),
  password: z.string().min(1, "Password is required"),
});

// used by both /refresh and /logout
export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1, "refreshToken is required"),
});

// a link we show on a page must be http or https, never "javascript:..."
const link = z
  .url({ protocol: /^https?$/, error: "Enter a full link starting with https://" })
  .max(300);

// an empty box means "remove it", so it is saved as null
const optionalLink = z.union([z.literal("").transform(() => null), link, z.null()]).optional();

const newPassword = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128);

export const updateProfileSchema = z.object({
  username: usernameSchema.optional(),
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(60).optional(),
  bio: z.string().trim().max(500).nullable().optional(),
  avatar: optionalLink,
  githubUrl: optionalLink,
  linkedinUrl: optionalLink,
  emailNotifications: z.boolean().optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword,
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email("A valid email is required"),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1),
  password: newPassword,
});

export const verifyEmailSchema = z.object({
  token: z.string().min(1),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const oauthSchema = z.object({
  code: z.string().min(1).max(1000),
  state: z.string().min(1).max(300),
});

// Inferred types are the single source of truth for the service layer.
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;
