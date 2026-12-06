import type { NextConfig } from "next";

// Every page in this storefront is rendered per request from live data served by the
// EcommerceDIL API (see lib/api.ts), so Cache Components / Partial Prefetching are off.
const nextConfig: NextConfig = {
  output: "standalone",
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
