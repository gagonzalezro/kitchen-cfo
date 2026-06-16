import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Kitchen CFO",
    short_name: "Kitchen CFO",
    description: "Find where your kitchen is losing money.",
    start_url: "/prep",
    display: "standalone",
    background_color: "#0b0f0e",
    theme_color: "#1F7A63",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}
