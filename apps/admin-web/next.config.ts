import path from "node:path";
import { fileURLToPath } from "node:url";

import type { NextConfig } from "next";

// NEXT_OUTPUT=standalone builds the self-contained Node server used by the Cloud Run container
// (apps/admin-web/Dockerfile, ADR 0020). Tracing starts at the repository root so the npm workspace
// packages (@lendwise/ui and friends) are copied into .next/standalone.
const standalone = process.env.NEXT_OUTPUT === "standalone";
const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");

const nextConfig: NextConfig = {
  ...(standalone ? { output: "standalone" as const, outputFileTracingRoot: repoRoot } : {}),
  // @lendwise/ui ships TypeScript source from the npm workspace.
  transpilePackages: ["@lendwise/ui"],
  // `next dev` would otherwise write an AGENTS.md into this app; the repository has its own.
  agentRules: false,
  // Old console URLs from before the Figma rebuild, sent to their new pages.
  async redirects() {
    return [
      { source: "/requests", destination: "/applications", permanent: false },
      { source: "/requests/applications/:id", destination: "/applications?open=:id", permanent: false },
      { source: "/id-checks", destination: "/customers/identity", permanent: false },
      { source: "/chats", destination: "/support", permanent: false },
      { source: "/chats/:id", destination: "/support?ticket=:id", permanent: false },
    ];
  },
};

export default nextConfig;
