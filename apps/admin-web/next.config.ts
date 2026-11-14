import path from "node:path";
import { fileURLToPath } from "node:url";

import type { NextConfig } from "next";

// NEXT_OUTPUT=standalone builds the self-contained Node server used by the Cloud Run container
// (apps/admin-web/Dockerfile, ADR 0020). The OpenNext Cloudflare build (`npm run cf:build`) runs
// without it and is unchanged. Tracing starts at the repository root so the npm workspace
// packages (@lendwise/ui and friends) are copied into .next/standalone.
const standalone = process.env.NEXT_OUTPUT === "standalone";
const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");

const nextConfig: NextConfig = {
  ...(standalone ? { output: "standalone" as const, outputFileTracingRoot: repoRoot } : {}),
  // @lendwise/ui ships TypeScript source from the npm workspace.
  transpilePackages: ["@lendwise/ui"],
  // `next dev` would otherwise write an AGENTS.md into this app; the repository has its own.
  agentRules: false,
  // Old console URLs from before the redesign. The query string is passed on, so
  // /applications?view=mine opens /requests?view=mine and /id-checks?status=verified keeps its tab.
  // Temporary (307) while the redesign settles, so a browser does not cache them for good.
  async redirects() {
    return [
      { source: "/applications", destination: "/requests", permanent: false },
      { source: "/applications/:id", destination: "/requests/applications/:id", permanent: false },
      { source: "/id-checks", destination: "/requests?tab=id-checks", permanent: false },
      { source: "/id-checks/:id", destination: "/requests/id-checks/:id", permanent: false },
      { source: "/support", destination: "/chats", permanent: false },
      { source: "/support/:id", destination: "/chats/:id", permanent: false },
    ];
  },
};

export default nextConfig;
