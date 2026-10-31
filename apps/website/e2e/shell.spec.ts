import { expect, test } from "@playwright/test";

import { BRAND } from "../src/content/brand";
import { LEGAL } from "../src/content/legal";
import { VIEWPORTS, expectNoHorizontalScroll, seriousAxeViolations } from "./helpers";

for (const vp of VIEWPORTS) {
  test.describe(`shell at ${vp.width}px`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test("design navbar, footer legal line, no horizontal scroll, axe clean", async ({ page }) => {
      await page.goto("/");

      const header = page.getByRole("banner");
      if (vp.width < 1024) {
        await header.getByText("Menu", { exact: true }).click();
      }
      const nav = header.getByRole("navigation", { name: "Main" }).filter({ visible: true });
      for (const label of ["Home", "Services", "How we work?", "About Us"]) {
        await expect(nav.getByRole("link", { name: label, exact: true })).toBeVisible();
      }
      await expect(header.getByRole("link", { name: "Sign in" }).filter({ visible: true })).toHaveAttribute("href", /\/signin$/);
      await expect(header.getByRole("link", { name: "Apply now" }).filter({ visible: true })).toHaveAttribute("href", /\/signup$/);
      await expect(header).toContainText(BRAND.name);

      // Legal minimum: one line in the footer's bottom bar (UMRA GL 19.1).
      const footer = page.getByRole("contentinfo");
      const legal = footer.getByTestId("footer-legal");
      await expect(legal).toContainText(`${BRAND.name} is operated by ${LEGAL.entityName}, licensed by UMRA, licence no. ${LEGAL.umraLicence}`);
      await expect(legal).toContainText("Loans subject to an assessment of your ability to repay.");
      await expect(legal).toContainText(String(new Date().getFullYear()));

      await expectNoHorizontalScroll(page);
      expect(await seriousAxeViolations(page)).toEqual([]);
    });
  });
}
