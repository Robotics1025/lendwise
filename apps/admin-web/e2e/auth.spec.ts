import { expect, test } from "@playwright/test";

import { checkBothThemes, signIn } from "./helpers";

test("signed-out visitors go to /signin?next= and land back after signing in", async ({ page }) => {
  await page.goto("/applications?view=mine");
  await expect(page).toHaveURL(/\/signin\?next=%2Fapplications%3Fview%3Dmine$/);
  await expect(page.getByRole("heading", { name: "LendWise staff sign-in" })).toBeVisible();
  await expect(page.getByText(/google/i)).toHaveCount(0);
  await expect(page.getByRole("link", { name: /sign up/i })).toHaveCount(0);
  await checkBothThemes(page, "signin");

  await page.getByLabel("Work email").fill("officer@lendwise.test");
  await page.getByLabel("Password", { exact: true }).fill("wrong-password-1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "don't match a staff account" })).toBeVisible();

  await page.getByLabel("Password", { exact: true }).fill("correct-horse-1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/applications\?view=mine$/);
  await expect(page.getByRole("heading", { name: "Applications" })).toBeVisible();
  const cookie = (await page.context().cookies()).find((c) => c.name === "lw_staff_session");
  expect(cookie?.httpOnly).toBe(true);
  expect(await page.evaluate(() => document.cookie)).not.toContain("lw_staff_session");
});

test("a deactivated account gets a clear message", async ({ page }) => {
  await page.goto("/signin");
  await page.getByLabel("Work email").fill("disabled@lendwise.test");
  await page.getByLabel("Password", { exact: true }).fill("correct-horse-1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "This account has been deactivated" })).toBeVisible();
});

test("an off-site next is ignored", async ({ page }) => {
  await page.goto("/signin?next=https://evil.example/");
  await page.getByLabel("Work email").fill("officer@lendwise.test");
  await page.getByLabel("Password", { exact: true }).fill("correct-horse-1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/localhost:\d+\/$/);
});

test("a borrower account sees 'This portal is for LendWise staff'", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, "borrower");
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "This portal is for LendWise staff" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
  await checkBothThemes(page, "not-staff");
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/signin$/);
});

test("invite link: set a password and go straight in", async ({ page }) => {
  await page.goto("/set-password?token=valid-invite-token-1234567890");
  await expect(page.getByRole("heading", { name: "Choose your password" })).toBeVisible();
  await checkBothThemes(page, "set-password");
  await page.getByLabel("New password", { exact: true }).fill("correct-horse-1");
  await page.getByLabel("Confirm password", { exact: true }).fill("correct-horse-1");
  await page.getByRole("button", { name: "Set password and sign in" }).click();
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  await expect(page.getByRole("heading", { name: /Good (morning|afternoon|evening), Ann/ })).toBeVisible();
});

test("an expired invite link explains what to do", async ({ page }) => {
  await page.goto("/set-password?token=expired-invite-token-000000");
  await page.getByLabel("New password", { exact: true }).fill("correct-horse-1");
  await page.getByLabel("Confirm password", { exact: true }).fill("correct-horse-1");
  await page.getByRole("button", { name: "Set password and sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "expired or was already used" })).toBeVisible();
});

test("log out clears the session", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, "officer");
  await page.goto("/");
  await page.locator("summary").click();
  await page.locator("details[open]").getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/signin$/);
  await page.goto("/applications");
  await expect(page).toHaveURL(/\/signin\?next=%2Fapplications$/);
});
