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
      await expect(page.getByRole("heading", { level: 1, name: "Create your account" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Sign Up" })).toHaveAttribute("aria-current", "page");
      await expect(page.getByLabel("Email")).toBeVisible();
      await expect(page.getByLabel("Password")).toHaveCount(0);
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

  for (const theme of ["light", "dark"] as const) {
    test(`email sign-up: code, then password, then onboarding (${theme})`, async ({ page }, testInfo) => {
      await setTheme(page, theme);
      await page.goto("/signup");
      await page.getByLabel("Email").fill("Jane@Example.com");
      await page.getByRole("button", { name: "Send verification email" }).click();

      await expect(page).toHaveURL(/\/signup\/verify\?email=jane%40example\.com$/);
      await expect(page.getByRole("heading", { level: 1, name: "Verify your email" })).toBeVisible();
      await expect(page.locator("main").getByText("jane@example.com")).toBeVisible();
      await page.getByRole("button", { name: "Didn’t receive it? Resend code" }).click();
      await expect(page.getByRole("status")).toHaveText("We sent a new code. Check your inbox and spam folder.");
      await page.getByLabel("6-digit code").fill("000000");
      await page.getByRole("button", { name: "Verify code" }).click();
      await expect(page.locator("main").getByText(/That code is wrong or has expired/)).toBeVisible();
      await expectNoHorizontalScroll(page);
      await expectAxeClean(page);
      await snap(page, testInfo, `signup-code-${theme}`);
      await page.getByLabel("6-digit code").fill("123456");
      await page.getByRole("button", { name: "Verify code" }).click();

      await expect(page).toHaveURL(/\/signup\/password$/);
      await expect(page.getByRole("heading", { level: 1, name: "Secure your account" })).toBeVisible();
      await expectNoHorizontalScroll(page);
      await expectAxeClean(page);
      await snap(page, testInfo, `signup-password-${theme}`);
      await page.getByLabel("Password", { exact: true }).fill("correct-horse-1");
      await page.getByLabel("Confirm password").fill("correct-horse-1");
      await page.getByRole("button", { name: "Create account" }).click();
      await expect(page).toHaveURL(/\/onboarding$/);
    });
  }

  test("the old check-email address forwards to the code screen", async ({ page }) => {
    await page.goto("/signup/check-email?email=jane%40example.com");
    await expect(page).toHaveURL(/\/signup\/verify\?email=jane%40example\.com$/);
  });

  for (const theme of ["light", "dark"] as const) {
    test(`onboarding follows the Figma design and finishes setup (${theme})`, async ({ page }, testInfo) => {
      await setTheme(page, theme);
      await page.goto("/verify-email?token=valid-verify-token-123456");
      await expect(page).toHaveURL(/\/onboarding$/);
      await expect(page.getByRole("heading", { name: "Let’s get to know you" })).toBeVisible();
      await expect(page.getByText("Personal Information  /  Step 1 of 4")).toBeVisible();
      await expectNoHorizontalScroll(page);
      await expectAxeClean(page);
      await snap(page, testInfo, `onboarding-personal-${theme}`);
      await page.getByLabel("Full legal name").fill("Jane Achieng");
      await page.getByLabel("Date of birth").fill("12031994");
      await page.getByLabel("Phone number (+256)").fill("772 123 456");
      await page.getByLabel("Nationality").selectOption("Ugandan");
      await page.getByLabel("District of residence").fill("Wakiso");
      await page.getByLabel("Residential address (village, parish or area)").fill("Kira, Kira parish");
      await page.getByRole("button", { name: "Continue" }).click();

      // Step 2: National ID (ADR 0006).
      await expect(page.getByRole("heading", { name: "Verify your identity" })).toBeFocused();
      const nin = page.getByLabel("National Identification Number (NIN)");
      await nin.fill("cm9001234567ab");
      await expect(nin).toHaveValue("CM90 0123 4567 AB");
      await page.getByLabel("National ID card number").fill("012345678");
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.getByText("Add a photo of the front of your National ID.")).toBeVisible();
      await page.getByLabel("Upload National ID — front").setInputFiles({ name: "front.png", mimeType: "image/png", buffer: makePng() });
      // The first upload compiles the proxy route in the dev server; allow for it.
      await expect(page.getByTestId("upload-id_front").getByText("front.png · Replace")).toBeVisible({ timeout: 60_000 });
      await page
        .getByLabel("Upload National ID — back")
        .setInputFiles({ name: "back.png", mimeType: "image/png", buffer: makePng(1000, 640, [245, 149, 101]) });
      await expect(page.getByTestId("upload-id_back").getByText("back.png · Replace")).toBeVisible({ timeout: 60_000 });
      await expectNoHorizontalScroll(page);
      await expectAxeClean(page);
      await snap(page, testInfo, `onboarding-identity-${theme}`);
      await page.getByRole("button", { name: "Continue" }).click();

      // Step 3: employment and income.
      await expect(page.getByRole("heading", { name: "Tell us about your income" })).toBeVisible();
      await page.getByText("Self-employed", { exact: true }).click();
      await page.getByLabel("Occupation").fill("Tailor");
      await page.getByLabel("Primary source of income").selectOption("business");
      await page.getByLabel("Estimated monthly income (UGX)").fill("1200000");
      await expect(page.getByLabel("Estimated monthly income (UGX)")).toHaveValue("1,200,000");
      await expectAxeClean(page);
      await snap(page, testInfo, `onboarding-income-${theme}`);
      await page.getByRole("button", { name: "Continue" }).click();

      // Step 4: review and consent.
      await expect(page.getByRole("heading", { name: "Review your information" })).toBeVisible();
      await expect(page.getByText("12 March 1994")).toBeVisible();
      await expect(page.getByText("UGX 1,200,000")).toBeVisible();
      for (const box of await page.getByRole("checkbox").all()) await box.check();
      await expectNoHorizontalScroll(page);
      await expectAxeClean(page);
      await snap(page, testInfo, `onboarding-review-${theme}`);
      await page.getByRole("button", { name: "Submit for Review" }).click();
      await expect(page.getByRole("heading", { name: "You're all set, Jane" })).toBeVisible();

      // The dashboard shows the calm "being checked" status, and applying is allowed.
      await page.goto("/");
      const banner = page.getByTestId("identity-banner");
      await expect(banner).toHaveAttribute("data-status", "pending");
      await expect(banner.getByRole("link")).toHaveCount(0);
    });
  }

  test("a too-small ID photo is refused in the browser before upload", async ({ page }) => {
    await page.goto("/verify-email?token=valid-verify-token-123456");
    await page.getByLabel("Full legal name").fill("Jane Achieng");
    await page.getByLabel("Date of birth").fill("01011990");
    await page.getByLabel("Phone number (+256)").fill("772 123 456");
    await page.getByLabel("Nationality").selectOption("Ugandan");
    await page.getByLabel("District of residence").fill("Kampala");
    await page.getByLabel("Residential address (village, parish or area)").fill("Ntinda");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel("Upload National ID — front").setInputFiles({ name: "tiny.png", mimeType: "image/png", buffer: makePng(400, 300) });
    await expect(page.getByText(/too small to read/)).toBeVisible();
  });

  test("an expired link offers a fresh one", async ({ page }) => {
    await page.goto("/verify-email?token=expired-verify-token-000000");
    await expect(page.getByRole("heading", { name: /expired or was already used/ })).toBeVisible();
  });
});

test.describe("forgot password", () => {
  for (const theme of ["light", "dark"] as const) {
    test(`email, code, new password, signed in (${theme})`, async ({ page }, testInfo) => {
      await setTheme(page, theme);
      await page.goto("/signin");
      await page.getByRole("link", { name: "Forgot password?" }).click();
      await expect(page.getByRole("heading", { level: 1, name: "Forgot password?" })).toBeVisible();
      await expectNoHorizontalScroll(page);
      await expectAxeClean(page);
      await snap(page, testInfo, `forgot-password-${theme}`);
      await page.getByLabel("Email address").fill("sarah@example.com");
      await page.getByRole("button", { name: "Send reset code" }).click();

      await expect(page.getByRole("heading", { level: 1, name: "Check your email" })).toBeVisible();
      await page.getByLabel("Verification code").fill("000000");
      await page.getByRole("button", { name: "Verify code" }).click();
      await expect(page.locator("main").getByText(/That code is wrong or has expired/)).toBeVisible();
      await expectAxeClean(page);
      await snap(page, testInfo, `reset-code-${theme}`);
      await page.getByLabel("Verification code").fill("654321");
      await page.getByRole("button", { name: "Verify code" }).click();

      await expect(page.getByRole("heading", { level: 1, name: "Choose a new password" })).toBeVisible();
      await expectNoHorizontalScroll(page);
      await expectAxeClean(page);
      await snap(page, testInfo, `reset-password-${theme}`);
      await page.getByLabel("New password", { exact: true }).fill("correct-horse-2");
      await page.getByLabel("Confirm password").fill("correct-horse-2");
      await page.getByRole("button", { name: "Reset password" }).click();
      await expect(page).toHaveURL(/\/$/);
    });
  }

  test("opening the new-password screen without a code offers a new one", async ({ page }) => {
    await page.goto("/forgot-password/new");
    await expect(page.getByText("This reset has expired")).toBeVisible();
  });
});

test.describe("log in", () => {
  test("log in page in dark mode, and the tabs switch pages", async ({ page }, testInfo) => {
    await setTheme(page, "dark");
    await page.goto("/signin");
    await expect(page.getByRole("checkbox", { name: "Remember me" })).not.toBeChecked();
    await expect(page.getByRole("link", { name: "Forgot password?" })).toHaveAttribute("href", "/forgot-password");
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
    const failed = page.getByTestId("toast").filter({ hasText: "Login failed" });
    await expect(failed).toBeVisible();
    await expectAxeClean(page);
    await failed.getByRole("button", { name: "Dismiss notification" }).click();
    await expect(failed).toBeHidden();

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
    await expect(page.getByTestId("toast").filter({ hasText: "Login successful" })).toBeVisible();
  });
});
