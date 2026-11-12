import { expect, test, type Page } from "@playwright/test";

import { checkBothThemes, signIn, TOKENS } from "./helpers";

type Who = keyof typeof TOKENS;

/** Waits until a page's lists and cards have loaded (no skeletons, no busy tables). */
async function settled(page: Page) {
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
  await expect(page.locator("[data-slot=skeleton]")).toHaveCount(0);
}

const PAGES: [name: string, who: Who, url: string, heading: string | RegExp, ready?: (page: Page) => Promise<void>][] = [
  ["loans", "admin", "/loans", "Loans", async (p) => void (await expect(p.getByRole("table", { name: "All loans" }).getByText("Sarah Namutebi")).toBeVisible())],
  ["loans-payments", "admin", "/loans?tab=payments", "Loans", async (p) => void (await expect(p.getByRole("table", { name: "Payments" })).toBeVisible())],
  ["loans-late", "admin", "/loans?tab=late", "Loans", async (p) => void (await expect(p.getByRole("table", { name: "Late payers" }).getByText("Esther Auma")).toBeVisible())],
  ["loan-detail", "admin", "/loans/loan-2033", "Loan loan-2033"],
  ["settings", "admin", "/settings", "Settings"],
  ["settings-products", "admin", "/settings/products", "Products"],
  ["settings-product", "admin", "/settings/products/salary-advance", "Salary advance"],
  ["settings-limits", "maker", "/settings/limits", "Borrowing limits"],
  ["settings-staff", "admin", "/settings/staff", "Staff"],
  ["settings-audit-log", "admin", "/settings/audit-log", "Audit log", async (p) => void (await expect(p.getByRole("table", { name: "Audit log entries" })).toBeVisible())],
  ["settings-reports", "admin", "/settings/reports", "Reports", async (p) => void (await expect(p.getByRole("region", { name: "Lent out" })).toContainText("UGX"))],
];

for (const [name, who, url, heading, ready] of PAGES) {
  test(`${name}: renders, axe clean and no sideways scroll in light and dark`, async ({ page, context, baseURL }) => {
    await signIn(context, baseURL, who);
    await page.goto(url);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    if (ready) await ready(page);
    await settled(page);
    await checkBothThemes(page, `redesign/${name}`);
  });
}

test("loan payments: operations check an open payment with the provider", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, "ops");
  await page.goto("/loans/loan-2033");
  await page.getByRole("tab", { name: /Payments/ }).click();
  await expect(page.getByText("Card checkout expired (unpaid after 30 minutes)", { exact: false })).toBeVisible();
  await expect(page.getByText(/Mobile money from \*+456/).first()).toBeVisible();
  await checkBothThemes(page, "redesign/loan-payments");
  await page.getByRole("button", { name: /Check with provider/ }).click();
  const dialog = page.getByRole("alertdialog", { name: "Check this payment with the provider?" });
  await dialog.getByRole("button", { name: "Check now" }).click();
  await expect(page.getByText("Checked with the provider").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Check with provider/ })).toHaveCount(0);
});

test("loan: operations are told when sending money is switched off", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, "ops");
  await page.goto("/loans/loan-2039");
  await page.getByRole("button", { name: "Send the money again" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Send the money again?" });
  await expect(dialog).toContainText("UGX 490,000");
  await checkBothThemes(page, "redesign/loan-send-money");
  await dialog.getByRole("button", { name: "Send again" }).click();
  await expect(dialog.getByRole("alert")).toContainText("sending is switched off");
});

test("loans: other roles read without the operations buttons", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, "officer");
  await page.goto("/loans/loan-2041");
  await expect(page.getByText(/Operations staff can send it/)).toBeVisible();
  await expect(page.getByRole("button", { name: /Send the money/ })).toHaveCount(0);
});
