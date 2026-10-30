import { cloudflare } from "@cloudflare/vite-plugin";
import vinext from "vinext";
import { defineConfig } from "vite";

// vinext builds this Next.js app with Vite into a Cloudflare Worker (wrangler.jsonc).
// Runbook: docs/deploy/cloudflare.md.
export default defineConfig({
  plugins: [vinext(), cloudflare({ viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] } })],
});
