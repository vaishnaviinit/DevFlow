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

## How It Works

1. `POST /api/workspaces/:id/files?name=<file name>` with the raw file as `application/octet-stream`. Members only.
2. The server checks the extension and the first bytes, then saves the file under a random name.
3. `chat:send` includes the returned ids in `attachmentIds`. Only the uploader's unsent files from that workspace can be attached.
4. `GET /api/files/:fileId` returns the file to workspace members. An unsent file is visible only to its uploader.

Downloads require the access token, so the website fetches the file and shows it from a local object URL. No token appears in a URL.

Deleting a message deletes its files.

---

## Storage

Files are stored on the server's disk in `UPLOAD_DIR` (default `backend/uploads`, excluded from git). Back up this folder together with the database. Many hosting platforms erase local files on restart, so use object storage before deploying.

Not built: virus scanning, a per-workspace storage limit, and cleanup of files that were uploaded but never sent.
