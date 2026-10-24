import { expect, test } from "@playwright/test";
import { application } from "../src/test/fixtures";

/**
 * Submit -> status flow with the proxy routes mocked via page.route, so no backend is needed.
 * The session cookie is set directly; e2e/mock-backend.mjs answers the server-side /v1/me check.
 */
test("borrower submits an application and sees its status", async ({ page, context, baseURL }) => {
  await context.addCookies([
    { name: "lw_session", value: "e2e-borrower-session-token", url: baseURL ?? "http://localhost:3100" },
  ]);

  const id = "app-e2e-0001";
  const view = application("submitted", { id, amount: "750000", product_version: 1 });

  const seenKeys: string[] = [];
  let postedBody: unknown;
  await page.route("**/api/loan-applications", async (route) => {
    const request = route.request();
    expect(request.method()).toBe("POST");
    seenKeys.push(request.headers()["idempotency-key"] ?? "");
    postedBody = request.postDataJSON();
    await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify(view) });
  });
  await page.route(`**/api/loan-applications/${id}`, async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(view) });
  });

  await page.goto("/apply");
  await page.getByLabel("Amount to borrow (UGX)").fill("750000");
  await expect(page.getByLabel("Amount to borrow (UGX)")).toHaveValue("750,000");
  await page.getByLabel("Loan term").selectOption("6");
  await page.getByRole("button", { name: "Submit application" }).click();

  await expect(page).toHaveURL(new RegExp(`/applications/${id}`));
  await expect(page.getByText("Your application was sent.")).toBeVisible();
  await expect(page.locator('[aria-current="step"]')).toContainText("Submitted");

  expect(seenKeys).toHaveLength(1);
  expect(seenKeys[0].length).toBeGreaterThanOrEqual(8);
  expect(postedBody).toEqual({
    product_id: "personal-loan",
    product_version: 1,
    amount: "750000",
    currency: "UGX",
    term_months: 6,
  });
});
