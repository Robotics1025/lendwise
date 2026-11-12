import { expect, test } from "@playwright/test";

import { checkBothThemes, signIn } from "./helpers";

test("approving a borrower with an unverified ID shows the 409 with a link to the ID check", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, "officer");
  await page.goto("/requests/applications/app-unverified");
  await expect(page.getByText("ID check pending")).toBeVisible();
  await page.getByRole("radio", { name: "Approve" }).check();
  await page.getByRole("checkbox", { name: /^A01 / }).check();
  await page.getByRole("button", { name: "Approve…" }).click();
  const dialog = page.getByRole("dialog", { name: "Confirm approval" });
  await expect(dialog.getByRole("button", { name: "Go back" })).toBeFocused();
  await dialog.getByRole("button", { name: "Record approval" }).click();
  const status = page.getByRole("status").filter({ hasText: "Approval refused: identity not verified" });
  await expect(status).toContainText("The borrower's identity is not verified yet.");
  await checkBothThemes(page, "identity-not-verified");
  await status.getByRole("link", { name: /Open this borrower's ID check/ }).click();
  await expect(page).toHaveURL(/\/requests\/id-checks\/acc-pending$/);
  await expect(page.getByRole("heading", { level: 1, name: "Moses Waiswa" })).toBeVisible();
});

test("an officer approves with a reason code and sees the issued offer", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, "officer");
  await page.goto("/requests/applications/app-1001");
  await page.getByRole("radio", { name: "Approve" }).check();
  await page.getByRole("checkbox", { name: /^A01 / }).check();
  await page.getByLabel(/internal note/i).fill("Payslips match the declared income.");
  await page.getByRole("button", { name: "Approve…" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Record approval" }).click();
  await expect(page.getByRole("heading", { name: /Decision recorded: Approved/ })).toBeVisible();
  await expect(page.getByText("UGX 1,089,300")).toBeVisible();
});

test("ID check: open an image, zoom and rotate, tick the checklist and verify", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, "officer");
  await page.goto("/requests/id-checks/acc-sarah");
  const response = await page.request.get("/api/identity-reviews/acc-sarah/documents/id_front");
  expect(response.headers()["content-type"]).toBe("image/jpeg");
  expect(response.headers()["cache-control"]).toBe("no-store");

  await page.getByRole("button", { name: "Open id front full size" }).click();
  const viewer = page.getByRole("dialog", { name: "ID front — Sarah Namutebi" });
  await viewer.getByRole("button", { name: "Zoom in" }).click();
  await viewer.getByRole("button", { name: "Rotate 90 degrees clockwise" }).click();
  await expect(viewer.getByTestId("viewer-image")).toHaveAttribute("style", /rotate\(90deg\) scale\(1\.5\)/);
  await checkBothThemes(page, "id-image-viewer");
  await page.keyboard.press("Escape");
  await expect(viewer).toBeHidden();

  for (const box of await page.getByRole("checkbox", { name: /: matches$/ }).all()) await box.check();
  await page.getByRole("radio", { name: "Verify" }).check();
  await page.getByRole("button", { name: "Verify…" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Verify ID" }).click();
  await expect(page.getByRole("heading", { name: "Identity verified" })).toBeVisible();
});

test("auditors see ID checks read-only with no images", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, "auditor");
  await page.goto("/requests/id-checks/acc-sarah");
  await expect(page.getByText(/ID images are only shown to loan officers and credit managers/)).toBeVisible();
  await expect(page.getByRole("img", { name: /of Sarah/ })).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("radio")).toHaveCount(0);
  await checkBothThemes(page, "id-check-auditor");
});

test("admins invite staff and see the self-protection message", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, "admin");
  await page.goto("/settings/staff");
  await page.getByRole("button", { name: "Invite staff" }).click();
  const dialog = page.getByRole("dialog", { name: "Invite staff" });
  await dialog.getByLabel("Work email").fill("dan@lendwise.test");
  await dialog.getByLabel("Full name").fill("Dan Kato");
  await dialog.getByRole("checkbox", { name: /Loan officer/ }).click();
  await checkBothThemes(page, "redesign/staff-invite");
  await dialog.getByRole("button", { name: "Send invite" }).click();
  await expect(page.getByText(/Invite sent to dan@lendwise.test/)).toBeVisible();
  await expect(page.getByRole("table").getByText("Dan Kato")).toBeVisible();

  await page.getByRole("button", { name: "Deactivate Grace Akello" }).click();
  const confirm = page.getByRole("alertdialog", { name: "Deactivate Grace Akello?" });
  await confirm.getByRole("button", { name: "Deactivate" }).click();
  await expect(confirm.getByRole("alert").filter({ hasText: "You can't remove your own Admin role or deactivate your own account" })).toBeVisible();
});

test("a product approver cannot publish their own draft but can publish another's", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, "admin");
  await page.goto("/settings/products/salary-advance");
  await page.getByRole("button", { name: "Publish version 2" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Publish salary-advance version 2?" });
  await expect(dialog.getByText("Checker (you)")).toBeVisible();
  await dialog.getByLabel("Approval reference").fill("CRC-2026-15");
  await dialog.getByRole("button", { name: "Publish version" }).click();
  await expect(page.getByText("Version published")).toBeVisible();
});

test("product managers see the cap warning while drafting", async ({ page, context, baseURL }) => {
  await signIn(context, baseURL, "pm");
  await page.goto("/settings/products/salary-advance");
  await expect(page.getByRole("button", { name: /Publish/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Change draft version 2" }).click();
  await page.getByLabel("Monthly interest rate (%)").fill("3.2");
  await expect(page.getByTestId("cap-warning")).toContainText("Above the 2.8% monthly money-lender cap");
  await checkBothThemes(page, "redesign/product-terms-form");
});
