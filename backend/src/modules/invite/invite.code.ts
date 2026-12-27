import { createHash, randomInt } from "crypto";

// No 0, O, 1, I or L, because people mix them up when typing a code.
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

// Makes a code like "K7QM-2XPD-9RTA". randomInt is safe for secrets,
// Math.random is not.
export const createCode = () => {
  const chars = Array.from({ length: 12 }, () => LETTERS[randomInt(LETTERS.length)]);
  return chars.join("").replace(/(.{4})(?=.)/g, "$1-");
};

// "k7qm 2xpd-9rta" and "K7QM-2XPD-9RTA" must be the same code,
// so we remove dashes and spaces before hashing.
export const hashCode = (code: string) =>
  createHash("sha256")
    .update(code.toUpperCase().replace(/[^A-Z0-9]/g, ""))
    .digest("hex");
