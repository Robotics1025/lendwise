import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3102);
const MOCK_BACKEND_PORT = Number(process.env.E2E_BACKEND_PORT ?? 3199);

/**
 * E2E runs against a production build (`next build && next start`) so the page-weight budget is
 * measured on real output. The lending backend is replaced by e2e/mock-backend.mjs (fixtures only).
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: `node e2e/mock-backend.mjs ${MOCK_BACKEND_PORT}`,
      url: `http://localhost:${MOCK_BACKEND_PORT}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 20_000,
    },
    {
      command: `npm run build && npx next start --port ${PORT}`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 240_000,
      env: {
        BACKEND_URL: `http://localhost:${MOCK_BACKEND_PORT}`,
        LENDWISE_ALLOW_PLACEHOLDERS: "1",
      },
    },
  ],
});
