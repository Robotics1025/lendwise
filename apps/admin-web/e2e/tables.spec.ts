import { expect, test, type Page } from "@playwright/test";

import { checkBothThemes, signIn } from "./helpers";

/** Waits until a page's lists and cards have loaded (no skeletons, no busy tables). */
async function settled(page: Page) {
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
  await expect(page.locator("[data-slot=skeleton]")).toHaveCount(0);
}

test("customers: the members page with paging and the summary panel", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, "admin");
  await page.goto("/customers");
  await expect(page.getByRole("heading", { level: 1, name: /^Customers \(\d+\)$/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "ID checks" })).toContainText("Verified");
  await expect(page.getByText("Showing 1–10")).toBeVisible();
  await settled(page);
  await checkBothThemes(page, "redesign/customers");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("Showing 11–20")).toBeVisible();
});

test("requests: applications in the list card", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, "admin");
  await page.goto("/requests");
  await expect(page.getByRole("heading", { level: 2, name: /^All open \(\d+\)$/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Page 2" })).toBeVisible({ visible: page.viewportSize()!.width >= 640 });
  await settled(page);
  await checkBothThemes(page, "redesign/requests");
});
