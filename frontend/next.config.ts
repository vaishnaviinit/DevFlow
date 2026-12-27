import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // move the dev-only "N" badge so it does not cover the user name
  devIndicators: { position: "bottom-right" },
};

export default nextConfig;
