import { expect, test } from "@playwright/test";

import { expectAxeClean, expectNoHorizontalScroll, setTheme, signInAsUnverified, snap } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signInAsUnverified(context, baseURL);
});

test("an unverified borrower sees the identity call to action and is sent to verify before applying", async ({ page }) => {
  await page.goto("/");
  const banner = page.getByTestId("identity-banner");
  await expect(banner).toHaveAttribute("data-status", "not_started");
  await expect(banner.getByRole("link", { name: "Verify now" })).toHaveAttribute("href", "/verify-identity");

  await page.goto("/apply");
  await expect(page).toHaveURL(/\/verify-identity\?next=apply$/);
  await expect(page.getByText("Before you apply, we need to confirm who you are.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Verify your identity" })).toBeVisible();

  await page.goto("/profile");
  await expect(page.getByRole("heading", { name: "Identity", exact: true })).toBeVisible();
  await expect(page.getByText("Not verified yet")).toBeVisible();
});

for (const theme of ["light", "dark"] as const) {
  test(`verify-identity page and dashboard banner are accessible (${theme})`, async ({ page }, testInfo) => {
    await setTheme(page, theme);
    await page.goto("/verify-identity");
    await expect(page.getByRole("heading", { name: "Verify your identity" })).toBeVisible();
    await page.getByText("Where do I find these numbers?").click();
    await expect(page.getByRole("img", { name: /National ID card/ })).toBeVisible();
    await page.getByRole("button", { name: "Save and continue" }).click();
    await expect(page.getByLabel("NIN (National Identification Number)")).toBeFocused();
    await expectNoHorizontalScroll(page);
    await expectAxeClean(page);
    await snap(page, testInfo, `verify-identity-${theme}`);

    await page.goto("/");
    await expect(page.getByTestId("identity-banner")).toBeVisible();
    await expectAxeClean(page);
    await snap(page, testInfo, `home-identity-banner-${theme}`);
  });
}
