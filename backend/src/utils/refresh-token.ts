import { createHash, randomBytes } from "crypto";
import { env } from "../config/env";

// The refresh token is just a long random string. It has no data inside it.
export const createRefreshToken = () => randomBytes(48).toString("hex");

// We save only this hash in the database. If someone reads the database,
// they still cannot use it to log in.
// sha256 is enough here (no bcrypt) because the token is long and random,
// so nobody can guess it.
export const hashRefreshToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export const refreshTokenExpiry = () =>
  new Date(Date.now() + env.REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000);
