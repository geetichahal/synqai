import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The landing page arrives in Step 8; until then "/" opens the chat.
  redirects() {
    return [{ source: "/", destination: "/chat", permanent: false }];
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
