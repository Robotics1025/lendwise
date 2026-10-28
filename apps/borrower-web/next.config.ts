import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // @lendwise/ui ships TypeScript source from the npm workspace.
  transpilePackages: ["@lendwise/ui"],
  // Keep the dev-only Next.js badge out of the e2e screenshots.
  devIndicators: false,
  webpack: (config, { dev }) => {
    if (dev) {
      // Screenshots and traces written during e2e runs must not trigger a dev rebuild: a rebuild
      // mid-test races Next's manifest reads ("Unexpected end of JSON input").
      config.watchOptions = {
        ...config.watchOptions,
        ignored: ["**/node_modules/**", "**/.git/**", "**/.next/**", "**/e2e/**", "**/test-results/**", "**/playwright-report/**"],
      };
    }
    return config;
  },
};

export default nextConfig;
