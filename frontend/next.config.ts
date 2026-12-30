import type { NextConfig } from "next";

const backend = process.env.BACKEND_URL ?? "http://localhost:5000";
const assistant = process.env.AI_SERVICE_URL ?? "http://localhost:8000";

const nextConfig: NextConfig = {
  // hide the dev-only "N" badge, it covered buttons. Errors still show.
  devIndicators: false,
  // lets the dev server be opened through a test tunnel on a phone
  allowedDevOrigins: ["*.trycloudflare.com"],
  // Only used when the website calls "/api" instead of the backend's own
  // address, so that one address serves everything (npm run dev:phone).
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${backend}/api/:path*` },
      { source: "/socket.io", destination: `${backend}/socket.io/` },
      { source: "/ai/:path*", destination: `${assistant}/:path*` },
    ];
  },
};

export default nextConfig;
