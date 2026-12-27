import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // hide the dev-only "N" badge, it covered buttons. Errors still show.
  devIndicators: false,
};

export default nextConfig;
