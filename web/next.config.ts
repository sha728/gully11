import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A production build can live next to the dev server's .next (NEXT_DIST_DIR=.next-prod).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // The home page points agents at its plain-text descriptions, and varies by Accept
  // because middleware.ts serves it as Markdown on request.
  async headers() {
    return [{
      source: "/",
      headers: [
        { key: "Link", value: '</llms.txt>; rel="describedby"; type="text/plain", </index.md>; rel="alternate"; type="text/markdown"' },
        { key: "Vary", value: "Accept" },
      ],
    }];
  },
};

export default nextConfig;
