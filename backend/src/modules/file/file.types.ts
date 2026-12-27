import type { AttachmentKind } from "@prisma/client";

// Only these kinds of files can be uploaded. We also look at the first bytes,
// so renaming "virus.exe" to "photo.png" does not work.
// HTML and SVG are left out on purpose, they can run scripts.

type Check = (data: Buffer) => boolean;

const startsWith =
  (...bytes: number[]): Check =>
  (data) =>
    bytes.every((byte, i) => data[i] === byte);

const textAt = (offset: number, text: string): Check => (data) =>
  data.subarray(offset, offset + text.length).toString("latin1") === text;

const plainText: Check = (data) => !data.includes(0);
const zip = startsWith(0x50, 0x4b); // docx, xlsx and pptx are zip files inside
const oldOffice = startsWith(0xd0, 0xcf, 0x11, 0xe0);

const type = (mimeType: string, kind: AttachmentKind, matches: Check) => ({ mimeType, kind, matches });

const office = "application/vnd.openxmlformats-officedocument";

export const fileTypes: Record<string, ReturnType<typeof type>> = {
  png: type("image/png", "IMAGE", startsWith(0x89, 0x50, 0x4e, 0x47)),
  jpg: type("image/jpeg", "IMAGE", startsWith(0xff, 0xd8, 0xff)),
  jpeg: type("image/jpeg", "IMAGE", startsWith(0xff, 0xd8, 0xff)),
  gif: type("image/gif", "IMAGE", textAt(0, "GIF8")),
  webp: type("image/webp", "IMAGE", (d) => textAt(0, "RIFF")(d) && textAt(8, "WEBP")(d)),

  webm: type("audio/webm", "AUDIO", startsWith(0x1a, 0x45, 0xdf, 0xa3)),
  ogg: type("audio/ogg", "AUDIO", textAt(0, "OggS")),
  m4a: type("audio/mp4", "AUDIO", textAt(4, "ftyp")),
  mp3: type("audio/mpeg", "AUDIO", (d) => textAt(0, "ID3")(d) || (d[0] === 0xff && (d[1] & 0xe0) === 0xe0)),
  wav: type("audio/wav", "AUDIO", (d) => textAt(0, "RIFF")(d) && textAt(8, "WAVE")(d)),

  pdf: type("application/pdf", "DOCUMENT", textAt(0, "%PDF")),
  txt: type("text/plain", "DOCUMENT", plainText),
  md: type("text/markdown", "DOCUMENT", plainText),
  csv: type("text/csv", "DOCUMENT", plainText),
  zip: type("application/zip", "DOCUMENT", zip),
  docx: type(`${office}.wordprocessingml.document`, "DOCUMENT", zip),
  xlsx: type(`${office}.spreadsheetml.sheet`, "DOCUMENT", zip),
  pptx: type(`${office}.presentationml.presentation`, "DOCUMENT", zip),
  doc: type("application/msword", "DOCUMENT", oldOffice),
  xls: type("application/vnd.ms-excel", "DOCUMENT", oldOffice),
  ppt: type("application/vnd.ms-powerpoint", "DOCUMENT", oldOffice),
};
