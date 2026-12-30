# File Sharing

> Images, documents, and voice notes in chat.
> Related: [chat.md](chat.md) · [deployment.md](deployment.md)

---

## Limits and Types

| Rule | Value |
|---|---|
| Size | 10 MB per file |
| Files per message | 5 |
| Uploads | 40 per user in 10 minutes |
| Voice note | 2 minutes |
| Images | png, jpg, gif, webp |
| Audio | webm, ogg, m4a, mp3, wav |
| Documents | pdf, txt, md, csv, zip, doc, docx, xls, xlsx, ppt, pptx |

HTML and SVG are refused because they can run scripts.

---

## Storage Limit

All files of one workspace together may take `STORAGE_LIMIT_MB` (default 200 MB). This covers chat, groups, direct messages, and whiteboard pictures. When the limit is reached, uploads are refused until files are deleted. Members see the current use under **Workspace settings**, or at `GET /api/workspaces/:id/files/usage`.

Deleting a message frees its space. A picture stays counted after it is removed from a whiteboard, or after the board is deleted.

The limit is per workspace, not for the whole server. When choosing it, keep the size of the storage service in mind.

---

## Virus Scanning

### Built-in checks

These are always on and need no installation:

- A `zip`, `docx`, `xlsx`, or `pptx` file that contains a Windows program (such as `.exe`, `.bat`, `.msi`, or `.jar`) is refused.
- A `docx`, `xlsx`, or `pptx` file that contains macros is refused.
- A file of these types whose contents cannot be listed is refused as damaged.

These checks are not an antivirus. They do not look inside nested zips or old Office formats (`doc`, `xls`, `ppt`).

### ClamAV

For real virus scanning, run [ClamAV](https://www.clamav.net/) next to the backend. It is free and open source, and files are never sent to an outside service.

1. Install ClamAV. On Ubuntu: `sudo apt install clamav-daemon`. On Windows, use the installer from the ClamAV website.
2. Download the virus definitions with `freshclam`, and keep it running so they stay current.
3. In `clamd.conf`, set `TCPSocket 3310` and `TCPAddr 127.0.0.1`, then start `clamd`.
4. Set `CLAMAV_HOST=127.0.0.1` in `backend/.env` and restart the backend.

While `CLAMAV_HOST` is set, an upload is refused if the scanner does not answer. Scanning is never skipped silently. Leave the setting empty to switch ClamAV off. Do not expose port 3310 to the internet, because it has no password.

---

## How It Works

1. `POST /api/workspaces/:id/files?name=<file name>` with the raw file as `application/octet-stream`. Members only.
2. The server checks the extension and the first bytes, scans the file, checks the storage limit, then saves the file under a random name.
3. `chat:send` includes the returned ids in `attachmentIds`. Only the uploader's unsent files from that workspace can be attached.
4. `GET /api/files/:fileId` returns the file to workspace members. An unsent file is visible only to its uploader. A file sent in a [direct message](chat.md#direct-messages) is visible only to the two people in that conversation.

Downloads require the access token, so the website fetches the file and shows it from a local object URL. No token appears in a URL.

Deleting a message deletes its files.

---

## Storage

Files are stored in one of two places, chosen by `backend/.env`:

| Setting | Where files go |
|---------|----------------|
| `S3_BUCKET` empty | The server's disk, in `UPLOAD_DIR` (default `backend/uploads`, excluded from git) |
| `S3_BUCKET` set | A private bucket in any S3-compatible service, such as Supabase Storage |

Cloud storage also needs `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, and
`S3_SECRET_ACCESS_KEY`. Keep the bucket private: members download through the
backend, which checks their permission. Never commit the keys.

To copy files that were saved on disk before switching, run
`npm run files:upload` in `backend/`. It keeps the local copies. A file that is
not found in the bucket is still looked up on disk.

Use cloud storage in production, because many hosting platforms erase local
files on restart. Back up file storage together with the database.

A file that was uploaded but never sent or placed on a board is deleted after 24
hours. The backend checks when it starts and then every hour.

