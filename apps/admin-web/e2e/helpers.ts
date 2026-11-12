import { expect, type BrowserContext, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

// The package is ESM ("type": "module"), so specs have no require or __dirname of their own.
const AXE_PATH = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const E2E_DIR = path.dirname(fileURLToPath(import.meta.url));

export const TOKENS = {
  admin: "e2e-admin-session-token",
  officer: "e2e-officer-session-token",
  auditor: "e2e-auditor-session-token",
  pm: "e2e-product-manager-token",
  maker: "e2e-maker-checker-token",
  borrower: "e2e-borrower-session-token",
  ops: "e2e-operations-session-token",
} as const;

interface AxeViolation {
  id: string;
  impact: string | null;
  help: string;
  nodes: { target: string[]; failureSummary?: string }[];
}

/** axe-core, WCAG 2.0/2.1/2.2 A + AA, every impact level. */
export async function expectAxeClean(page: Page) {
  if (!(await page.evaluate(() => "axe" in window))) await page.addScriptTag({ path: AXE_PATH });
  const violations = await page.evaluate(async () => {
    // @ts-expect-error injected above
    const result = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } });
    return result.violations as AxeViolation[];
  });
  expect(
    violations.map((v) => `${v.impact} ${v.id}: ${v.help} @ ${v.nodes.map((n) => `${n.target} [${(n.failureSummary ?? "").replace(/\s+/g, " ").slice(0, 200)}]`).join(", ")}`),
  ).toEqual([]);
}

export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

export async function signIn(context: BrowserContext, baseURL: string | undefined, who: keyof typeof TOKENS) {
  await context.addCookies([{ name: "lw_staff_session", value: TOKENS[who], url: baseURL ?? "http://localhost:3130" }]);
}

async function setTheme(page: Page, theme: "light" | "dark") {
  // Colour transitions (menu items, buttons) would let axe sample half-way colours: switch instantly.
  await page.addStyleTag({ content: "*, *::before, *::after { transition: none !important; }" });
  await page.evaluate((t) => document.documentElement.classList.toggle("dark", t === "dark"), theme);
}

/**
 * Checks the page in light and dark: axe clean and no sideways scroll in both, then saves
 * e2e/screenshots/<name>-<light|dark>-<width>.png. The console panel scrolls inside the frame on
 * desktop, so the viewport grows to the content first.
 */
export async function checkBothThemes(page: Page, name: string) {
  const viewport = page.viewportSize()!;
  // Instant theme switch: axe must not sample colours mid-transition.
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const theme of ["light", "dark"] as const) {
    await setTheme(page, theme);
    await expectNoHorizontalScroll(page);
    await expectAxeClean(page);
    const height = await page.evaluate(() => {
      const panel = document.querySelector("[data-console-scroll]") as HTMLElement | null;
      const inner = panel && getComputedStyle(panel).overflowY === "auto" ? panel.scrollHeight + panel.getBoundingClientRect().top : 0;
      return Math.max(document.documentElement.scrollHeight, inner);
    });
    await page.setViewportSize({ width: viewport.width, height: Math.min(Math.max(height, viewport.height), 4000) });
    await page.screenshot({ path: path.join(E2E_DIR, "screenshots", `${name}-${theme}-${viewport.width}.png`), animations: "disabled" });
    await page.setViewportSize(viewport);
  }
  await setTheme(page, "light");
}

export const isPhone = (page: Page) => page.viewportSize()!.width < 1024;
