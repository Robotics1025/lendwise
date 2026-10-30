import { createRequire } from "node:module";
import { expect, type Page } from "@playwright/test";

// The package is ESM ("type": "module"), so specs have no require of their own.
const AXE_PATH = createRequire(import.meta.url).resolve("axe-core/axe.min.js");

export const VIEWPORTS = [
  { name: "mobile", width: 360, height: 780 },
  { name: "desktop", width: 1280, height: 900 },
] as const;

interface AxeViolation { id: string; impact: string | null; help: string; nodes: { target: string[] }[] }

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

export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}
