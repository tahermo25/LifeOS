import type { NextConfig } from "next";

// LifeOS is fully per-user and dynamic, so Cache Components / partial
// prefetching are turned off: every page reads the auth session.
const nextConfig: NextConfig = {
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
