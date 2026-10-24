import { expect, test, type Page } from "@playwright/test";

import { expectAxeClean, expectNoHorizontalScroll, snap } from "./helpers";

async function setTheme(page: Page, theme: "light" | "dark") {
  await page.addInitScript((t) => localStorage.setItem("lw-theme", t), theme);
}

test.describe("sign up, confirm email, onboarding", () => {
  test("signed-out visitors are sent to log in; there is no dev sign-in any more", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/signin$/);
    expect((await page.request.get("/dev-sign-in")).status()).toBe(404);
  });

  for (const theme of ["light", "dark"] as const) {
    test(`sign-up page follows the Mailtrap layout (${theme})`, async ({ page }, testInfo) => {
      await setTheme(page, theme);
      await page.goto("/signup");
      await expect(page.getByRole("heading", { level: 1, name: "Create your free account" })).toBeVisible();
      await expect(page.getByText(/By creating a LendWise account, you agree/)).toBeVisible();
      // Firebase isn't configured in tests: the Google button explains itself instead of failing.
      await expect(page.getByRole("button", { name: /continue with google/i })).toBeDisabled();
      await expect(page.getByRole("button", { name: "Sign up with your email" })).toBeVisible();
      await expectNoHorizontalScroll(page);
      await expectAxeClean(page);
      await snap(page, testInfo, `signup-${theme}`);
    });
  }

  test("email sign-up leads to the confirm-your-email screen", async ({ page }, testInfo) => {
    await page.goto("/signup");
    await page.getByRole("button", { name: "Sign up with your email" }).click();
    await page.getByLabel("Email").fill("Jane@Example.com");
    await page.getByLabel("Password", { exact: true }).fill("correct-horse-1");
    await page.getByLabel("Confirm password", { exact: true }).fill("correct-horse-1");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/signup\/check-email\?email=jane%40example\.com$/);
    await expect(page.getByRole("heading", { name: "Confirm your email" })).toBeVisible();
    await expect(page.getByText("jane@example.com")).toBeVisible();
    await page.getByRole("button", { name: "Resend confirmation email" }).click();
    await expect(page.getByRole("status")).toHaveText("Sent. Check your inbox and spam folder.");
    await expectAxeClean(page);
    await snap(page, testInfo, "check-email");
  });

  test("the emailed link signs in and onboarding finishes setup", async ({ page }, testInfo) => {
    await page.goto("/verify-email?token=valid-verify-token-123456");
    await expect(page).toHaveURL(/\/onboarding$/);
    await expect(page.getByText("Step 1 of 3")).toBeVisible();
    await expectAxeClean(page);
    await snap(page, testInfo, "onboarding-step1");
    await page.getByLabel("Full name").fill("Jane Achieng");
    await page.getByLabel("Mobile money number").fill("0772 123 456");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText("Step 2 of 3")).toBeVisible();
    await expect(page.getByRole("checkbox", { name: /news and offers/i })).not.toBeChecked();
    await page.getByRole("checkbox", { name: /privacy notice/i }).check();
    await page.getByRole("checkbox", { name: /credit reference/i }).check();
    await snap(page, testInfo, "onboarding-step2");
    await page.getByRole("button", { name: "Agree and continue" }).click();
    await expect(page.getByRole("heading", { name: "You're all set, Jane" })).toBeVisible();
    await snap(page, testInfo, "onboarding-done");
  });

  test("an expired link offers a fresh one", async ({ page }) => {
    await page.goto("/verify-email?token=expired-verify-token-000000");
    await expect(page.getByRole("heading", { name: /expired or was already used/ })).toBeVisible();
  });
});

test.describe("log in", () => {
  test("log in page, wrong password, unconfirmed email", async ({ page }, testInfo) => {
    await page.goto("/signin");
    await expect(page.getByRole("heading", { level: 1, name: "Log in to LendWise" })).toBeVisible();
    await expectAxeClean(page);
    await snap(page, testInfo, "signin");

    await page.getByLabel("Email").fill("sarah@example.com");
    await page.getByLabel("Password", { exact: true }).fill("wrong-password");
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "don't match an account" })).toBeVisible();

    await page.getByLabel("Email").fill("unverified@example.com");
    await page.getByLabel("Password", { exact: true }).fill("correct-horse-1");
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Confirm your email first" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Resend confirmation email" })).toBeVisible();
  });

  test("an onboarded borrower lands on the requested page; outside links are ignored", async ({ page }) => {
    await page.goto("/signin?next=https://evil.example/phish");
    await page.getByLabel("Email").fill("sarah@example.com");
    await page.getByLabel("Password", { exact: true }).fill("correct-horse-1");
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page).toHaveURL(/localhost:\d+\/$/);
  });
});
