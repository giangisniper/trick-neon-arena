import type { NextConfig } from "next";

/**
 * Dev only: allow opening the dev server from a phone on the same Wi-Fi.
 * Without this Next.js answers 403 to the HMR socket and dev assets for any
 * non-localhost origin, so the page's JavaScript never hydrates: the hamburger
 * does nothing and the 3D views never start. Extra hosts: DEV_ORIGINS=a.b,c.d
 */
const allowedDevOrigins = [
  "192.168.*.*",
  "10.*.*.*",
  "172.*.*.*",
  "*.local",
  ...(process.env.DEV_ORIGINS?.split(",").map((h) => h.trim()).filter(Boolean) ?? []),
];

const nextConfig: NextConfig = {
  allowedDevOrigins,
  experimental: {
    agentFeedback: true,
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
