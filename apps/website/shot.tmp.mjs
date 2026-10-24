// usage: node shot.mjs <url> <outdir> <prefix> [fullPage]
import { chromium } from "@playwright/test";
const [url, out, prefix, full] = process.argv.slice(2);
const browser = await chromium.launch();
for (const w of [360, 1280]) {
  const page = await browser.newPage({ viewport: { width: w, height: w < 600 ? 780 : 900 } });
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/${prefix}-${w}.png`, fullPage: full === "1" });
  await page.close();
}
await browser.close();
