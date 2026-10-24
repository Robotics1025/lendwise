// usage: node shot.tmp.mjs <url> <outdir> <prefix> [selector]
import { chromium } from "@playwright/test";
const [url, out, prefix, selector] = process.argv.slice(2);
const browser = await chromium.launch();
for (const w of [360, 1280]) {
  const page = await browser.newPage({ viewport: { width: w, height: w < 600 ? 780 : 900 } });
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  if (selector) await page.locator(selector).first().screenshot({ path: `${out}/${prefix}-${w}.png` });
  else await page.screenshot({ path: `${out}/${prefix}-${w}.png`, fullPage: true });
  await page.close();
}
await browser.close();
