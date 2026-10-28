import { expect, test } from "@playwright/test";

import { checkBothThemes, isPhone, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL, "admin");
});

const PAGES: [string, string, string | RegExp][] = [
  ["home", "/", /Good (morning|afternoon|evening), Grace/],
  ["applications", "/applications", "Applications"],
  ["application-review", "/applications/app-1001", /Application app-1001/],
  ["application-decided", "/applications/app-0990", /Application app-0990/],
  ["id-checks", "/id-checks", "ID checks"],
  ["id-check-review", "/id-checks/acc-sarah", "Sarah Namutebi"],
  ["products", "/products", "Products"],
  ["product-detail", "/products/salary-advance", "salary-advance"],
  ["staff", "/staff", "Staff"],
  ["coming-soon", "/audit-log", "Audit log"],
];

for (const [name, url, heading] of PAGES) {
  test(`${name}: renders, axe clean and no sideways scroll in light and dark`, async ({ page }) => {
    await page.goto(url);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(page.getByTestId("loading")).toHaveCount(0);
    if (name === "id-check-review") {
      for (const img of await page.getByRole("img", { name: /of Sarah Namutebi/ }).all()) await expect(img).toHaveJSProperty("complete", true);
    }
    await checkBothThemes(page, name);
  });
}

test("navigation: sidebar on desktop, drawer on phones; role-aware items", async ({ page }) => {
  await page.goto("/applications");
  if (isPhone(page)) {
    await expect(page.getByTestId("sidebar")).toBeHidden();
    await page.getByRole("button", { name: "Open menu" }).click();
    const drawer = page.getByRole("dialog", { name: "Menu" });
    await expect(drawer.getByRole("link", { name: "Applications" })).toHaveAttribute("aria-current", "page");
    await expect(drawer.getByRole("link", { name: "Staff" })).toBeVisible();
    await checkBothThemes(page, "nav-drawer");
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
  } else {
    const nav = page.getByTestId("sidebar");
    await expect(nav.getByRole("link", { name: "Applications" })).toHaveAttribute("aria-current", "page");
    for (const label of ["Home", "ID checks", "Products", "Staff", "Loans", "Audit log"]) await expect(nav.getByRole("link", { name: new RegExp(`^${label}`) })).toBeVisible();
  }
});

test("search opens an application by id and pages by name", async ({ page }) => {
  await page.goto("/");
  const box = page.getByRole("combobox").filter({ visible: true });
  await box.fill("1003");
  await expect(page.getByRole("option", { name: /app-1003/ })).toBeVisible();
  await box.press("Enter");
  await expect(page).toHaveURL(/\/applications\/app-1003$/);
  await page.getByRole("combobox").filter({ visible: true }).fill("staff");
  await page.getByRole("option", { name: /Staff/ }).click();
  await expect(page).toHaveURL(/\/staff$/);
});
