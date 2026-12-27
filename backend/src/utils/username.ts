import { randomBytes } from "crypto";
import { z } from "zod";
import { prisma } from "../config/prisma";

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z][a-z0-9_]{2,19}$/,
    "Username: 3 to 20 letters, numbers or _, starting with a letter"
  );

// Makes a free username from a name, for people who did not pick one.
export const generateUsername = async (name: string) => {
  let base = name.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^[0-9]+/, "").slice(0, 12);
  if (base.length < 3) base = "user";

  let username = base;
  while (await prisma.user.findUnique({ where: { username }, select: { id: true } })) {
    username = `${base}_${randomBytes(3).toString("hex")}`;
  }
  return username;
};
