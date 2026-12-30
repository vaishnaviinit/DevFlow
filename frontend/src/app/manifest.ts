import type { MetadataRoute } from "next";

// Makes DevFlow installable on a phone ("Add to Home Screen"). An iPhone
// only allows push notifications for an installed website.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "DevFlow",
    short_name: "DevFlow",
    description: "Projects, tasks and your team in one place.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#1f6b47",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
