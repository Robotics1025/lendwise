import { expect, test, type Page } from "@playwright/test";

import { expectAxeClean, expectNoHorizontalScroll, isPhone, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL, "admin");
});

/** The menu: the sidebar on desktop, the sheet the SidebarTrigger opens on phones. */
async function openMenu(page: Page) {
  if (isPhone(page)) {
    await page.getByRole("banner").getByRole("button", { name: "Show or hide the menu" }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toBeVisible();
    return sheet.getByRole("navigation", { name: "Main" });
  }
  return page.getByRole("navigation", { name: "Main" });
}

test("home renders in the new shell, axe clean in light and dark, no sideways scroll", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: /^Welcome, Grace$/ })).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addStyleTag({ content: "*, *::before, *::after { transition: none !important; }" });
  for (const dark of [false, true]) {
    await page.evaluate((d) => document.documentElement.classList.toggle("dark", d), dark);
    await expectNoHorizontalScroll(page);
    await expectAxeClean(page);
  }
});

test("the menu points Loans and Settings at the new routes and marks the current tab", async ({ page }) => {
  await page.goto("/loans?tab=late");
  await expect(page.getByRole("heading", { level: 1, name: "Loans" })).toBeVisible();
  const nav = await openMenu(page);
  const late = nav.getByRole("link", { name: "Late payers" });
  await expect(late).toHaveAttribute("href", "/loans?tab=late");
  await expect(late).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Payments" })).toHaveAttribute("href", "/loans?tab=payments");
  await expect(nav.getByRole("link", { name: "All loans" })).not.toHaveAttribute("aria-current", "page");
  await nav.getByRole("button", { name: "Settings" }).click();
  for (const [label, href] of [
    ["All settings", "/settings"],
    ["Products", "/settings/products"],
    ["Borrowing limits", "/settings/limits"],
    ["Staff", "/settings/staff"],
    ["Audit log", "/settings/audit-log"],
    ["Reports", "/settings/reports"],
  ]) {
    await expect(nav.getByRole("link", { name: label, exact: true })).toHaveAttribute("href", href);
  }
  await nav.getByRole("link", { name: "Staff", exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/staff$/);
  await expect(page.getByRole("heading", { level: 1, name: "Staff" })).toBeVisible();
});

test("the SidebarTrigger collapses the menu to icons on desktop and remembers it", async ({ page }) => {
  test.skip(isPhone(page), "Phones use the sheet instead of the icon rail.");
  await page.goto("/settings");
  const sidebar = page.locator("[data-slot=sidebar][data-state]").first();
  await expect(sidebar).toHaveAttribute("data-state", "expanded");
  await page.getByRole("banner").getByRole("button", { name: "Show or hide the menu" }).click();
  await expect(sidebar).toHaveAttribute("data-state", "collapsed");
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Settings" })).toBeVisible();
  await page.reload();
  await expect(page.locator("[data-slot=sidebar][data-state]").first()).toHaveAttribute("data-state", "collapsed");
  await page.getByRole("banner").getByRole("button", { name: "Show or hide the menu" }).click();
  await expect(page.locator("[data-slot=sidebar][data-state]").first()).toHaveAttribute("data-state", "expanded");
});

test("breadcrumbs lead back to the Settings overview", async ({ page }) => {
  test.skip(isPhone(page), "Phones show only the page name.");
  await page.goto("/settings/products/salary-advance");
  await expect(page.getByRole("heading", { level: 1, name: "Salary advance" })).toBeVisible();
  const crumbs = page.getByRole("navigation", { name: "breadcrumb" });
  await crumbs.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
});

test("old addresses redirect to the new ones", async ({ page }) => {
  for (const [from, to] of [
    ["/payments?kind=repayment", /\/loans\?tab=payments&kind=repayment$/],
    ["/collections", /\/loans\?tab=late$/],
    ["/products", /\/settings\/products$/],
    ["/products/salary-advance", /\/settings\/products\/salary-advance$/],
    ["/limits", /\/settings\/limits$/],
    ["/staff", /\/settings\/staff$/],
    ["/staff/staff-officer", /\/settings\/staff$/],
    ["/audit-log", /\/settings\/audit-log$/],
    ["/portfolio", /\/settings\/reports$/],
  ] as const) {
    await page.goto(from);
    await expect(page).toHaveURL(to);
  }
});

test("search opens a settings page by name", async ({ page }) => {
  test.skip(isPhone(page), "Phones open search from its own button.");
  await page.goto("/");
  const box = page.getByRole("combobox").filter({ visible: true });
  await box.fill("1003");
  await expect(page.getByRole("option", { name: /app-1003/ })).toBeVisible();
  await box.press("Enter");
  await expect(page).toHaveURL(/\/requests\/applications\/app-1003$/);
  await page.getByRole("combobox").filter({ visible: true }).fill("staff");
  await page.getByRole("option", { name: /Staff/ }).first().click();
  await expect(page).toHaveURL(/\/settings\/staff$/);
});
