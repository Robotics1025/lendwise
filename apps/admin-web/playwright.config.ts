import { defineConfig, devices } from "@playwright/test";

// Never 3000-3002 (developers' live servers) or the borrower suite's 3100/8799.
const PORT = Number(process.env.E2E_PORT ?? 3130);
const MOCK_BACKEND_PORT = Number(process.env.MOCK_BACKEND_PORT ?? 8796);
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
    { name: "desktop-1280", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } } },
    { name: "mobile-360", use: { ...devices["Desktop Chrome"], viewport: { width: 360, height: 740 } } },
  ],
  webServer: [
    {
      command: `node e2e/mock-backend.mjs`,
      url: `http://localhost:${MOCK_BACKEND_PORT}/health`,
      env: { MOCK_BACKEND_PORT: String(MOCK_BACKEND_PORT) },
      // Never attach to some other process that happens to hold the port.
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      // The production Next.js build (ADR 0019), served by `next start` against the mock backend.
      // BACKEND_URL is read at request time by the /api proxies and the server pages.
      command: `npx next build && npx next start --port ${PORT}`,
      url: `${baseURL}/signin`,
      env: { BACKEND_URL: `http://localhost:${MOCK_BACKEND_PORT}`, NEXT_TELEMETRY_DISABLED: "1" },
      reuseExistingServer: false,
      timeout: 400_000,
    },
  ],
});
