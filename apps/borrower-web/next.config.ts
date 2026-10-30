import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // @lendwise/ui ships TypeScript source from the npm workspace.
  transpilePackages: ["@lendwise/ui"],
  // app/global-not-found.tsx answers unmatched URLs with a plain 404, outside the (portal) layout.
  experimental: { globalNotFound: true },
};

export default nextConfig;
