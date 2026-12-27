import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "crypto";
import { env } from "../config/env";

// Encrypts secrets we must be able to read again, like GitHub tokens.
// (Passwords are different: we only hash them.)
// The key is made from JWT_SECRET. If that changes, users connect again.

const key = Buffer.from(hkdfSync("sha256", env.JWT_SECRET, "devflow", "stored-secrets", 32));

export const encrypt = (text: string) => {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString("base64")).join(".");
};

// gives null if the text was changed or the key is different
export const decrypt = (boxed: string) => {
  try {
    const [iv, tag, data] = boxed.split(".").map((part) => Buffer.from(part, "base64"));
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
};
