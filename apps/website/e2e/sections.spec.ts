import { expect, test, type Page } from "@playwright/test";

import { VIEWPORTS, expectNoHorizontalScroll, seriousAxeViolations } from "./helpers";

const HEADINGS = ["Our Services", "How it works", "Frequently asked questions", "About us", "Ask us to contact you"];

// Honesty rules (spec §2 anti-goals, UMRA GL 21): no social proof or premature approval language.
const BANNED =
  /testimonial|happy customers|\d[\d,.]*\s*k?\+?\s*customers|trusted by|award|\brated\b|ratings?\b|pre-approved|guaranteed|fast approval|instant approval/i;

/** Scroll through the page so lazy images have loaded before checks that need them. */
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
}

test("only the design's sections, in the design's order", async ({ page }) => {
  await page.goto("/");
  const headings = await page.locator("main h2").allTextContents();
  expect(headings.map((h) => h.trim())).toEqual(HEADINGS);
  await expect(page.locator("#fees, #never-do, #complaints, #eligibility")).toHaveCount(0);
});

test("copy contains no testimonials, customer counts, awards, ratings or approval promises", async ({ page }) => {
  await page.goto("/");
  await scrollThrough(page);
  const text = await page.locator("body").innerText();
  expect(text).not.toMatch(BANNED);
  await expect(page.locator("blockquote")).toHaveCount(0);
});

test("service cards: Apply only for published products, Coming soon otherwise", async ({ page }) => {
  await page.goto("/");
  const loans = page.locator("#loans");
  await expect(loans.getByRole("heading", { level: 3 })).toHaveText(["Personal loan", "Business loan", "Quick loan"]);
  for (const id of ["personal-loan", "quick-loan"]) {
    const apply = page.getByTestId(`service-${id}`).getByRole("link", { name: /Apply now/ });
    await expect(apply).toHaveAttribute("href", /\/signup$/);
  }
  const business = page.getByTestId("service-business-loan");
  await expect(business).toContainText("Coming soon");
  await expect(business.getByRole("link")).toHaveCount(0);
  await expect(loans.getByRole("link", { name: "View more" })).toBeVisible();
  // No invented prices on the cards.
  await expect(loans).not.toContainText(/UGX|%/);
  for (const img of await loans.locator("img").all()) {
    expect(await img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  }
});

test("Apply now button fills green on hover (Loan CTA animated 0 → 1)", async ({ page }) => {
  await page.goto("/");
  const cta = page.getByTestId("service-personal-loan").getByRole("link", { name: /Apply now/ });
  const fillWidth = () => cta.evaluate((el) => parseFloat(getComputedStyle(el, "::before").width));
  expect(await fillWidth()).toBeLessThan(2);
  await cta.hover();
  await expect.poll(fillWidth).toBeGreaterThan(120);
});

test("how it works: four steps, no bank wording", async ({ page }) => {
  await page.goto("/");
  const steps = page.locator("#how-it-works ol > li");
  await expect(steps).toHaveCount(4);
  await expect(page.locator("#how-it-works")).not.toContainText(/\bbank\b/i);
});

test("FAQ answers open and close from the keyboard", async ({ page }) => {
  await page.goto("/");
  const button = page.locator("#faq button[aria-expanded]").first();
  await button.focus();
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Enter");
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Space");
  await expect(button).toHaveAttribute("aria-expanded", "false");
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
