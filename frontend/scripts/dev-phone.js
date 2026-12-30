// Starts the website so that one public address is enough for a phone: the
// website passes /api, /socket.io and /ai on to the local services.
// See docs/notifications.md, "Testing on a phone".

// plain Node script, so require() is the normal way here
/* eslint-disable @typescript-eslint/no-require-imports */
const { spawn } = require("child_process");

spawn(process.execPath, [require.resolve("next/dist/bin/next"), "dev"], {
  stdio: "inherit",
  env: { ...process.env, NEXT_PUBLIC_API_URL: "/api", NEXT_PUBLIC_AI_URL: "/ai" },
}).on("exit", (code) => process.exit(code ?? 0));
