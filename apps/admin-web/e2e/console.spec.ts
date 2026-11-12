import { expect, test } from "@playwright/test";

import { checkBothThemes, isPhone, signIn } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, baseURL, "admin");
});

const PAGES: [string, string, string | RegExp][] = [
  ["home", "/", /^Good (morning|afternoon|evening), Grace$/],
  ["requests", "/requests", "Requests"],
  ["application-review", "/requests/applications/app-1001", /Application app-1001/],
  ["application-decided", "/requests/applications/app-0990", /Application app-0990/],
  ["id-checks", "/requests?tab=id-checks", "Requests"],
  ["id-check-review", "/requests/id-checks/acc-sarah", "Sarah Namutebi"],
  ["products", "/products", "Products"],
  ["product-detail", "/products/salary-advance", "salary-advance"],
  ["staff", "/staff", "Staff"],
  ["portfolio", "/portfolio", "Portfolio"],
  ["chats", "/chats", "Chats"],
  ["chat-thread", "/chats/t-1", "Paid but the app still shows overdue"],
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

test("navigation: sidebar on desktop, drawer on phones; accordion submenus and badges", async ({ page }) => {
  await page.goto("/requests?view=mine");
  let nav = page.getByTestId("sidebar");
  if (isPhone(page)) {
    await expect(nav).toBeHidden();
    await page.getByRole("button", { name: "Open menu" }).click();
    nav = page.getByRole("dialog", { name: "Menu" });
  }
  const apps = nav.getByRole("button", { name: /^Applications/ });
  await expect(apps).toHaveAttribute("aria-expanded", "true");
  await expect(apps).toContainText("4");
  await expect(nav.getByRole("link", { name: "My queue" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("button", { name: /^ID checks/ })).toContainText("2");
  for (const label of ["Home", "Products", "Staff", "Audit log"]) await expect(nav.getByRole("link", { name: new RegExp(`^${label}`) })).toBeVisible();
  await expect(page.getByText(/LendWise Console v/).filter({ visible: true })).toBeVisible();
  if (isPhone(page)) {
    await checkBothThemes(page, "nav-drawer");
    await page.keyboard.press("Escape");
    await expect(nav).toBeHidden();
  }
});

test("Ctrl+K focuses search; the bell lists what needs attention", async ({ page }) => {
  await page.goto("/");
  const box = page.getByRole("combobox").filter({ visible: true });
  // Retry until the page has hydrated and the shortcut listener is attached.
  await expect(async () => {
    await page.keyboard.press("Control+k");
    await expect(box).toBeFocused({ timeout: 1000 });
  }).toPass();
  await page.keyboard.press("Escape");
  await page.locator("summary").filter({ hasText: "Notifications" }).click();
  await expect(page.getByRole("link", { name: /ID checks waiting for review/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /past the SLA/ })).toBeVisible();
});

test("search opens an application by id and pages by name", async ({ page }) => {
  await page.goto("/");
  const box = page.getByRole("combobox").filter({ visible: true });
  await box.fill("1003");
  await expect(page.getByRole("option", { name: /app-1003/ })).toBeVisible();
  await box.press("Enter");
  await expect(page).toHaveURL(/\/requests\/applications\/app-1003$/);
  await page.getByRole("combobox").filter({ visible: true }).fill("staff");
  await page.getByRole("option", { name: /Staff/ }).click();
  await expect(page).toHaveURL(/\/staff$/);
});
