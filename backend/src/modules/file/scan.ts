import net from "net";
import { env } from "../../config/env";
import { AppError, BadRequest } from "../../utils/app-error";

// Checks an upload before it is saved.
//
// 1. Always: no programs packed inside a zip, and no Office files with macros.
// 2. With CLAMAV_HOST set: a real virus scan by ClamAV, which runs on your own
//    server, so the file is never sent to anyone else.

// kinds that run when double clicked
const PROGRAM = /\.(exe|scr|com|pif|msi|bat|cmd|vbs|vbe|wsf|hta|lnk|cpl|jar)$/i;
const MACRO = /(^|\/)vbaProject\.bin$/i;

// The names of the files inside a zip, read from its table of contents.
export const zipEntries = (data: Buffer): string[] | null => {
  // the end record is in the last 64 KB
  const end = data.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0 || end + 22 > data.length) return null;
  const count = data.readUInt16LE(end + 10);
  let at = data.readUInt32LE(end + 16);

  const names: string[] = [];
  for (let i = 0; i < count; i++) {
    if (at + 46 > data.length || data.readUInt32LE(at) !== 0x02014b50) return null;
    const length = data.readUInt16LE(at + 28);
    names.push(data.subarray(at + 46, at + 46 + length).toString("utf8"));
    at += 46 + length + data.readUInt16LE(at + 30) + data.readUInt16LE(at + 32);
  }
  return names;
};

const checkZip = (data: Buffer, extension: string) => {
  const names = zipEntries(data);
  if (!names) throw BadRequest("This file is damaged and cannot be checked");
  // Windows ignores dots and spaces at the end of a name
  if (names.some((n) => PROGRAM.test(n.replace(/[. ]+$/, "")))) {
    throw BadRequest("This file holds a program, which cannot be shared");
  }
  if (extension !== "zip" && names.some((n) => MACRO.test(n))) {
    throw BadRequest("Office files with macros cannot be shared");
  }
};

// Sends the bytes to the ClamAV daemon and returns its answer.
const askClamav = (data: Buffer) =>
  new Promise<string>((resolve, reject) => {
    const socket = net.connect(env.CLAMAV_PORT, env.CLAMAV_HOST!);
    let answer = "";
    socket.setTimeout(30_000, () => socket.destroy(new Error("timed out")));
    socket.on("error", reject);
    socket.on("data", (chunk) => (answer += chunk.toString()));
    socket.on("close", () => resolve(answer.replace(/\0/g, "").trim()));
    socket.on("connect", () => {
      // "INSTREAM": each piece has its length in front, a zero length ends it
      socket.write("zINSTREAM\0");
      const size = Buffer.alloc(4);
      size.writeUInt32BE(data.length);
      socket.write(size);
      socket.write(data);
      socket.write(Buffer.alloc(4));
    });
  });

const unavailable = () =>
  new AppError("The virus scanner is not available, please try again later", 503);

export const scanFile = async (data: Buffer, extension: string) => {
  if (["zip", "docx", "xlsx", "pptx"].includes(extension)) checkZip(data, extension);
  if (!env.CLAMAV_HOST) return;

  // if the scanner cannot answer, the file is refused, never let through
  const answer = await askClamav(data).catch((error) => {
    console.error("Virus scanner:", error.message);
    throw unavailable();
  });
  if (answer.endsWith("OK")) return;
  if (answer.endsWith("FOUND")) {
    console.warn("Blocked an infected upload:", answer);
    throw BadRequest("A virus was found in this file, so it was not uploaded");
  }
  console.error("Virus scanner said:", answer);
  throw unavailable();
};
