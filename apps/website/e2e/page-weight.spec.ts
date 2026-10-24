import { expect, test, type Response } from "@playwright/test";

const KB = 1024;

test("first load is ≤ 300 KB transferred", async ({ page }) => {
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
  expect(total).toBeLessThanOrEqual(300 * KB);
});
