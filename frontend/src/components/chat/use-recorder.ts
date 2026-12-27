import { useEffect, useRef, useState } from "react";

// Records a voice note with the microphone.

const MAX_SECONDS = 120;

// each browser can record a different format
const formats = [
  { mime: "audio/webm", extension: "webm" },
  { mime: "audio/ogg", extension: "ogg" },
  { mime: "audio/mp4", extension: "m4a" },
];

export function useRecorder(onRecorded: (file: File) => void) {
  const [seconds, setSeconds] = useState<number | null>(null); // null = not recording
  const [error, setError] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const keep = useRef(false);
  const starting = useRef(false);

  // "save" false means throw the recording away
  const stop = (save: boolean) => {
    keep.current = save;
    if (recorder.current?.state === "recording") recorder.current.stop();
  };

  const start = async () => {
    if (starting.current || recorder.current?.state === "recording") return;
    starting.current = true;
    setError("");
    try {
      const format = formats.find((f) => MediaRecorder.isTypeSupported(f.mime));
      if (!format) throw new Error("unsupported");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: Blob[] = [];
      const next = new MediaRecorder(stream, { mimeType: format.mime });
      let passed = 0;
      const timer = setInterval(() => {
        passed += 1;
        setSeconds(passed);
        if (passed >= MAX_SECONDS) stop(true);
      }, 1000);

      next.ondataavailable = (e) => chunks.push(e.data);
      next.onstop = () => {
        clearInterval(timer);
        stream.getTracks().forEach((track) => track.stop()); // turns the mic light off
        setSeconds(null);
        if (keep.current) {
          const stamp = new Date().toISOString().slice(11, 19).replaceAll(":", "-");
          onRecorded(new File(chunks, `voice-${stamp}.${format.extension}`, { type: format.mime }));
        }
      };

      keep.current = false;
      recorder.current = next;
      next.start();
      setSeconds(0);
    } catch {
      setError("Could not use the microphone. Please allow it in your browser.");
    } finally {
      starting.current = false;
    }
  };

  // leaving the page stops the microphone
  useEffect(() => () => stop(false), []);

  return { seconds, error, start, stop };
}
