import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { product, staffMe, version } from "@/test/fixtures";
import { jsonResponse, renderAs } from "@/test/render";

import { ProductDetail, ProductList } from "./Products";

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
afterEach(() => vi.unstubAllGlobals());
const writes = () => fetchMock.mock.calls.filter((c) => c[1]?.method === "POST" || c[1]?.method === "PATCH");

describe("ProductDetail", () => {
  it("shows status chips with icons and the Open for applications marker", async () => {
    renderAs(<ProductDetail productId="salary-advance" />, staffMe(["auditor"]));
    expect(await screen.findByText("Open for applications")).toBeInTheDocument();
    for (const label of ["Published", "Draft"]) expect(screen.getByText(label).closest("[data-tone]")!.querySelector("svg")).not.toBeNull();
    expect(screen.getAllByText("UGX 100,000 – UGX 5,000,000").length).toBe(2);
    expect(screen.queryByRole("button", { name: /publish|revise|retire|new draft/i })).not.toBeInTheDocument();
  });

  it("a product manager without the approver role sees Revise but no Publish", async () => {
    renderAs(<ProductDetail productId="salary-advance" />, staffMe(["product_manager"], { id: "staff-pm" }));
    expect(await screen.findByRole("button", { name: "Revise" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /publish/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /retire/i })).not.toBeInTheDocument();
  });

  it("the publish dialog shows maker vs checker and is blocked when they match", async () => {
    const user = userEvent.setup();
    renderAs(<ProductDetail productId="salary-advance" />, staffMe(["product_manager", "product_approver"], { id: "staff-pm" }));
    await user.click(await screen.findByRole("button", { name: "Publish…" }));
    const dialog = screen.getByRole("dialog", { name: "Publish salary-advance v2" });
    expect(within(dialog).getByText("Checker (you)")).toBeInTheDocument();
    expect(within(dialog).getAllByText("staff-pm")).toHaveLength(2);
    expect(within(dialog).getByRole("alert")).toHaveTextContent(/a different product approver must publish/);
    expect(within(dialog).getByRole("button", { name: "Publish version" })).toBeDisabled();
  });

  it("a different approver publishes with an approval reference and an Idempotency-Key", async () => {
    const user = userEvent.setup();
    renderAs(<ProductDetail productId="salary-advance" />, staffMe(["product_approver"], { id: "staff-checker" }));
    await user.click(await screen.findByRole("button", { name: "Publish…" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Publish version" })).toBeDisabled();
    await user.type(within(dialog).getByLabelText("Approval reference"), "CRC-2026-15");
    await user.click(within(dialog).getByRole("button", { name: "Publish version" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    const [url, init] = writes()[0];
    expect(url).toBe("/api/loan-products/salary-advance/versions/2/publication");
    expect(JSON.parse(init.body)).toEqual({ approval_reference: "CRC-2026-15" });
    expect(init.headers["Idempotency-Key"]).toMatch(/^.{8,128}$/);
    expect(await screen.findByText(/published and open for applications/)).toBeInTheDocument();
  });

  it("approvers retire a published version with a reason", async () => {
    const user = userEvent.setup();
    renderAs(<ProductDetail productId="salary-advance" />, staffMe(["product_approver"], { id: "staff-checker" }));
    await user.click(await screen.findByRole("button", { name: "Retire…" }));
    await user.type(screen.getByLabelText("Reason"), "Replaced by v2");
    await user.click(screen.getByRole("button", { name: "Retire version" }));
    await waitFor(() => expect(writes()[0][0]).toBe("/api/loan-products/salary-advance/versions/1/retirement"));
  });

  it("revising a draft PATCHes validated terms; the cap is a warning, not a block", async () => {
    const user = userEvent.setup();
    renderAs(<ProductDetail productId="salary-advance" />, staffMe(["product_manager"]));
    await user.click(await screen.findByRole("button", { name: "Revise" }));
    const rate = screen.getByLabelText("Monthly interest rate (%)");
    await user.clear(rate);
    await user.type(rate, "3.1");
    expect(screen.getByTestId("cap-warning")).toHaveTextContent(/Above the 2.8% monthly money-lender cap — you can save this draft, but it cannot be published/);
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    const [url, init] = writes()[0];
    expect(url).toBe("/api/loan-products/salary-advance/drafts/2");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body)).toMatchObject({ monthly_interest_rate: "3.1", min_amount: "100000", currency: "UGX" });
  });

  it("shows the backend's maker-checker 422 when publishing fails", async () => {
    const user = userEvent.setup();
    renderAs(<ProductDetail productId="salary-advance" />, staffMe(["product_approver"], { id: "staff-checker" }));
    fetchMock.mockImplementationOnce(async () => jsonResponse(200, product()));
    await user.click(await screen.findByRole("button", { name: "Publish…" }));
    fetchMock.mockResolvedValueOnce(jsonResponse(422, { error: "domain_rule_violation", detail: "an author cannot publish their own draft" }));
    await user.type(screen.getByLabelText("Approval reference"), "CRC-1");
    await user.click(screen.getByRole("button", { name: "Publish version" }));
    expect(await screen.findByText(/an author cannot publish their own draft/)).toBeInTheDocument();
  });

  it("shows the backend's 422 rate_above_cap as a blocking error with the cap", async () => {
    const user = userEvent.setup();
    renderAs(<ProductDetail productId="salary-advance" />, staffMe(["product_approver"], { id: "staff-checker" }));
        await user.click(await screen.findByRole("button", { name: "Publish…" }));
    fetchMock.mockResolvedValueOnce(jsonResponse(422, { error: "rate_above_cap", detail: "Rate above cap.", cap: "2.8" }));
    await user.type(screen.getByLabelText("Approval reference"), "CRC-1");
    await user.click(screen.getByRole("button", { name: "Publish version" }));
    expect(await screen.findByTestId("publish-problem")).toHaveTextContent(
      "Blocked: the monthly interest rate is above the legal cap of 2.8% a month.",
    );
  });

  it("warns in the publish dialog when the version's rate is above the cap", async () => {
    const user = userEvent.setup();
    const high = version({ version: 2, status: "draft", open_for_applications: false, approval: null });
    high.terms = { ...high.terms, monthly_interest_rate: "3.5" };
    fetchMock.mockImplementation(async () => jsonResponse(200, product([version(), high])));
    renderAs(<ProductDetail productId="salary-advance" />, staffMe(["product_approver"], { id: "staff-checker" }));
    await user.click(await screen.findByRole("button", { name: "Publish…" }));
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
  it("lists products with the live version and pending drafts", async () => {
    renderAs(<ProductList />, staffMe(["loan_officer"]));
    expect(await screen.findByRole("link", { name: "salary-advance" })).toHaveAttribute("href", "/products/salary-advance");
    expect(screen.getByText(/1 draft awaiting a checker/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New product" })).not.toBeInTheDocument();
  });

  it("product managers create a product draft", async () => {
    const user = userEvent.setup();
    renderAs(<ProductList />, staffMe(["product_manager"]));
    await user.click(await screen.findByRole("button", { name: "New product" }));
    await user.type(screen.getByLabelText("Product id"), "boda-loan");
    await user.type(screen.getByLabelText("Smallest loan (UGX)"), "200000");
    await user.type(screen.getByLabelText("Largest loan (UGX)"), "3,000,000");
    await user.selectOptions(screen.getByLabelText("Term unit"), "day");
    expect(screen.getByLabelText("Repayment style")).toHaveValue("single");
    const add = screen.getByLabelText("Add a term in days");
    await user.type(add, "30{Enter}");
    await user.type(add, "7");
    await user.click(screen.getByRole("button", { name: "Add term" }));
    await user.type(add, "0{Enter}");
    expect(screen.getByText("Enter a whole number of days from 1 to 366.")).toBeInTheDocument();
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
      repayment_style: "single",
      fees: [{ name: "Processing", kind: "fixed", value: "10000" }],
    });
    expect(JSON.parse(writes()[0][1].body)).not.toHaveProperty("min_term_months");
  });

  it("empty state", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, []));
    renderAs(<ProductList />);
    expect(await screen.findByText("No products yet")).toBeInTheDocument();
  });
});
