import { expect, test } from "@playwright/test";

import { seriousAxeViolations } from "./helpers";

test.describe("light and dark mode", () => {
  test("follows the operating system on first visit", async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: "dark" });
    const page = await context.newPage();
    await page.goto("/");
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await context.close();
  });

  test("toggle switches theme, persists across reloads, and stays accessible", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    const html = page.locator("html");
    await expect(html).not.toHaveClass(/\bdark\b/);

    const toggle = page.getByTestId("theme-toggle").filter({ visible: true });
    await expect(toggle).toHaveAttribute("aria-label", "Switch to dark mode");
    await toggle.click();
    await expect(html).toHaveClass(/\bdark\b/);
    await expect(toggle).toHaveAttribute("aria-label", "Switch to light mode");

    await page.reload();
    await expect(html).toHaveClass(/\bdark\b/);
    // Body follows the dark surface token, not the light one.
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(bg).toBe("rgb(19, 35, 56)");

    await page.evaluate(() => document.querySelectorAll("[data-reveal]").forEach((el) => el.classList.add("is-revealed")));
    expect(await seriousAxeViolations(page)).toEqual([]);
  });

  test("Sign in goes to the portal sign-in page", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    await expect(page.locator("header").getByRole("link", { name: "Sign in" }).filter({ visible: true })).toHaveAttribute(
      "href",
      /\/signin$/,
    );
  });
});
