import { expect, type BrowserContext, type Page, type TestInfo } from "@playwright/test";
import { createRequire } from "node:module";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

// The package is ESM ("type": "module"), so specs have no require or __dirname of their own.
const AXE_PATH = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const E2E_DIR = path.dirname(fileURLToPath(import.meta.url));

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
    path: path.join(E2E_DIR, "screenshots", `${name}-${viewport.width}.png`),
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

export async function setTheme(page: Page, theme: "light" | "dark") {
  await page.addInitScript((t) => localStorage.setItem("lw-theme", t), theme);
}

/** Signs in as an onboarded borrower who has not verified their identity yet. */
export async function signInAsUnverified(context: BrowserContext, baseURL: string | undefined) {
  await context.addCookies([
    { name: "lw_session", value: "e2e-unverified-session-token", url: baseURL ?? "http://localhost:3100" },
  ]);
}

/** Signs in as an onboarded, verified borrower whose borrowing is frozen (ADR 0007). */
export async function signInAsFrozen(context: BrowserContext, baseURL: string | undefined) {
  await context.addCookies([
    { name: "lw_session", value: "e2e-frozen-session-token", url: baseURL ?? "http://localhost:3100" },
  ]);
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typed = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typed));
  return Buffer.concat([len, typed, crc]);
}

/**
 * A plain RGB PNG generated at test time (an "ID card": a coloured card with a stripe), so no
 * binary fixtures are committed. Big enough for the 600 px short-side rule.
 */
export function makePng(width = 1000, height = 640, rgb: [number, number, number] = [34, 209, 114]): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // RGB
  const row = Buffer.alloc(1 + width * 3);
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y++) {
    const stripe = y < height * 0.18;
    for (let x = 0; x < width; x++) {
      row[1 + x * 3] = stripe ? 7 : rgb[0];
      row[2 + x * 3] = stripe ? 33 : rgb[1];
      row[3 + x * 3] = stripe ? 60 : rgb[2];
    }
    rows.push(Buffer.from(row));
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", zlib.deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
