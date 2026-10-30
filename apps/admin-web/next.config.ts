import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // @lendwise/ui ships TypeScript source from the npm workspace.
  transpilePackages: ["@lendwise/ui"],
};

export default nextConfig;
