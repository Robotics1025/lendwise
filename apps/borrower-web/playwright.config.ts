import { defineConfig, devices } from "@playwright/test";

// 3100, not 3000, so tests never reuse a developer's own portal server (which has no mock backend).
const PORT = Number(process.env.PORT ?? 3100);
const MOCK_BACKEND_PORT = 8799;
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  // The dev server compiles each route on first visit, which can take several seconds.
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
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      command: `npm run dev -- --port ${PORT}`,
      url: `${baseURL}/signin`,
      env: { BACKEND_URL: `http://localhost:${MOCK_BACKEND_PORT}` },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
