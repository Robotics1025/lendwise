import { expect, test } from "@playwright/test";

import { expectAxeClean, expectNoHorizontalScroll, makePng, setTheme, snap } from "./helpers";

test.describe("sign up, confirm email, onboarding", () => {
  test("signed-out visitors are sent to log in; there is no dev sign-in any more", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/signin$/);
    expect((await page.request.get("/dev-sign-in")).status()).toBe(404);
  });

  for (const theme of ["light", "dark"] as const) {
    test(`sign-up page follows the Figma design (${theme})`, async ({ page }, testInfo) => {
      await setTheme(page, theme);
      await page.goto("/signup");
      await expect(page.getByRole("heading", { level: 1, name: "Create account" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Sign Up" })).toHaveAttribute("aria-current", "page");
      await expect(page.getByLabel("Email")).toBeVisible();
      await expect(page.getByLabel("Full name")).toHaveCount(0);
      await expect(page.getByRole("checkbox", { name: /terms & privacy policy/i })).toBeVisible();
      await expect(page.getByRole("button", { name: "Continue with Apple" })).toBeVisible();
      await expect(page.getByRole("button", { name: /continue with google/i })).toBeVisible();
      // The illustration panel shows beside the form on wide screens only; phones get the form alone.
      const wide = (page.viewportSize()?.width ?? 0) >= 1024;
      await expect(page.getByText("Start your borrowing journey.")).toBeVisible({ visible: wide });
      await expectNoHorizontalScroll(page);
      await expectAxeClean(page);
      await snap(page, testInfo, `signup-${theme}`);
    });
  }

  test("email sign-up leads to the confirm-your-email screen", async ({ page }, testInfo) => {
    await page.goto("/signup");
    await page.getByLabel("Email").fill("Jane@Example.com");
    await page.getByLabel("Password", { exact: true }).fill("correct-horse-1");
    await page.getByLabel("Confirm password", { exact: true }).fill("correct-horse-1");
    await page.getByRole("checkbox", { name: /terms/i }).check();
    await page.getByRole("button", { name: "Create Account" }).click();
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

    // Step 3: identity verification (ADR 0006).
    await expect(page.getByText("Step 3 of 3")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Verify your identity" })).toBeFocused();
    const nin = page.getByLabel("NIN (National Identification Number)");
    await nin.fill("cm9001234567ab");
    await expect(nin).toHaveValue("CM90 0123 4567 AB");
    await page.getByLabel("Card number", { exact: true }).fill("012345678");
    await page.getByLabel("Day").fill("12");
    await page.getByLabel("Month").fill("3");
    await page.getByLabel("Year").fill("1994");
    await expectAxeClean(page);
    await snap(page, testInfo, "identity-details");
    await page.getByRole("button", { name: "Save and continue" }).click();

    await expect(page.getByRole("heading", { name: "Photos of your ID" })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByLabel("Front of your ID: take photo")).toHaveAttribute("capture", "environment");
    await page.getByRole("button", { name: "Send for checking" }).click();
    await expect(page.getByText("Add a photo: front of your id.")).toBeVisible();

    await page.getByLabel("Front of your ID: take photo").setInputFiles({ name: "front.png", mimeType: "image/png", buffer: makePng() });
    // The first upload compiles the proxy route in the dev server; allow for it.
    await expect(page.getByTestId("photo-id_front").getByText("Uploaded")).toBeVisible({ timeout: 60_000 });
    await page
      .getByLabel("Back of your ID: choose a saved photo")
      .setInputFiles({ name: "back.png", mimeType: "image/png", buffer: makePng(1000, 640, [245, 149, 101]) });
    await expect(page.getByTestId("photo-id_back").getByText("Uploaded")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByAltText("Preview of front of your id")).toBeVisible();
    await expect(page.getByRole("button", { name: "Retake" })).toHaveCount(2);
    await expectNoHorizontalScroll(page);
    await expectAxeClean(page);
    await snap(page, testInfo, "identity-photos");

    await page.getByRole("button", { name: "Send for checking" }).click();
    await expect(page.getByRole("heading", { name: "You're all set, Jane" })).toBeVisible();
    await expect(page.getByText(/checking your ID, usually within 1 working day/)).toBeVisible();
    await snap(page, testInfo, "onboarding-done");

    // The dashboard shows the calm "being checked" status, and applying is allowed.
    await page.goto("/");
    const banner = page.getByTestId("identity-banner");
    await expect(banner).toHaveAttribute("data-status", "pending");
    await expect(banner.getByRole("link")).toHaveCount(0);
  });

  test("a too-small photo is refused in the browser before upload", async ({ page }) => {
    await page.goto("/verify-email?token=valid-verify-token-123456");
    await page.getByLabel("Full name").fill("Jane Achieng");
    await page.getByLabel("Mobile money number").fill("0772 123 456");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("checkbox", { name: /privacy notice/i }).check();
    await page.getByRole("checkbox", { name: /credit reference/i }).check();
    await page.getByRole("button", { name: "Agree and continue" }).click();
    await page.getByLabel("NIN (National Identification Number)").fill("CF9001234567AB");
    await page.getByLabel("Card number", { exact: true }).fill("012345678");
    await page.getByLabel("Day").fill("1");
    await page.getByLabel("Month").fill("1");
    await page.getByLabel("Year").fill("1990");
    await page.getByRole("button", { name: "Save and continue" }).click();
    await page.getByLabel("Front of your ID: take photo").setInputFiles({ name: "tiny.png", mimeType: "image/png", buffer: makePng(400, 300) });
    await expect(page.getByText(/too small to read/)).toBeVisible();
    await page.getByRole("button", { name: "I'll do this later" }).click();
    await expect(page.getByRole("heading", { name: "Your account is ready, Jane" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Verify your identity" })).toHaveAttribute("href", "/verify-identity");
  });

  test("an expired link offers a fresh one", async ({ page }) => {
    await page.goto("/verify-email?token=expired-verify-token-000000");
    await expect(page.getByRole("heading", { name: /expired or was already used/ })).toBeVisible();
  });
});

test.describe("log in", () => {
  test("log in page in dark mode, and the tabs switch pages", async ({ page }, testInfo) => {
    await setTheme(page, "dark");
    await page.goto("/signin");
    await expect(page.getByRole("checkbox", { name: "Remember me" })).not.toBeChecked();
    await page.getByRole("button", { name: "Forgot password?" }).click();
    await expect(page.getByText(/Password reset is coming soon/)).toBeVisible();
    await expectAxeClean(page);
    await snap(page, testInfo, "signin-dark");
    await page.getByRole("link", { name: "Sign Up", exact: true }).click();
    await expect(page).toHaveURL(/\/signup$/);
  });

  test("log in page, wrong password, unconfirmed email", async ({ page }, testInfo) => {
    await page.goto("/signin");
    await expect(page.getByRole("heading", { level: 1, name: "Welcome back" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Sign In" })).toHaveAttribute("aria-current", "page");
    const wide = (page.viewportSize()?.width ?? 0) >= 1024;
    await expect(page.getByText("Borrow with confidence.")).toBeVisible({ visible: wide });
    await expectNoHorizontalScroll(page);
    await expectAxeClean(page);
    await snap(page, testInfo, "signin");

    await page.getByLabel("Email").fill("sarah@example.com");
    await page.getByLabel("Password", { exact: true }).fill("wrong-password");
    await page.getByRole("button", { name: "Login" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "don't match an account" })).toBeVisible();

    await page.getByLabel("Email").fill("unverified@example.com");
    await page.getByLabel("Password", { exact: true }).fill("correct-horse-1");
    await page.getByRole("button", { name: "Login" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Confirm your email first" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Resend confirmation email" })).toBeVisible();
  });

  test("an onboarded borrower lands on the requested page; outside links are ignored", async ({ page }) => {
    await page.goto("/signin?next=https://evil.example/phish");
    await page.getByLabel("Email").fill("sarah@example.com");
    await page.getByLabel("Password", { exact: true }).fill("correct-horse-1");
    await page.getByRole("button", { name: "Login" }).click();
    await expect(page).toHaveURL(/localhost:\d+\/$/);
  });
});
