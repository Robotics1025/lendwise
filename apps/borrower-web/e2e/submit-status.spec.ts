import { expect, test } from "@playwright/test";

/**
 * Submit -> status flow with the proxy routes mocked via page.route, so no backend is needed.
 * The dev session cookie is set directly because pages check it server-side.
 */
test("borrower submits an application and sees its status", async ({ page, context, baseURL }) => {
  await context.addCookies([
    { name: "dev_borrower_id", value: "borrower-e2e", url: baseURL ?? "http://localhost:3000" },
  ]);

  const id = "app-e2e-0001";
  const view = {
    id,
    borrower_id: "borrower-e2e",
    product_id: "personal-loan",
    product_version: 1,
    amount: "750000",
    currency: "UGX",
    term_months: 6,
    status: "submitted",
    submitted_at: "2026-10-24T08:00:00+00:00",
    decision: null,
  };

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
  await expect(page.getByText("Your application was submitted.")).toBeVisible();
  await expect(page.getByText("Submitted, under review")).toBeVisible();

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
