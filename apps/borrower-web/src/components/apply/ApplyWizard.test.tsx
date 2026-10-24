import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { application, product, quote } from "@/test/fixtures";
import { jsonResponse, routeFetch } from "@/test/http";

import { ApplyWizard } from "./ApplyWizard";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, back: vi.fn(), refresh: vi.fn() }) }));

let n = 0;
const generateKey = () => `test-key-${++n}`;
// The quote waits 400 ms after typing stops; give slow CI machines room.
vi.setConfig({ testTimeout: 15_000 });

beforeEach(() => {
  n = 0;
  push.mockReset();
  window.history.replaceState(null, "", "/apply");
});
afterEach(() => vi.unstubAllGlobals());

function routes(overrides: Record<string, (init?: RequestInit) => Response | Promise<Response>> = {}) {
  return routeFetch({
    "/api/loan-products/published": () => jsonResponse(200, [product()]),
    "/api/loan-quotes": () => jsonResponse(200, quote()),
    "/api/loan-applications": () => jsonResponse(201, application("submitted", { id: "app-77" })),
    ...overrides,
  });
}

const callsTo = (mock: ReturnType<typeof vi.fn>, url: string) => mock.mock.calls.filter(([u]) => String(u) === url);

async function fillLoan(amount = "1000000", term = "6") {
  fireEvent.change(await screen.findByLabelText("How much do you want to borrow?"), { target: { value: amount } });
  fireEvent.click(screen.getByRole("radio", { name: term }));
}

function fillAbout() {
  fireEvent.click(screen.getByRole("radio", { name: /My own business/ }));
  fireEvent.change(screen.getByLabelText("Monthly income"), { target: { value: "1500000" } });
  fireEvent.change(screen.getByLabelText("Repayments on other loans, each month"), { target: { value: "0" } });
  fireEvent.click(screen.getByRole("radio", { name: "Other" }));
  fireEvent.change(screen.getByLabelText("Tell us what it's for"), { target: { value: " A sewing machine " } });
  fireEvent.change(screen.getByLabelText("How much could you comfortably repay each week?"), { target: { value: "60000" } });
}

describe("ApplyWizard", () => {
  it("loads published products and shows a live server quote, debounced and with stale requests cancelled", async () => {
    const fetchMock = routes();
    render(<ApplyWizard generateKey={generateKey} />);
    const amount = await screen.findByLabelText("How much do you want to borrow?");
    expect(screen.getByText("Personal loan")).toBeInTheDocument();
    fireEvent.change(amount, { target: { value: "50" } });
    fireEvent.change(amount, { target: { value: "1000000" } });
    expect(amount).toHaveValue("1,000,000");
    fireEvent.click(screen.getByRole("radio", { name: "3" }));
    fireEvent.click(screen.getByRole("radio", { name: "6" }));

    expect(await screen.findByTestId("quote-total", {}, { timeout: 5000 })).toHaveTextContent("UGX 1,089,300");
    const quotes = callsTo(fetchMock, "/api/loan-quotes");
    // 3 months was replaced within 400 ms, so only the 6-month quote was requested.
    expect(quotes).toHaveLength(1);
    expect(JSON.parse(String(quotes[0]![1]!.body))).toEqual({
      product_id: "personal-loan",
      product_version: 3,
      amount: "1000000",
      term_months: 6,
    });
    expect(screen.getByText(/Total you repay UGX 1,089,300, 6 payments/)).toBeInTheDocument();
  });

  it("aborts an in-flight quote when the inputs change", async () => {
    const signals: AbortSignal[] = [];
    routes({
      "/api/loan-quotes": (init) => {
        signals.push(init!.signal!);
        return new Promise((resolve) => setTimeout(() => resolve(jsonResponse(200, quote())), 600));
      },
    });
    render(<ApplyWizard generateKey={generateKey} />);
    await fillLoan();
    await waitFor(() => expect(signals).toHaveLength(1), { timeout: 2000 });
    fireEvent.click(screen.getByRole("radio", { name: "9" }));
    await waitFor(() => expect(signals[0]!.aborted).toBe(true));
  });

  it("lets the borrower pick when several products are published", async () => {
    routes({
      "/api/loan-products/published": () =>
        jsonResponse(200, [product(), product({ product_id: "business-boost", version: 1, max_amount: "10000000" })]),
    });
    render(<ApplyWizard generateKey={generateKey} />);
    const group = await screen.findByRole("group", { name: "Which loan?" });
    fireEvent.click(screen.getByRole("button", { name: /Continue/ }));
    expect(within(group).getByRole("radio", { name: /Personal loan/ })).toHaveFocus();
    expect(screen.getByText("Choose a loan.")).toBeInTheDocument();
    fireEvent.click(within(group).getByRole("radio", { name: /Business boost/ }));
    expect(screen.getByLabelText("How much do you want to borrow?")).toHaveAccessibleDescription(/UGX 10,000,000/);
  });

  it("explains an unavailable product and a quote error clearly", async () => {
    routes({ "/api/loan-quotes": () => jsonResponse(404, { error: "not_found", detail: "gone" }) });
    render(<ApplyWizard generateKey={generateKey} />);
    await fillLoan();
    expect(await screen.findByRole("button", { name: "Show available loans" }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getAllByText(/no longer open for applications/).length).toBeGreaterThan(0);
  });

  it("validates step 1 next to the fields and focuses the first problem", async () => {
    routes();
    render(<ApplyWizard generateKey={generateKey} />);
    const amount = await screen.findByLabelText("How much do you want to borrow?");
    fireEvent.change(amount, { target: { value: "50000" } });
    fireEvent.click(screen.getByRole("button", { name: /Continue/ }));
    expect(amount).toHaveFocus();
    expect(amount).toHaveAttribute("aria-invalid", "true");
    expect(amount).toHaveAccessibleDescription(/minimum amount is UGX 100,000/);
    expect(screen.getByText("Choose how many months you want to repay over.")).toBeInTheDocument();
    expect(screen.getByText("Step 1 of 3")).toBeInTheDocument();
  });

  it("validates step 2 and keeps answers when going back and forth", async () => {
    routes();
    render(<ApplyWizard generateKey={generateKey} />);
    await fillLoan();
    fireEvent.click(screen.getByRole("button", { name: /Continue/ }));
    expect(await screen.findByRole("heading", { name: "About you" })).toHaveFocus();
    expect(window.location.search).toBe("?step=2");

    fireEvent.click(screen.getByRole("button", { name: /Continue/ }));
    expect(screen.getByRole("radio", { name: /Salary/ })).toHaveFocus();
    expect(screen.getByText("Choose where most of your income comes from.")).toBeInTheDocument();
    expect(screen.getByLabelText("Monthly income")).toHaveAccessibleDescription(/Enter your usual monthly income/);

    fillAbout();
    fireEvent.click(screen.getByRole("button", { name: /Continue/ }));
    expect(await screen.findByRole("heading", { name: "Review and submit" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Edit your loan" }));
    expect(screen.getByLabelText("How much do you want to borrow?")).toHaveValue("1,000,000");
    expect(screen.getByRole("radio", { name: "6" })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: /Continue/ }));
    expect(screen.getByLabelText("Monthly income")).toHaveValue("1,500,000");
    expect(screen.getByLabelText("Tell us what it's for")).toHaveValue(" A sewing machine ");
  });

  it("follows the browser back button between steps", async () => {
    routes();
    render(<ApplyWizard generateKey={generateKey} />);
    await fillLoan();
    fireEvent.click(screen.getByRole("button", { name: /Continue/ }));
    await screen.findByRole("heading", { name: "About you" });
    act(() => {
      window.history.replaceState(window.history.state, "", "/apply");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(await screen.findByRole("heading", { name: "Your loan" })).toBeInTheDocument();
  });

  async function reachReview() {
    await fillLoan();
    await screen.findByTestId("quote-total", {}, { timeout: 5000 });
    fireEvent.click(screen.getByRole("button", { name: /Continue/ }));
    await screen.findByRole("heading", { name: "About you" });
    fillAbout();
    fireEvent.click(screen.getByRole("button", { name: /Continue/ }));
    await screen.findByRole("heading", { name: "Review and submit" });
  }

  it("reviews everything, requires the truth checkbox, and submits ApplicantDetails only", async () => {
    const fetchMock = routes();
    render(<ApplyWizard generateKey={generateKey} />);
    await reachReview();
    expect(screen.getByText("This is an application, not a loan offer. Submitting it does not commit you to borrow.")).toBeInTheDocument();
    expect(screen.getByText("A sewing machine")).toBeInTheDocument();
    expect(screen.getByTestId("quote-total")).toHaveTextContent("UGX 1,089,300");

    fireEvent.click(screen.getByRole("button", { name: "Submit application" }));
    const box = screen.getByRole("checkbox", { name: "The information I've given is true." });
    expect(box).toHaveFocus();
    expect(box).toHaveAccessibleDescription(/Please confirm/);
    expect(callsTo(fetchMock, "/api/loan-applications")).toHaveLength(0);

    fireEvent.click(box);
    fireEvent.click(screen.getByRole("button", { name: "Submit application" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/applications/app-77?submitted=1"));
    const [, init] = callsTo(fetchMock, "/api/loan-applications")[0]!;
    expect(JSON.parse(String(init!.body))).toEqual({
      product_id: "personal-loan",
      product_version: 3,
      amount: "1000000",
      currency: "UGX",
      term_months: 6,
      applicant: {
        income_source: "business",
        monthly_income: "1500000",
        existing_loans: "0",
        purpose: "A sewing machine",
        weekly_affordable_repayment: "60000",
      },
    });
    expect((init!.headers as Record<string, string>)["Idempotency-Key"]).toBe("test-key-1");
  });

  it("ignores a double submit and reuses the key on retry after a server error", async () => {
    let resolve!: (r: Response) => void;
    const fetchMock = routes({
      "/api/loan-applications": vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(502, { error: "backend_unavailable", detail: "down" }))
        .mockImplementationOnce(() => new Promise<Response>((r) => (resolve = r))),
    });
    render(<ApplyWizard generateKey={generateKey} />);
    await reachReview();
    fireEvent.click(screen.getByRole("checkbox", { name: "The information I've given is true." }));
    fireEvent.click(screen.getByRole("button", { name: "Submit application" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/safe to press/);

    const form = screen.getByRole("button", { name: "Submit application" }).closest("form")!;
    act(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });
    expect(screen.getByRole("button", { name: "Submitting…" })).toBeDisabled();
    await act(async () => resolve(jsonResponse(201, application("submitted", { id: "app-77" }))));
    await waitFor(() => expect(push).toHaveBeenCalled());
    const keys = callsTo(fetchMock, "/api/loan-applications").map(
      ([, init]) => (init!.headers as Record<string, string>)["Idempotency-Key"],
    );
    expect(keys).toEqual(["test-key-1", "test-key-1"]);
  });

  it("sends the borrower to verify their identity if the backend says it isn't submitted", async () => {
    routes({
      "/api/loan-applications": () => jsonResponse(403, { error: "identity_not_submitted", detail: "x" }),
    });
    render(<ApplyWizard generateKey={generateKey} />);
    await reachReview();
    fireEvent.click(screen.getByRole("checkbox", { name: "The information I've given is true." }));
    fireEvent.click(screen.getByRole("button", { name: "Submit application" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("verify your identity");
    expect(within(alert).getByRole("link", { name: "Verify your identity" })).toHaveAttribute(
      "href",
      "/verify-identity?next=apply",
    );
  });
});
