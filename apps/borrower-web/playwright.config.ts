import { defineConfig, devices } from "@playwright/test";

// Never 3000-3002 or 8000 (developers' live servers). Override with E2E_PORT / MOCK_BACKEND_PORT.
const PORT = Number(process.env.E2E_PORT ?? 3100);
const MOCK_BACKEND_PORT = Number(process.env.MOCK_BACKEND_PORT ?? 8799);
// Specs read this to call the mock backend's test hooks.
process.env.MOCK_BACKEND_PORT = String(MOCK_BACKEND_PORT);
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  timeout: 90_000,
  expect: { timeout: 20_000 },
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-360", use: { ...devices["Desktop Chrome"], viewport: { width: 360, height: 740 } } },
  ],
  webServer: [
    {
      command: "node e2e/mock-backend.mjs",
      url: `http://localhost:${MOCK_BACKEND_PORT}/health`,
      env: { MOCK_BACKEND_PORT: String(MOCK_BACKEND_PORT) },
      // Never attach to some other process that happens to hold the port.
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      // The production Worker build, served by workerd (`wrangler dev`, local only, no login), so
      // the tests run on the same runtime as Cloudflare. BACKEND_URL is a Worker var, as deployed.
      command:
        `npx vite build && npx wrangler dev --config dist/server/wrangler.json --port ${PORT} ` +
        `--inspector-port 0 --var BACKEND_URL:http://localhost:${MOCK_BACKEND_PORT}`,
      url: `${baseURL}/signin`,
      env: { WRANGLER_SEND_METRICS: "false" },
      reuseExistingServer: false,
      timeout: 400_000,
    },
  ],
});
