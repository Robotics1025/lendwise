import { expect, test, type Page } from "@playwright/test";

import { BRAND } from "../src/content/brand";
import { LEGAL } from "../src/content/legal";
import { NEVER_DO } from "../src/content/never-do";
import { VIEWPORTS, expectNoHorizontalScroll, seriousAxeViolations } from "./helpers";

const HEADINGS = [
  "Our Loan Solutions",
  "Flexible Loans for a Better Future",
  `Why Choose ${BRAND.name}?`,
  "Our promises to you",
  "Our Commitment",
  "How it works",
  "Who can apply",
  "Fees, all of them",
  "Staying safe",
  "If you have trouble repaying",
  "Complaints",
  "Questions and answers",
  "Have Questions? Contact Us",
];

// Honesty rules (spec §2 anti-goals, UMRA GL 21): no social proof or premature approval language.
const BANNED =
  /testimonial|happy customers|\d[\d,.]*\s*k?\+?\s*customers|trusted by|award|\brated\b|ratings?\b|pre-approved|guaranteed|fast approval|instant approval/i;

/** Scroll through the page so one-time reveals have run before checks that need visible content. */
async function scrollThrough(page: Page) {
  await page.evaluate(async () => {
    document.documentElement.style.scrollBehavior = "auto"; // smooth scrolling would skip the reveals
    for (let y = 0; y < document.body.scrollHeight; y += 400) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 30));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(400);
  const hidden = await page.locator("[data-reveal]:not(.is-revealed)").count();
  expect(hidden, "every reveal ran before checking the page").toBe(0);
}

test("section headings appear in the agreed order", async ({ page }) => {
  await page.goto("/");
  const headings = await page.locator("main h2").allTextContents();
  expect(headings.map((h) => h.trim())).toEqual(HEADINGS);
});

test("copy contains no testimonials, customer counts, awards, ratings or approval promises", async ({ page }) => {
  await page.goto("/");
  await scrollThrough(page);
  const text = await page.locator("body").innerText();
  expect(text).not.toMatch(BANNED);
  await expect(page.locator("blockquote")).toHaveCount(0);
});

test("loan solutions mark only published products as available", async ({ page }) => {
  await page.goto("/");
  const loans = page.locator("#loans");
  const card = (name: string) => loans.getByRole("listitem").filter({ has: page.getByRole("heading", { name }) });
  await expect(card("Personal Loans")).toContainText("Available now");
  await expect(card("Quick Loans")).toContainText("Available now");
  for (const name of ["Business Loans", "Education Loans", "Emergency Loans"]) {
    await expect(card(name)).toContainText("Coming soon");
  }
  await expect(loans.locator("svg")).toHaveCount(5); // one real icon per card, no broken glyphs
  // Terms, amounts and rate come from each published product (term + term_unit, allowed_terms).
  await expect(page.getByTestId("loan-terms-quick-loan")).toContainText("From 7 days");
  await expect(page.getByTestId("loan-terms-quick-loan")).toContainText("UGX 50,000 – 2,000,000");
  await expect(page.getByTestId("loan-terms-personal-loan")).toContainText("1 to 12 months");
  await expect(page.getByTestId("loan-terms-business-loan")).toHaveCount(0);
});

test("repayment copy spans every published product's terms", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Flexible repayment, from 7 days to 12 months")).toBeVisible();
  await expect(page.getByText(/Choose from 7 days to 12 months/)).toBeVisible();
});

test("flexible loans block shows the product's maximum amount", async ({ page }) => {
  await page.goto("/");
  const stat = page.getByTestId("max-amount-stat");
  await expect(stat).toContainText("UGX 5,000,000");
  await expect(stat).toContainText("Maximum loan amount");
});

test("promises use the exact never-do wording and commitment rings carry icons", async ({ page }) => {
  await page.goto("/");
  const promises = page.locator("#never-do");
  for (const sentence of NEVER_DO) await expect(promises).toContainText(sentence.text);
  await expect(promises).toContainText("No hidden charges");
  const rings = page.getByTestId("commitment-ring");
  await expect(rings).toHaveCount(3);
  for (const ring of await rings.all()) await expect(ring.locator("svg")).toHaveCount(1);
});

test("contact cards show the legal contact values", async ({ page }) => {
  await page.goto("/");
  const contact = page.locator("#contact");
  await expect(contact.getByTestId("contact-email")).toContainText(LEGAL.email);
  await expect(contact.getByTestId("contact-phone")).toContainText(LEGAL.phone);
  await expect(contact.getByTestId("contact-office")).toContainText(LEGAL.address);
});

test("FAQ answers open and close from the keyboard", async ({ page }) => {
  await page.goto("/");
  const first = page.locator("#faq details").first();
  const summary = first.locator("summary");
  await summary.focus();
  await expect(first).not.toHaveAttribute("open", "");
  await page.keyboard.press("Enter");
  await expect(first).toHaveAttribute("open", "");
  await page.keyboard.press("Space");
  await expect(first).not.toHaveAttribute("open", "");
});

test("reduced motion: every section is visible with no reveal animation", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto("/");
  const reveals = page.locator("[data-reveal]");
  expect(await reveals.count()).toBeGreaterThan(5);
  const styles = await reveals.evaluateAll((els) =>
    els.map((el) => {
      const s = getComputedStyle(el);
      return { opacity: s.opacity, transform: s.transform, transition: s.transitionDuration };
    }),
  );
  for (const s of styles) {
    expect(s.opacity).toBe("1");
    expect(s.transform).toBe("none");
    expect(s.transition).toMatch(/^0s/);
  }
  await context.close();
});

test("with motion, reveals run once as sections scroll into view", async ({ page }) => {
  await page.goto("/");
  const last = page.locator("#contact [data-reveal]").first();
  await expect(last).toHaveCSS("opacity", "0");
  await last.scrollIntoViewIfNeeded();
  await expect(last).toHaveCSS("opacity", "1");
});

for (const vp of VIEWPORTS) {
  test(`full page at ${vp.width}px: no horizontal scroll, axe clean`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto("/");
    await scrollThrough(page);
    await expectNoHorizontalScroll(page);
    expect(await seriousAxeViolations(page)).toEqual([]);
  });
}
