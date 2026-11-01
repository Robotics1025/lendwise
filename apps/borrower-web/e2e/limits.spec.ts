import { expect, test, type Page } from "@playwright/test";

import {
  expectAxeClean,
  expectNoHorizontalScroll,
  mockJson,
  setTheme,
  signInAsBorrower,
  signInAsFrozen,
  snap,
} from "./helpers";

/** Radios are visually hidden inside their card or chip; click the visible label like a person. */
async function pick(page: Page, name: string | RegExp) {
  const radio = page.getByRole("radio", { name, exact: typeof name === "string" });
  await radio.locator("xpath=..").click();
  await expect(radio).toBeChecked();
}

test.describe("borrowing limit (ADR 0007)", () => {
  for (const theme of ["light", "dark"] as const) {
    test(`dashboard limit card shows the limit, ladder and how to increase (${theme})`, async ({ page, context, baseURL }, testInfo) => {
      await signInAsBorrower(context, baseURL);
      await setTheme(page, theme);
      await page.goto("/");
      await expect(page.getByTestId("limit-metric")).toContainText("UGX 1,000,000");
      await page.goto("/loans");
      const card = page.getByTestId("limit-card");
      await expect(card.getByRole("heading", { name: "Your borrowing limit" })).toBeVisible();
      await expect(card.getByTestId("limit-amount")).toHaveText("UGX 1,000,000");
      await expect(card.getByText("Level 5 of 6")).toBeVisible();
      await expect(card.getByTestId("limit-level-current")).toHaveAttribute("aria-current", "step");
      await expect(card.getByTestId("limit-how-to")).toHaveText("Repay on time to unlock UGX 2,000,000");
      await expectNoHorizontalScroll(page);
      await expectAxeClean(page);
      await card.screenshot({ path: `e2e/screenshots/limit-card-${theme}-${page.viewportSize()!.width}.png` });
      await snap(page, testInfo, `home-limit-${theme}`);
    });

    test(`apply wizard with the day product: day buttons and one payment (${theme})`, async ({ page, context, baseURL }, testInfo) => {
      await signInAsBorrower(context, baseURL);
      await setTheme(page, theme);
      await page.goto("/apply");
      const quick = page.getByRole("radio", { name: /Quick loan/ });
      await expect(quick).toHaveAccessibleName(/7–30 days, one payment · 2.5% a month/);
      await expect(page.getByRole("radio", { name: /Personal loan/ })).toHaveAccessibleName(/1–12 months/);
      await pick(page, /Quick loan/);
      await expect(page.getByTestId("borrow-up-to")).toHaveText(/You can borrow up to UGX 1,000,000/);
      await expect(page.getByLabel("Amount slider")).toHaveAttribute("max", "1000000");
      for (const label of ["7 days", "14 days", "30 days"]) await expect(page.getByRole("radio", { name: label, exact: true })).toBeAttached();
      await page.getByLabel("How much do you want to borrow?").fill("300000");
      await pick(page, "14 days");
      // Mock pricing (fixture): 300,000 × 2.5% × 14/30 = 3,500 interest, one payment 14 days out.
      await expect(page.getByTestId("quote-single")).toHaveText("One payment of UGX 303,500 on 11 Nov 2026");
      await expect(page.getByText("See the full repayment schedule")).toHaveCount(0);
      await expectNoHorizontalScroll(page);
      await expectAxeClean(page);
      await snap(page, testInfo, `apply-day-${theme}`);
    });
  }

  test("an amount above the limit at submit shows the limit and returns to the amount", async ({ page, context, baseURL }) => {
    await signInAsBorrower(context, baseURL);
    await mockJson(page, "**/api/loan-applications", { error: "amount_above_limit", detail: "x", limit: "700000" }, 422);
    await page.goto("/apply");
    await pick(page, /Quick loan/);
    await page.getByLabel("How much do you want to borrow?").fill("900000");
    await pick(page, "7 days");
    await expect(page.getByTestId("quote-single")).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click();
    await pick(page, /My own business/);
    await page.getByLabel("Monthly income").fill("1500000");
    await page.getByLabel("Repayments on other loans, each month").fill("0");
    await pick(page, "Rent");
    await page.getByLabel("How much could you comfortably repay each week?").fill("60000");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("checkbox", { name: "The information I've given is true." }).check();
    await page.getByRole("button", { name: "Submit application" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "You can borrow up to UGX 700,000 right now." })).toBeVisible();
    await expect(page.getByLabel("How much do you want to borrow?")).toBeFocused();
    await expect(page.getByTestId("borrow-up-to")).toHaveText(/UGX 700,000/);
  });

  test("a frozen borrower sees a calm explanation on the dashboard and in apply", async ({ page, context, baseURL }) => {
    await signInAsFrozen(context, baseURL);
    await page.goto("/");
    await expect(page.getByTestId("limit-metric")).toContainText("On hold for now");
    await page.goto("/loans");
    const card = page.getByTestId("limit-card");
    await expect(card.getByText("New loans are paused for now")).toBeVisible();
    await expect(card.getByRole("link", { name: /Contact Support/ })).toHaveAttribute("href", "/help#contact");
    await expectAxeClean(page);
    await page.goto("/apply");
    await expect(page.getByTestId("limit-frozen")).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
  });

  test("the limit card offers a retry when the limit cannot be loaded", async ({ page, context, baseURL }) => {
    await signInAsBorrower(context, baseURL);
    await mockJson(page, "**/api/me/borrowing-limit", { error: "backend_unavailable", detail: "down" }, 502);
    await page.goto("/loans");
    const card = page.getByTestId("limit-card");
    await expect(card.getByRole("alert")).toContainText("We couldn't load your borrowing limit");
    await page.unroute("**/api/me/borrowing-limit");
    await card.getByRole("button", { name: "Try again" }).click();
    await expect(card.getByTestId("limit-amount")).toHaveText("UGX 1,000,000");
  });
});
