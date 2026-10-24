import { expect, test } from "@playwright/test";

import { LEGAL } from "../src/content/legal";

test.describe("hero", () => {
  test("headline, product-driven subcopy, CTAs and regulator badge", async ({ page }) => {
    await page.goto("/");
    const hero = page.getByTestId("hero");
    const heading = hero.getByRole("heading", { level: 1 });
    await expect(heading).toHaveText("Get the Right Loan for a Brighter Tomorrow");
    await expect(hero.getByText("Fast • Simple • Secure")).toBeVisible();

    // Range, term and rate come from the published product (mock backend), not JSX literals.
    await expect(hero).toContainText("UGX 100,000 – 5,000,000");
    await expect(hero).toContainText("1 to 12 months");
    await expect(hero).toContainText("2.5% a month (30% a year) on a reducing balance");
    await expect(hero.getByTestId("hero-checklist")).toContainText("Loan up to UGX 5,000,000");

    await expect(hero.getByRole("link", { name: "Apply now" })).toHaveAttribute("href", /\/apply$/);
    await expect(hero.getByRole("link", { name: "How it works" })).toHaveAttribute("href", "#how-it-works");
    await expect(hero.getByRole("link", { name: "Check your loan cost" })).toHaveAttribute("href", "#calculator");

    const badge = hero.getByTestId("regulator-badge");
    await expect(badge).toContainText("Licensed by UMRA");
    await expect(badge).toContainText(LEGAL.umraLicence);

    await expect(hero).not.toContainText(/trusted by|happy customers|\d+K\+/i);
  });

  test("phone journey loops through four frames and pauses off-screen", async ({ page }) => {
    await page.goto("/");
    const phone = page.getByTestId("phone-journey");
    await expect(phone).toHaveAttribute("data-playing", "true");
    await expect(phone.locator(".pj-frame")).toHaveCount(4);
    await expect(phone).toContainText("UGX 750,000 sent to MTN 0772");
    await expect(phone).toContainText("Payment received. Thank you.");
    const animation = await phone.locator(".pj-frame").first().evaluate((el) => getComputedStyle(el).animationName);
    expect(animation).not.toBe("none");

    await page.evaluate(() => {
      const spacer = document.createElement("div");
      spacer.style.height = "3000px";
      document.body.append(spacer);
      window.scrollTo(0, document.body.scrollHeight);
    });
    await expect(phone).toHaveAttribute("data-playing", "false");
  });

  test("reduced motion shows a static frame 2 with no animation", async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.goto("/");
    const frames = page.getByTestId("phone-journey").locator(".pj-frame");
    const names = await frames.evaluateAll((els) => els.map((el) => getComputedStyle(el).animationName));
    expect(names).toEqual(["none", "none", "none", "none"]);
    const opacities = await frames.evaluateAll((els) => els.map((el) => getComputedStyle(el).opacity));
    expect(opacities).toEqual(["0", "1", "0", "0"]);
    await context.close();
  });

  test("hero image is small, sized and described", async ({ page }) => {
    const sizes: number[] = [];
    page.on("response", async (response) => {
      if (response.request().resourceType() === "image" && response.url().includes("hero")) {
        sizes.push((await response.body()).length);
      }
    });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    const img = page.getByTestId("hero").locator("img");
    await expect(img).toHaveCount(1);
    await expect(img).toHaveAttribute("alt", /.+/);
    await expect(img).toHaveAttribute("width", /\d+/);
    await expect(img).toHaveAttribute("height", /\d+/);
    // The photo must actually load (a 404 would also be "small").
    expect(await img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
    expect(sizes.length).toBeGreaterThan(0);
    // Real photography, pre-optimised: the largest responsive variant is ~29 KB.
    expect(sizes.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(35_000);
  });
});
