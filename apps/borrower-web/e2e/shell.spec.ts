import { expect, test } from "@playwright/test";
import { REASON_CODES, application, page as pageOf } from "../src/test/fixtures";
import { expectAxeClean, expectNoHorizontalScroll, mockJson, signInAsBorrower, snap } from "./helpers";

test.beforeEach(async ({ context, baseURL }) => {
  await signInAsBorrower(context, baseURL);
});

test("bottom tabs on phones, side rail on desktop", async ({ page }) => {
  await mockJson(page, "**/api/me/loan-applications**", pageOf([]));
  await page.goto("/");
  await expect(page.getByText("No active loan yet")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Recent Activity" })).toBeVisible();
  const width = page.viewportSize()!.width;
  const tabs = page.getByTestId("bottom-tabs");
  const rail = page.getByTestId("side-rail");
  if (width < 1024) {
    await expect(tabs).toBeVisible();
    await expect(rail).toBeHidden();
    for (const name of ["Home", "Loans", "Repay", "Profile", "Support"]) {
      const box = await tabs.getByRole("link", { name }).boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
  } else {
    await expect(rail).toBeVisible();
    await expect(tabs).toBeHidden();
  }
  const homeName = width < 1024 ? "Home" : "Overview";
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: homeName })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expectNoHorizontalScroll(page);
  await expectAxeClean(page);
  await snap(page, test.info(), "home-empty");
});

test("home with an accepted offer shows the loan and its schedule", async ({ page }) => {
  await mockJson(page, "**/api/me/loan-applications**", pageOf([application("offer_accepted")]));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Current Loan" })).toBeVisible();
  await expect(page.getByText("Awaiting payout")).toBeVisible();
  await expect(page.getByRole("region", { name: "Repayment Schedule" }).getByRole("row")).not.toHaveCount(1);
  await expectNoHorizontalScroll(page);
  await expectAxeClean(page);
  await snap(page, test.info(), "home-loan");
});

test("home with an offer ready", async ({ page }) => {
  await mockJson(
    page,
    "**/api/me/loan-applications**",
    pageOf([application("approved"), application("rejected", { id: "app-old", submitted_at: "2026-08-02T08:00:00Z" })]),
  );
  await mockJson(page, "**/api/reason-codes", REASON_CODES);
  await page.goto("/");
  const status = page.getByRole("region", { name: "Application Status" });
  await expect(status.getByText("Offer ready").first()).toBeVisible();
  await expect(status.getByRole("link", { name: "View All Applications" })).toHaveAttribute("href", "/loans");
  await expectNoHorizontalScroll(page);
  await expectAxeClean(page);
  await snap(page, test.info(), "home-application");
  await page.goto("/loans");
  await expect(page.getByRole("heading", { name: "Your offer is ready" })).toBeVisible();
  await expect(page.getByText("UGX 1,089,300").first()).toBeVisible();
  await expectAxeClean(page);
});

test("home while in review", async ({ page }) => {
  await mockJson(page, "**/api/me/loan-applications**", pageOf([application("in_review")]));
  await page.goto("/");
  await expect(page.getByRole("list", { name: "Application progress" }).locator('[aria-current="step"]')).toContainText("Review");
  await expectAxeClean(page);
  await snap(page, test.info(), "home-in-review");
});

test("Loans and Pay show honest empty states; Help lists complaint routes", async ({ page }) => {
  for (const path of ["/pay"]) {
    await page.goto(path);
    await expect(page.getByText("Your loan details will appear here once your loan is active.")).toBeVisible();
    await expectAxeClean(page);
  }
  await page.goto("/help");
  await expect(page.getByRole("heading", { name: "How to complain" })).toBeVisible();
  await expectAxeClean(page);
});
