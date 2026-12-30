import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

/**
 * Environment schema.
 *
 * Validated once at startup so the process fails fast with a clear message
 * instead of crashing later with `undefined` values (e.g. signing JWTs with an
 * empty secret). Every value the app reads must be declared here.
 */
const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),

  PORT: z.coerce.number().int().positive().default(5000),

  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),

  JWT_SECRET: z
    .string()
    .min(32, "JWT_SECRET must be at least 32 characters"),
  // access token life, kept short because we cannot cancel it
  JWT_EXPIRES_IN: z.string().default("15m"),
  // how long a user stays logged in without typing the password again
  REFRESH_TOKEN_DAYS: z.coerce.number().int().positive().default(7),

  // Comma-separated list of allowed origins for CORS.
  CORS_ORIGIN: z.string().default("http://localhost:3000"),

  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),

  // where the website is, used to build the links inside emails
  // folder for files shared in chat
  UPLOAD_DIR: z.string().default("uploads"),
  // cloud storage for those files (S3 compatible). If S3_BUCKET is empty,
  // files stay in UPLOAD_DIR.
  S3_BUCKET: z.string().optional(),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default("us-east-1"),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),

  // how much all files of one workspace may take together
  STORAGE_LIMIT_MB: z.coerce.number().positive().default(200),
  // virus scanning with ClamAV (clamd). Off while CLAMAV_HOST is empty.
  CLAMAV_HOST: z.string().optional(),
  CLAMAV_PORT: z.coerce.number().int().positive().default(3310),

  // from your GitHub OAuth app. Without these, GitHub features are switched off.
  // push notifications. Make the key pair once: npx web-push generate-vapid-keys
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  // an address push services can use to reach the server's owner
  VAPID_SUBJECT: z.string().default("mailto:admin@example.com"),
  // extra push service host names, comma separated
  PUSH_ALLOWED_HOSTS: z.string().default(""),
  // public address of this backend, so GitHub webhooks can reach it
  WEBHOOK_URL: z.string().optional(),
  GITHUB_CLIENT_ID: z.string().optional(),
  GITHUB_CLIENT_SECRET: z.string().optional(),
  // only change these for testing with a fake GitHub
  GITHUB_API_URL: z.string().default("https://api.github.com"),
  GITHUB_WEB_URL: z.string().default("https://github.com"),

  // Sign in with Google. From Google Cloud Console > Credentials.
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  // only change these for testing with a fake Google
  GOOGLE_AUTH_URL: z.string().default("https://accounts.google.com/o/oauth2/v2/auth"),
  GOOGLE_TOKEN_URL: z.string().default("https://oauth2.googleapis.com/token"),
  GOOGLE_USERINFO_URL: z.string().default("https://openidconnect.googleapis.com/v1/userinfo"),

  APP_URL: z.string().default("http://localhost:3000"),
  // like smtps://user:password@smtp.example.com:465
  // if empty, emails are printed in the terminal (only for development)
  SMTP_URL: z.string().optional(),
  MAIL_FROM: z.string().default("DevFlow <no-reply@devflow.local>"),
});

const parsed = envSchema
  .refine((e) => !e.S3_BUCKET || (e.S3_ENDPOINT && e.S3_ACCESS_KEY_ID && e.S3_SECRET_ACCESS_KEY), {
    message: "S3_ENDPOINT, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY are needed with S3_BUCKET",
    path: ["S3_BUCKET"],
  })
  .safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
    .join("\n");

  // eslint-disable-next-line no-console
  console.error(`\nInvalid environment configuration:\n${issues}\n`);
  process.exit(1);
}

export const env = {
  ...parsed.data,
  isProduction: parsed.data.NODE_ENV === "production",
  corsOrigins: parsed.data.CORS_ORIGIN.split(",").map((o) => o.trim()),
};
