import { expect, type BrowserContext, type Page, type TestInfo } from "@playwright/test";
import path from "node:path";

// Playwright compiles specs to CommonJS, so require.resolve is available.
const AXE_PATH = require.resolve("axe-core/axe.min.js");

interface AxeViolation {
  id: string;
  impact: string | null;
  help: string;
  nodes: { target: string[] }[];
}

/** Runs axe-core (WCAG 2.0/2.1/2.2 A + AA) and returns serious/critical violations. */
export async function seriousAxeViolations(page: Page): Promise<AxeViolation[]> {
  await page.addScriptTag({ path: AXE_PATH });
  const violations = await page.evaluate(async () => {
    // @ts-expect-error axe is injected above
    const result = await window.axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    });
    return result.violations as AxeViolation[];
  });
  return violations.filter((v) => v.impact === "serious" || v.impact === "critical");
}

export async function expectAxeClean(page: Page) {
  const violations = await seriousAxeViolations(page);
  expect(violations.map((v) => `${v.id}: ${v.help} @ ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
}

export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

/** Saves a full-page screenshot as e2e/screenshots/<name>-<360|1280>.png. */
export async function snap(page: Page, testInfo: TestInfo, name: string) {
  const viewport = page.viewportSize()!;
  // Grow the viewport to the page height so fixed bars (bottom tabs) sit where a phone shows them.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: viewport.width, height: Math.max(height, viewport.height) });
  await page.screenshot({
    path: path.join(__dirname, "screenshots", `${name}-${viewport.width}.png`),
    animations: "disabled",
  });
  await page.setViewportSize(viewport);
  void testInfo;
}

/** Signs in as an onboarded borrower known to e2e/mock-backend.mjs (session cookie set directly). */
export async function signInAsBorrower(context: BrowserContext, baseURL: string | undefined) {
  await context.addCookies([
    { name: "lw_session", value: "e2e-borrower-session-token", url: baseURL ?? "http://localhost:3100" },
  ]);
}

export async function mockJson(page: Page, pattern: string, body: unknown, status = 200) {
  await page.route(pattern, (route) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }),
  );
}
