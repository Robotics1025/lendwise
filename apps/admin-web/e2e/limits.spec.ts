import { expect, test } from "@playwright/test";

import { checkBothThemes, signIn } from "./helpers";

test("limit policy page: versions, placeholder seed and maker-checker publish", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, "maker");
  await page.goto("/settings/limits");
  await expect(page.getByRole("heading", { level: 1, name: "Borrowing limits" })).toBeVisible();
  const v1 = page.getByTestId("policy-1");
  const v2 = page.getByTestId("policy-2");
  await expect(v1.getByTestId("placeholder-chip")).toHaveText("Placeholder, needs client approval");
  await expect(v1.getByText("Published", { exact: true })).toBeVisible();
  await expect(v2.getByText("Draft", { exact: true })).toBeVisible();
  await expect(v2.getByTestId("placeholder-chip")).toHaveCount(0);
  const publish = v2.getByRole("button", { name: "Publish…" });
  await expect(publish).toBeDisabled();
  await expect(v2.getByText("you drafted this version, so a different product approver must publish it")).toBeVisible();
  await checkBothThemes(page, "redesign/limit-policy");

  await v2.getByRole("button", { name: "Edit draft" }).click();
  const editor = page.getByRole("dialog", { name: "Change draft limit policy 2" });
  await expect(editor.getByLabel("Level 1 limit (UGX)")).toHaveValue("150000");
  await checkBothThemes(page, "redesign/limit-policy-editor");
});

test("a different approver may publish a draft policy", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, "admin");
  await page.goto("/settings/limits");
  await page.getByTestId("policy-2").getByRole("button", { name: "Publish…" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Publish limit policy 2?" });
  await expect(dialog.getByRole("button", { name: "Publish policy" })).toBeEnabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
});

test("decision screen shows the borrower's limit and opens the borrower limit panel", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, "admin");
  await page.goto("/requests/applications/app-1001");
  await expect(page.getByTestId("review-limit")).toHaveText("UGX 400,000");
  await expect(page.getByText("Borrower limit · level 3")).toBeVisible();
  await expect(page.getByTestId("above-limit")).toContainText("above this borrower's current limit of UGX 400,000");
  await page.getByRole("button", { name: /View borrowing limit and history/ }).click();
  await expect(page.getByRole("tab", { name: "Borrowing limit" })).toHaveAttribute("aria-selected", "true");
  const panel = page.getByTestId("limit-panel");
  await expect(panel.getByTestId("panel-limit")).toHaveText("UGX 400,000");
  await expect(panel.getByText("Policy · level 3")).toBeVisible();
  await expect(panel.getByTestId("limit-history").getByRole("listitem")).toHaveCount(3);
  await checkBothThemes(page, "borrower-limit-panel");
});

test("a frozen borrower and a day-term application", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, "officer");
  await page.goto("/requests/applications/app-1003");
  await expect(page.getByTestId("review-limit")).toHaveText("UGX 100,000 (frozen)");
  await expect(page.getByText("This borrower's borrowing is frozen.")).toBeVisible();
  await expect(page.getByText("14 days").first()).toBeVisible();
  // Loan officers can view but not adjust.
  await page.getByRole("button", { name: /View borrowing limit and history/ }).click();
  await expect(page.getByTestId("limit-panel").getByText("Frozen", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Adjust limit" })).toHaveCount(0);
});

test("limits not set up: a calm notice instead of an error", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, "admin");
  await page.goto("/requests/applications/app-unverified");
  await expect(page.getByTestId("review-limit")).toHaveText("Not set up");
  await expect(page.getByTestId("limits-not-set-up")).toContainText("Borrowing limits aren't set up yet");
});

test("credit managers adjust a limit with a reason and a confirmation step", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, "admin");
  await page.goto("/requests/applications/app-1004");
  await page.getByRole("button", { name: /View borrowing limit and history/ }).click();
  await page.getByRole("button", { name: "Adjust limit" }).click();
  const dialog = page.getByRole("dialog", { name: "Adjust borrowing limit" });
  await dialog.getByLabel("New limit (UGX)").fill("250000");
  await dialog.getByLabel("Reason").fill("ok");
  await dialog.getByRole("button", { name: "Review change" }).click();
  await expect(dialog.getByText(/at least 5 characters/)).toBeVisible();
  await checkBothThemes(page, "adjust-limit-dialog");
  await dialog.getByLabel("Reason").fill("Payslips verified by the credit committee");
  await dialog.getByRole("button", { name: "Review change" }).click();
  const confirm = page.getByRole("dialog", { name: "Confirm the new limit" });
  await expect(confirm.getByTestId("adjust-confirm")).toContainText("UGX 250,000");
  await checkBothThemes(page, "adjust-limit-confirm");
  await confirm.getByRole("button", { name: "Confirm adjustment" }).click();
  await expect(page.getByText(/Limit set to UGX 250,000/)).toBeVisible();
  const panel = page.getByTestId("limit-panel");
  await expect(panel.getByText("Manual", { exact: true })).toBeVisible();
  await expect(panel.getByTestId("limit-history").getByRole("listitem").first()).toContainText("Payslips verified by the credit committee");
});

test("publishing a product above the cap shows the backend's blocking rate_above_cap", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, "admin");
  await page.goto("/settings/products/quick-loan");
  await expect(page.getByText("7–30 days · One payment").first()).toBeVisible();
  await page.getByRole("button", { name: "Publish version 2" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Publish quick-loan version 2?" });
  await expect(dialog.getByTestId("publish-cap-warning")).toContainText("3.1% a month is above the 2.8% money-lender cap");
  await dialog.getByLabel("Approval reference").fill("CRC-2026-20");
  await dialog.getByRole("button", { name: "Publish version" }).click();
  await expect(dialog.getByTestId("publish-problem")).toHaveText(
    "Blocked: the monthly interest rate is above the legal cap of 2.8% a month. Lower the rate in a new draft before publishing.",
  );
});

test("the product terms form restricts style and basis by term unit", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, "pm");
  await page.goto("/settings/products");
  await page.getByRole("button", { name: "New product" }).click();
  const dialog = page.getByRole("dialog", { name: "New loan product" });
  await dialog.getByRole("combobox", { name: "Term unit" }).click();
  await page.getByRole("option", { name: "Days" }).click();
  await dialog.getByRole("combobox", { name: "Repayment" }).click();
  await expect(page.getByRole("option")).toHaveText(["One payment at the end"]);
  await page.keyboard.press("Escape");
  await dialog.getByRole("combobox", { name: "Interest worked out on" }).click();
  await expect(page.getByRole("option")).toHaveText(["The amount lent (flat)"]);
  await page.keyboard.press("Escape");
  const add = dialog.getByLabel("Add a term in days");
  for (const t of ["7", "14", "30"]) {
    await add.fill(t);
    await add.press("Enter");
  }
  await expect(dialog.getByTestId("allowed-terms").getByRole("listitem")).toHaveText(["7 days", "14 days", "30 days"]);
  await checkBothThemes(page, "redesign/product-terms-day");
});
