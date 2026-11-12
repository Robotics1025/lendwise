import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
