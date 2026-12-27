"use client";

import { useEffect, useState } from "react";
import { downloadFile } from "@/lib/api";
import type { Attachment } from "@/lib/types";
import { Modal } from "../ui";

// Shows one shared file: a picture, a voice note or a document.

export const sizeText = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

// Downloads the file (with our login) and gives a local address for it.
function useFileUrl(id: string, wanted: boolean) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!wanted) return;
    let created = "";
    let gone = false;
    downloadFile(id)
      .then((blob) => {
        if (gone) return;
        created = URL.createObjectURL(blob);
        setUrl(created);
      })
      .catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
      if (created) URL.revokeObjectURL(created); // free the memory
    };
  }, [id, wanted]);

  return { url, failed };
}

export function AttachmentView({ file }: { file: Attachment }) {
  const [zoomed, setZoomed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  // pictures and voice notes load by themselves, documents only when clicked
  const { url, failed } = useFileUrl(file.id, file.kind !== "DOCUMENT");

  const save = async () => {
    setBusy(true);
    setError(false);
    try {
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await downloadFile(file.id));
      link.download = file.fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch {
      setError(true);
    }
    setBusy(false);
  };

  if (failed) return <p className="text-xs text-clay">Could not load {file.fileName}</p>;

  if (file.kind === "IMAGE") {
    return (
      <>
        <button onClick={() => setZoomed(true)} className="cursor-zoom-in" aria-label={`Open ${file.fileName}`}>
          {url ? (
            // a local address, next/image cannot use it
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt={file.fileName} className="max-h-60 max-w-full rounded-xl border border-line" />
          ) : (
            <span className="block h-32 w-48 animate-pulse rounded-xl bg-line" />
          )}
        </button>
        {zoomed && (
          <Modal title={file.fileName} onClose={() => setZoomed(false)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={file.fileName} className="max-h-[65vh] w-full object-contain" />
            <button onClick={save} className="mt-3 cursor-pointer text-sm font-semibold text-forest hover:underline">
              Download
            </button>
          </Modal>
        )}
      </>
    );
  }

  if (file.kind === "AUDIO") {
    return url ? (
      <audio controls src={url} className="h-10 w-72 max-w-full" aria-label={file.fileName} />
    ) : (
      <span className="block h-10 w-72 animate-pulse rounded-full bg-line" />
    );
  }

  return (
    <button
      onClick={save}
      disabled={busy}
      className="flex max-w-full cursor-pointer items-center gap-3 rounded-xl border border-line bg-card px-3 py-2 text-left hover:border-forest"
    >
      <span className="rounded-lg bg-teal px-2 py-1.5 text-[10px] font-bold uppercase text-white">
        {file.fileName.split(".").pop()}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold">{file.fileName}</span>
        <span className="block text-xs text-muted">
          {error ? "Download failed, click to retry" : busy ? "Downloading..." : `${sizeText(file.size)} · Download`}
        </span>
      </span>
    </button>
  );
}
