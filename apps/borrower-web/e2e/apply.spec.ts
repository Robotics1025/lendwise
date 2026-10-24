import { expect, test, type Page } from "@playwright/test";

import { expectAxeClean, expectNoHorizontalScroll, setTheme, signInAsBorrower, snap } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signInAsBorrower(context, baseURL);
});

/** Radios are visually hidden inside their card or chip; click the visible label like a person. */
async function pick(page: Page, name: string | RegExp) {
  const radio = page.getByRole("radio", { name, exact: typeof name === "string" });
  await radio.locator("xpath=..").click();
  await expect(radio).toBeChecked();
}

async function openOverlay(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Welcome back/ })).toBeVisible();
  await page.getByRole("link", { name: "Apply for a new loan" }).click();
  const dialog = page.getByRole("dialog", { name: "Apply for a loan" });
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/\/apply$/);
  return dialog;
}

async function fillLoan(page: Page) {
  await pick(page, /Personal loan/);
  await page.getByLabel("How much do you want to borrow?").fill("1000000");
  await pick(page, "6");
  // The first quote compiles the proxy route in the dev server; allow for it.
  await expect(page.getByTestId("quote-total")).toHaveText("UGX 1,150,000", { timeout: 60_000 });
}

async function fillAbout(page: Page) {
  await pick(page, /My own business/);
  await page.getByLabel("Monthly income").fill("1500000");
  await page.getByLabel("Repayments on other loans, each month").fill("0");
  await pick(page, "Stock for my business");
  await page.getByLabel("How much could you comfortably repay each week?").fill("60000");
}

test("Apply opens as an overlay over the dashboard; Esc closes it and focus returns", async ({ page }) => {
  const dialog = await openOverlay(page);
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  await expect(dialog.getByText("Step 1 of 3 · Your loan")).toBeVisible();
  // The dashboard is still there underneath.
  await expect(page.getByRole("heading", { name: /Welcome back/ })).toBeAttached();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  await expect(page.getByRole("link", { name: "Apply for a new loan" })).toBeFocused();
});

test("closing after typing asks before discarding", async ({ page }) => {
  const dialog = await openOverlay(page);
  await pick(page, /Personal loan/);
  await page.getByLabel("How much do you want to borrow?").fill("250000");
  await page.keyboard.press("Escape");
  const ask = page.getByRole("alertdialog", { name: "Discard your application?" });
  await expect(ask).toBeVisible();
  await expect(page.getByRole("button", { name: "Keep editing" })).toBeFocused();
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(page.getByLabel("How much do you want to borrow?")).toHaveValue("250,000");
  await dialog.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/localhost:\d+\/$/);
});

test("Tab stays inside the overlay", async ({ page }) => {
  const dialog = await openOverlay(page);
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }
});

test("a direct visit to /apply renders the full page, not the overlay", async ({ page }) => {
  await page.goto("/apply");
  await expect(page.getByRole("heading", { level: 1, name: "Apply for a loan" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Step 1 of 3")).toBeVisible();
});

test("the wizard end to end in the overlay: quote, about you, review, submit", async ({ page, request }) => {
  const dialog = await openOverlay(page);
  await fillLoan(page);
  await expect(dialog.getByText("Amount you receive")).toBeVisible();
  await expect(dialog.getByText("Arrangement fee")).toBeVisible();
  await dialog.getByText("See the full repayment schedule").click();
  await expect(dialog.getByRole("table")).toContainText("25 Apr 2027");
  await dialog.getByRole("button", { name: "Continue" }).click();

  await expect(dialog.getByRole("heading", { name: "About you" })).toBeFocused();
  await expect(page).toHaveURL(/\/apply\?step=2$/);
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(dialog.getByRole("radio", { name: /Salary/ })).toBeFocused();
  await fillAbout(page);
  await dialog.getByRole("button", { name: "Continue" }).click();

  await expect(dialog.getByRole("heading", { name: "Review and submit" })).toBeVisible();
  // The browser back button returns to the previous step with answers kept.
  await page.goBack();
  await expect(dialog.getByRole("heading", { name: "About you" })).toBeVisible();
  await expect(page.getByLabel("Monthly income")).toHaveValue("1,500,000");
  await dialog.getByRole("button", { name: "Continue" }).click();

  await dialog.getByRole("button", { name: "Edit your loan" }).click();
  await expect(page.getByLabel("How much do you want to borrow?")).toHaveValue("1,000,000");
  await dialog.getByRole("button", { name: "Continue" }).click();
  await dialog.getByRole("button", { name: "Continue" }).click();

  await expect(dialog.getByText("This is an application, not a loan offer.", { exact: false })).toBeVisible();
  await dialog.getByRole("button", { name: "Submit application" }).click();
  await expect(page.getByRole("checkbox", { name: "The information I've given is true." })).toBeFocused();
  await page.getByRole("checkbox", { name: "The information I've given is true." }).check();
  await dialog.getByRole("button", { name: "Submit application" }).click();

  // The dev server may compile the status page on first visit.
  await expect(page).toHaveURL(/\/applications\/app-e2e-\d+\?submitted=1$/, { timeout: 60_000 });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Your application was sent.")).toBeVisible();

  const bodies = (await (await request.get("http://localhost:8799/__e2e/applications")).json()) as Record<string, unknown>[];
  const sent = bodies.find((b) => (b.applicant as { weekly_affordable_repayment?: string })?.weekly_affordable_repayment === "60000");
  expect(sent).toEqual({
    product_id: "personal-loan",
    product_version: 3,
    amount: "1000000",
    currency: "UGX",
    term_months: 6,
    applicant: {
      income_source: "business",
      monthly_income: "1500000",
      existing_loans: "0",
      purpose: "Stock for my business",
      weekly_affordable_repayment: "60000",
    },
  });
});

for (const theme of ["light", "dark"] as const) {
  test(`overlay and full page are accessible (${theme})`, async ({ page }, testInfo) => {
    await setTheme(page, theme);
    const dialog = await openOverlay(page);
    await fillLoan(page);
    await expectAxeClean(page);
    await page.screenshot({ path: `e2e/screenshots/apply-overlay-step1-${theme}-${page.viewportSize()!.width}.png` });
    await dialog.getByRole("button", { name: "Continue" }).click();
    await fillAbout(page);
    await expectAxeClean(page);
    await page.screenshot({ path: `e2e/screenshots/apply-overlay-step2-${theme}-${page.viewportSize()!.width}.png` });
    await dialog.getByRole("button", { name: "Continue" }).click();
    await expect(dialog.getByRole("heading", { name: "Review and submit" })).toBeVisible();
    await expectAxeClean(page);
    await page.screenshot({ path: `e2e/screenshots/apply-overlay-step3-${theme}-${page.viewportSize()!.width}.png` });

    await page.goto("/apply");
    await fillLoan(page);
    await expectNoHorizontalScroll(page);
    await expectAxeClean(page);
    await snap(page, testInfo, `apply-page-${theme}`);
  });
}
