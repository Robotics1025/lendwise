import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // @zenka/ui ships TypeScript source from the npm workspace.
  transpilePackages: ["@zenka/ui"],
  // Keep the dev-only Next.js badge out of the e2e screenshots.
  devIndicators: false,
};

export default nextConfig;
