import { expect, test } from "@playwright/test";

test.describe("hero (Figma 4:60)", () => {
  test("headline, honest subcopy and Get started CTA", async ({ page }) => {
    await page.goto("/");
    const hero = page.getByTestId("hero");
    await expect(hero.getByRole("heading", { level: 1 })).toHaveText("Simple, Honest Loans for Your Financial Needs.");
    await expect(hero).toContainText("see the total you repay, every fee and each payment before you accept");
    await expect(hero.getByRole("link", { name: "Get started" })).toHaveAttribute("href", /\/signup$/);
    await expect(hero).not.toContainText(/bank|trusted by|happy customers|\d+K\+/i);
  });

  test("illustration and globe are the design's SVGs, sized and loaded", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    const hero = page.getByTestId("hero");
    for (const name of ["hero-bank.svg", "hero-globe.svg"]) {
      const img = hero.locator(`img[src="/images/figma/${name}"]`);
      await expect(img).toHaveAttribute("width", /\d+/);
      await expect(img).toHaveAttribute("height", /\d+/);
      expect(await img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
    }
    // Figma frame 26:14 is 644.5 × 421 at 1440 px.
    const bank = await hero.locator('img[src="/images/figma/hero-bank.svg"]').boundingBox();
    expect(Math.round(bank!.width)).toBe(645);
    expect(Math.round(bank!.height)).toBe(421);
  });

  test("globe turns with motion and stays still with reduced motion", async ({ browser }) => {
    const moving = await browser.newPage();
    await moving.goto("/");
    expect(await moving.locator(".fw-globe").evaluate((el) => getComputedStyle(el).animationName)).toBe("fw-globe-spin");
    await moving.close();

    const context = await browser.newContext({ reducedMotion: "reduce" });
    const still = await context.newPage();
    await still.goto("/");
    expect(await still.locator(".fw-globe").evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
    await context.close();
  });
});
