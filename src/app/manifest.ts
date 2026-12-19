import type { MetadataRoute } from "next";

/** Makes SynqAI installable: it opens straight into the chat, in its own window. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/chat",
    name: "SynqAI",
    short_name: "SynqAI",
    description: "Every free AI model, one chat. When one runs out, the next takes over.",
    start_url: "/chat",
    scope: "/",
    display: "standalone",
    background_color: "#090d10",
    theme_color: "#090d10",
    categories: ["productivity", "utilities"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Quota", url: "/dashboard", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Add keys", url: "/setup", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
