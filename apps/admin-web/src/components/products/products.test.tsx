import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { expectNoAxeViolations } from "@/test/axe";
import { product, staffMe, version } from "@/test/fixtures";
import { jsonResponse, renderAs } from "@/test/render";

import { ProductDetail, ProductList } from "./Products";
import { celebrate } from "@/components/app/SuccessOverlay";

vi.mock("@/components/app/SuccessOverlay", async (real) => ({ ...(await real<object>()), celebrate: vi.fn() }));

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (u === "/api/loan-products") return jsonResponse(200, [product()]);
    if (init?.method === "POST" || init?.method === "PATCH") return jsonResponse(200, version({ version: 3, status: "draft" }));
    if (u.startsWith("/api/loan-products/")) return jsonResponse(200, product());
    throw new Error(u);
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const writes = () => fetchMock.mock.calls.filter((c) => c[1]?.method === "POST" || c[1]?.method === "PATCH");
const card = (v: number) => screen.getByTestId(`version-${v}`);

async function choose(user: ReturnType<typeof userEvent.setup>, label: string, option: string) {
  await user.click(screen.getByRole("combobox", { name: label }));
  await user.click(await screen.findByRole("option", { name: option }));
}

describe("ProductDetail", () => {
  it("shows each version's terms and status, read-only for auditors, axe clean", async () => {
    const { container } = renderAs(<ProductDetail productId="salary-advance" />, staffMe(["auditor"]));
    expect(await screen.findByRole("heading", { level: 1, name: "Salary advance" })).toBeInTheDocument();
    expect(within(card(1)).getByText("Published")).toBeInTheDocument();
    expect(within(card(1)).getAllByText("Open for applications").length).toBeGreaterThan(0);
    expect(within(card(2)).getByText("Draft")).toBeInTheDocument();
    expect(screen.getAllByText("UGX 100,000 – UGX 5,000,000")).toHaveLength(2);
    expect(card(2).compareDocumentPosition(card(1)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("button", { name: /publish|change|retire|new draft/i })).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("a product manager without the approver role can change a draft but not publish", async () => {
    renderAs(<ProductDetail productId="salary-advance" />, staffMe(["product_manager"], { id: "staff-pm" }));
    expect(await screen.findByRole("button", { name: "Change draft version 2" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /publish/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /retire/i })).not.toBeInTheDocument();
  });

  it("the publish dialog shows maker and checker and is blocked when they are the same person", async () => {
    const user = userEvent.setup();
    renderAs(<ProductDetail productId="salary-advance" />, staffMe(["product_manager", "product_approver"], { id: "staff-pm" }));
    await user.click(await screen.findByRole("button", { name: "Publish version 2" }));
    const dialog = screen.getByRole("alertdialog", { name: "Publish salary-advance version 2?" });
    expect(within(dialog).getByText("Checker (you)")).toBeInTheDocument();
    expect(within(dialog).getAllByText("staff-pm")).toHaveLength(2);
    expect(within(dialog).getByRole("alert")).toHaveTextContent(/a different product approver must publish/);
    expect(within(dialog).getByRole("button", { name: "Publish version" })).toBeDisabled();
  });

  it("a different approver publishes with an approval reference and an Idempotency-Key, then a toast", async () => {
    const user = userEvent.setup();
    renderAs(<ProductDetail productId="salary-advance" />, staffMe(["product_approver"], { id: "staff-checker" }));
    await user.click(await screen.findByRole("button", { name: "Publish version 2" }));
    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByRole("button", { name: "Publish version" })).toBeDisabled();
    await user.type(within(dialog).getByLabelText("Approval reference"), "CRC-2026-15");
    await user.click(within(dialog).getByRole("button", { name: "Publish version" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    const [url, init] = writes()[0];
    expect(url).toBe("/api/loan-products/salary-advance/versions/2/publication");
    expect(JSON.parse(init.body)).toEqual({ approval_reference: "CRC-2026-15" });
    expect(init.headers["Idempotency-Key"]).toMatch(/^.{8,128}$/);
    await waitFor(() => expect(celebrate).toHaveBeenCalledWith(expect.objectContaining({ title: "Product published", description: expect.stringContaining("open for applications") })));
  });

  it("approvers retire a published version with a reason", async () => {
    const user = userEvent.setup();
    renderAs(<ProductDetail productId="salary-advance" />, staffMe(["product_approver"], { id: "staff-checker" }));
    await user.click(await screen.findByRole("button", { name: "Retire version 1" }));
    const dialog = screen.getByRole("alertdialog", { name: "Retire salary-advance version 1?" });
    expect(within(dialog).getByRole("button", { name: "Retire version" })).toBeDisabled();
    await user.type(within(dialog).getByLabelText("Reason"), "Replaced by v2");
    await user.click(within(dialog).getByRole("button", { name: "Retire version" }));
    await waitFor(() => expect(writes()[0][0]).toBe("/api/loan-products/salary-advance/versions/1/retirement"));
  });

  it("changing a draft PATCHes validated terms; the cap is a warning, not a block", async () => {
    const user = userEvent.setup();
    renderAs(<ProductDetail productId="salary-advance" />, staffMe(["product_manager"]));
    await user.click(await screen.findByRole("button", { name: "Change draft version 2" }));
    const dialog = screen.getByRole("dialog", { name: "Change draft version 2" });
    const rate = within(dialog).getByLabelText("Monthly interest rate (%)");
    await user.clear(rate);
    await user.type(rate, "3.1");
    expect(within(dialog).getByTestId("cap-warning")).toHaveTextContent(/Above the 2.8% monthly money-lender cap: you can save this draft, but it cannot be published/);
    await user.click(within(dialog).getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    const [url, init] = writes()[0];
    expect(url).toBe("/api/loan-products/salary-advance/drafts/2");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body)).toMatchObject({ monthly_interest_rate: "3.1", min_amount: "100000", currency: "UGX" });
  });

  it("shows the backend's maker-checker 422 when publishing fails", async () => {
    const user = userEvent.setup();
    renderAs(<ProductDetail productId="salary-advance" />, staffMe(["product_approver"], { id: "staff-checker" }));
    await user.click(await screen.findByRole("button", { name: "Publish version 2" }));
    fetchMock.mockResolvedValueOnce(jsonResponse(422, { error: "domain_rule_violation", detail: "an author cannot publish their own draft" }));
    await user.type(screen.getByLabelText("Approval reference"), "CRC-1");
    await user.click(screen.getByRole("button", { name: "Publish version" }));
    expect(await screen.findByText(/an author cannot publish their own draft/)).toBeInTheDocument();
  });

  it("shows the backend's 422 rate_above_cap as a blocking error with the cap", async () => {
    const user = userEvent.setup();
    renderAs(<ProductDetail productId="salary-advance" />, staffMe(["product_approver"], { id: "staff-checker" }));
    await user.click(await screen.findByRole("button", { name: "Publish version 2" }));
    fetchMock.mockResolvedValueOnce(jsonResponse(422, { error: "rate_above_cap", detail: "Rate above cap.", cap: "2.8" }));
    await user.type(screen.getByLabelText("Approval reference"), "CRC-1");
    await user.click(screen.getByRole("button", { name: "Publish version" }));
    expect(await screen.findByTestId("publish-problem")).toHaveTextContent("Blocked: the monthly interest rate is above the legal cap of 2.8% a month.");
  });

  it("warns in the publish dialog when the version's rate is above the cap", async () => {
    const user = userEvent.setup();
    const high = version({ version: 2, status: "draft", open_for_applications: false, approval: null });
    high.terms = { ...high.terms, monthly_interest_rate: "3.5" };
    fetchMock.mockImplementation(async () => jsonResponse(200, product([version(), high])));
    renderAs(<ProductDetail productId="salary-advance" />, staffMe(["product_approver"], { id: "staff-checker" }));
    await user.click(await screen.findByRole("button", { name: "Publish version 2" }));
    expect(screen.getByTestId("publish-cap-warning")).toHaveTextContent("3.5% a month is above the 2.8% money-lender cap");
  });

  it("shows terms with their unit and the repayment style", async () => {
    const day = version({ product_id: "quick-loan" });
    day.terms = { ...day.terms, term_unit: "day", allowed_terms: [7, 14, 30], repayment_style: "single" };
    fetchMock.mockImplementation(async () => jsonResponse(200, { product_id: "quick-loan", versions: [day] }));
    renderAs(<ProductDetail productId="quick-loan" />, staffMe(["auditor"]));
    expect(await screen.findByText("7–30 days · One payment")).toBeInTheDocument();
  });

  it("has a retry state", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(502, { error: "backend_unavailable" }));
    renderAs(<ProductDetail productId="salary-advance" />);
    expect(await screen.findByText("Couldn't load this product")).toBeInTheDocument();
  });
});

describe("ProductList", () => {
  it("lists products with the live version and drafts waiting for a checker, axe clean", async () => {
    const { container } = renderAs(<ProductList />, staffMe(["loan_officer"]));
    expect(await screen.findByRole("link", { name: "Salary advance" })).toHaveAttribute("href", "/settings/products/salary-advance");
    expect(screen.getByText(/1 draft waiting for a checker/)).toBeInTheDocument();
    expect(screen.getByText("Open, version 1")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New product" })).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("product managers create a product draft", async () => {
    const user = userEvent.setup();
    renderAs(<ProductList />, staffMe(["product_manager"]));
    await user.click(await screen.findByRole("button", { name: "New product" }));
    const dialog = screen.getByRole("dialog", { name: "New loan product" });
    await user.click(within(dialog).getByRole("button", { name: "Save draft" }));
    expect(within(dialog).getByText(/Use 1 to 64 letters/)).toBeInTheDocument();
    expect(writes()).toHaveLength(0);
    await user.type(screen.getByLabelText("Product id"), "boda-loan");
    await user.type(screen.getByLabelText("Smallest loan (UGX)"), "200000");
    await user.type(screen.getByLabelText("Largest loan (UGX)"), "3,000,000");
    await choose(user, "Term unit", "Days");
    expect(screen.getByRole("combobox", { name: "Repayment" })).toHaveTextContent("Weekly payments");
    const add = screen.getByLabelText("Add a term in days");
    await user.type(add, "30{Enter}");
    await user.type(add, "7");
    await user.click(screen.getByRole("button", { name: "Add term" }));
    await user.type(add, "0{Enter}");
    expect(screen.getByText("Enter a whole number of days from 7 to 30.")).toBeInTheDocument();
    await user.clear(add);
    await user.type(add, "14{Enter}");
    await user.type(add, "21{Enter}");
    await user.click(screen.getByRole("button", { name: "Remove 21 days" }));
    expect(within(screen.getByTestId("allowed-terms")).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["7 days", "14 days", "30 days"]);
    await user.type(screen.getByLabelText("Monthly interest rate (%)"), "2.5");
    await user.click(screen.getByRole("button", { name: "Add fee" }));
    await user.type(screen.getByLabelText("Fee name"), "Processing");
    await user.type(screen.getByLabelText("Value"), "10000");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0][0]).toBe("/api/loan-products/boda-loan/drafts");
    expect(JSON.parse(writes()[0][1].body)).toMatchObject({
      max_amount: "3000000",
      term_unit: "day",
      allowed_terms: [7, 14, 30],
      repayment_style: "weekly_instalments",
      fees: [{ name: "Processing", kind: "fixed", value: "10000" }],
    });
    expect(JSON.parse(writes()[0][1].body)).not.toHaveProperty("min_term_months");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    // A long form typed key by key: slow when the whole suite runs in parallel.
  }, 30_000);

  it("empty state", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, []));
    renderAs(<ProductList />);
    expect(await screen.findByText("No products yet")).toBeInTheDocument();
  });
});
