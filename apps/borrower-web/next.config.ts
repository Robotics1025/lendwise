import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // @zenka/ui ships TypeScript source from the npm workspace.
  transpilePackages: ["@zenka/ui"],
};

export default nextConfig;
