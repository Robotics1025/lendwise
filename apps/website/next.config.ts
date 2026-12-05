import type { NextConfig } from "next";

// `npm run build:static` (Firebase Hosting) exports plain HTML; `npm run build` is a Worker.
const staticExport = process.env.LENDWISE_STATIC_EXPORT === "1";

const nextConfig: NextConfig = {
  // @lendwise/ui ships TypeScript source from the npm workspace.
  transpilePackages: ["@lendwise/ui"],
  poweredByHeader: false,
  devIndicators: false,
  ...(staticExport ? { output: "export" as const } : {}),
};

export default nextConfig;
