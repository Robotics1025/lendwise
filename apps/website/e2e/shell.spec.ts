import { expect, test } from "@playwright/test";

import { BRAND } from "../src/content/brand";
import { LEGAL } from "../src/content/legal";
import { VIEWPORTS, expectNoHorizontalScroll, seriousAxeViolations } from "./helpers";

for (const vp of VIEWPORTS) {
  test.describe(`shell at ${vp.width}px`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test("regulatory strip, header nav, legal footer, no horizontal scroll, axe clean", async ({ page }) => {
      await page.goto("/");

      const strip = page.getByRole("region", { name: "Regulatory information" });
      await expect(strip).toBeVisible();
      await expect(strip).toContainText("Uganda Microfinance Regulatory Authority");
      await expect(strip).toContainText(LEGAL.umraLicence);

      const header = page.getByRole("banner");
      if (vp.width < 1024) {
        await header.getByText("Menu", { exact: true }).click();
      }
      const nav = header.getByRole("navigation", { name: "Main" }).filter({ visible: true });
      for (const label of ["Home", "About", "How it works", "Loans", "Contact"]) {
        await expect(nav.getByRole("link", { name: label, exact: true })).toBeVisible();
      }
      await expect(header.getByRole("link", { name: "Sign in" }).filter({ visible: true })).toBeVisible();
      await expect(header.getByRole("link", { name: "Apply now" }).filter({ visible: true })).toBeVisible();
      await expect(header).toContainText(BRAND.name);

      const footer = page.getByRole("contentinfo");
      for (const [field, value] of Object.entries(LEGAL)) {
        await expect(footer.locator(`[data-legal="${field}"]`)).toContainText(value);
      }
      await expect(footer).toContainText("Loans subject to an assessment of your ability to repay")
      await expect(footer).toContainText(BRAND.tagline);

      await expectNoHorizontalScroll(page);
      expect(await seriousAxeViolations(page)).toEqual([]);
    });
  });
}

test("mobile shows a sticky bottom call to action", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/");
  const bar = page.getByTestId("mobile-cta-bar");
  await expect(bar).toBeVisible();
  await expect(bar.getByRole("link", { name: "Check your loan cost" })).toHaveAttribute("href", "#calculator");
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(bar).toBeHidden();
});
