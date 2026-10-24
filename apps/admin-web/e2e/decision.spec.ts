import { expect, test, type Route } from "@playwright/test";

/**
 * The backend is NOT required: the browser-facing proxy routes (/api/applications/...)
 * are intercepted with page.route. The dev-session cookie is set directly so the
 * server-rendered page treats us as a signed-in officer.
 */
const app = {
  id: "app-e2e-1",
  borrower_id: "borrower-1",
  product_id: "salary-advance",
  product_version: 1,
  amount: "2500000",
  currency: "UGX",
  term_months: 12,
  status: "submitted",
  submitted_at: "2026-10-20T08:30:00Z",
  decision: null,
};

test("officer approves an application with a confirmed reason", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "admin_dev_actor_id", value: "officer-e2e", url: baseURL! }]);

  const idempotencyKeys: string[] = [];
  await page.route("**/api/applications/app-e2e-1", (route: Route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(app) }),
  );
  await page.route("**/api/applications/app-e2e-1/decision", async (route: Route) => {
    const req = route.request();
    idempotencyKeys.push(req.headers()["idempotency-key"]);
    const body = req.postDataJSON() as { outcome: string; reason: string };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ...app,
        status: "approved",
        decision: { outcome: body.outcome, actor_id: "officer-e2e", reason: body.reason, decided_at: "2026-10-24T09:00:00Z" },
      }),
    });
  });

  await page.goto("/applications/app-e2e-1");
  await expect(page.getByText(/2,500,000/)).toBeVisible();

  await page.getByLabel(/reason/i).fill("Payslips verified; within affordability limits.");
  await page.getByRole("button", { name: /approve/i }).click();

  const dialog = page.getByRole("dialog", { name: /confirm approval/i });
  await expect(dialog).toContainText("officer-e2e");
  await dialog.getByRole("button", { name: /record approval/i }).click();

  await expect(page.getByRole("status")).toContainText(/decision recorded: approved/i);
  await expect(page.getByRole("heading", { name: /decision recorded: approved/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /approve/i })).toHaveCount(0);
  expect(idempotencyKeys).toHaveLength(1);
  expect(idempotencyKeys[0].length).toBeGreaterThanOrEqual(8);
});
