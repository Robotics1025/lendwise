import { expect, test, type Response } from "@playwright/test";

const KB = 1024;

/**
 * Budget raised from 300 KB to 420 KB for the Figma design (measured 2026-10-31: ~396 KB).
 * The design specifies four type families, self-hosted as WOFF2: Inter 47 KB, Raleway 42 KB,
 * DM Sans 36 KB, Poppins 8 KB (133 KB together, against two families before), and its hero needs
 * the bank illustration (22 KB) and the dotted globe (25 KB, already reduced from 1.4 MB / 106 KB
 * gzipped). The React/vinext runtime (~140 KB) is unchanged.
 */
const BUDGET_KB = 420;

test(`first load is ≤ ${BUDGET_KB} KB transferred`, async ({ page }) => {
  const responses: Response[] = [];
  page.on("response", (r) => responses.push(r));
  await page.goto("/");
  await page.waitForLoadState("networkidle");

  let total = 0;
  for (const response of responses) {
    const sizes = await response.request().sizes();
    total += sizes.responseBodySize + sizes.responseHeadersSize;
  }
  console.log(`first-load transfer: ${(total / KB).toFixed(1)} KB`);
  expect(total).toBeLessThanOrEqual(BUDGET_KB * KB);
});
