import { expect, test, type Response } from "@playwright/test";

const KB = 1024;

test.describe("loan cost calculator", () => {
  test("works without JavaScript: default quote, then the form recomputes on the server", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto("/");
    const calc = page.locator("#calculator");
    await expect(calc.getByTestId("total-repayable")).toHaveText("UGX 1,089,300");
    await expect(calc.getByTestId("instalments")).toContainText("6 × UGX 181,550");

    await calc.getByLabel("How much do you need?").fill("2,000,000");
    await calc.getByRole("group", { name: "Over how many months?" }).getByText("12", { exact: true }).click();
    await calc.getByRole("button", { name: "Update my cost" }).click();

    await expect(page).toHaveURL(/amount=2%2C000%2C000|amount=2000000/);
    await expect(page.locator("#calculator").getByTestId("total-repayable")).toHaveText("UGX 2,339,690");
    await expect(page.locator("#calculator").getByTestId("instalments")).toContainText(
      "11 × UGX 194,975, then UGX 194,965",
    );
    await context.close();
  });

  test("no-JS out-of-range amount shows the backend's message by the field", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto("/?amount=9000000&months=6#calculator");
    await expect(page.locator("#calculator")).toContainText("Choose an amount between UGX 100,000 and UGX 5,000,000.");
    await expect(page.locator("#calculator").getByTestId("total-repayable")).toHaveText("UGX 1,089,300");
    await context.close();
  });

  test("updates live through /api/quote as you type", async ({ page }) => {
    await page.goto("/");
    const calc = page.locator("#calculator");
    const quoteRequest = page.waitForRequest("**/api/quote");
    await calc.getByLabel("How much do you need?").fill("2,000,000");
    await calc.getByRole("group", { name: "Over how many months?" }).getByText("12", { exact: true }).click();
    const sent = (await quoteRequest).postDataJSON();
    expect(sent.amount).toBe("2000000");
    await expect(calc.getByTestId("total-repayable")).toHaveText("UGX 2,339,690");
  });

  test("backend unavailable keeps the last result and offers a retry", async ({ page }) => {
    await page.route("**/api/quote", (route) =>
      route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({ error: "backend_unavailable", detail: "Couldn't reach the loan service. Try again." }),
      }),
    );
    await page.goto("/");
    const calc = page.locator("#calculator");
    await calc.getByLabel("How much do you need?").fill("3000000");
    await expect(calc.getByRole("alert")).toContainText("Couldn't update — showing your last result. Try again.");
    await expect(calc.getByTestId("total-repayable")).toHaveText("UGX 1,089,300");
    await page.unroute("**/api/quote");
    await calc.getByRole("button", { name: "Try again" }).click();
    await expect(calc.getByRole("alert")).toHaveCount(0);
    await expect(calc.getByTestId("total-repayable")).not.toHaveText("UGX 1,089,300");
  });

  test("first load is ≤ 300 KB transferred and the calculator chunk ≤ 15 KB", async ({ page }) => {
    const responses: Response[] = [];
    page.on("response", (r) => responses.push(r));
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    let total = 0;
    let calculatorChunk = 0;
    const rows: string[] = [];
    for (const response of responses) {
      const sizes = await response.request().sizes();
      const transfer = sizes.responseBodySize + sizes.responseHeadersSize;
      total += transfer;
      rows.push(`${transfer}\t${response.url()}`);
      if (response.request().resourceType() === "script") {
        const body = (await response.body()).toString("utf8");
        if (body.includes("showing your last result")) calculatorChunk = sizes.responseBodySize;
      }
    }
    console.log(`first-load transfer: ${(total / KB).toFixed(1)} KB; calculator chunk: ${(calculatorChunk / KB).toFixed(1)} KB\n${rows.join("\n")}`);
    expect(calculatorChunk).toBeGreaterThan(0);
    expect(calculatorChunk).toBeLessThanOrEqual(15 * KB);
    expect(total).toBeLessThanOrEqual(300 * KB);
  });
});
