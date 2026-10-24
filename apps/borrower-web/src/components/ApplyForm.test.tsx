import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApplyForm } from "./ApplyForm";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

const view = {
  id: "app-1",
  borrower_id: "b-1",
  product_id: "personal-loan",
  product_version: 1,
  amount: "500000",
  currency: "UGX",
  term_months: 6,
  status: "submitted",
  submitted_at: "2026-10-24T08:00:00+00:00",
  decision: null,
};

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function keysSent(fetchMock: ReturnType<typeof vi.fn>): string[] {
  return fetchMock.mock.calls.map(([, init]) => {
    const headers = (init as RequestInit | undefined)?.headers as Record<string, string> | undefined;
    return headers?.["Idempotency-Key"] ?? "";
  });
}

let n = 0;
const generateKey = () => `test-key-${++n}`;

async function fillValid() {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Amount to borrow (UGX)"), "500000");
  await user.selectOptions(screen.getByLabelText("Loan term"), "6");
  return user;
}

describe("ApplyForm", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    n = 0;
    push.mockReset();
    window.localStorage.clear();
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("formats the amount with thousands separators but sends a plain integer string", async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, view));
    render(<ApplyForm borrowerId="b-1" generateKey={generateKey} />);
    const user = await fillValid();
    expect(screen.getByLabelText("Amount to borrow (UGX)")).toHaveValue("500,000");
    await user.click(screen.getByRole("button", { name: "Submit application" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/applications/app-1?submitted=1"));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/loan-applications");
    expect(JSON.parse(init.body as string)).toEqual({
      product_id: "personal-loan",
      product_version: 1,
      amount: "500000",
      currency: "UGX",
      term_months: 6,
    });
    expect(window.localStorage.getItem("borrower-web:applications:b-1")).toContain("app-1");
  });

  it("shows inline validation errors and does not call the API", async () => {
    render(<ApplyForm borrowerId="b-1" generateKey={generateKey} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Amount to borrow (UGX)"), "50000");
    await user.click(screen.getByRole("button", { name: "Submit application" }));

    const amount = screen.getByLabelText("Amount to borrow (UGX)");
    expect(amount).toHaveAttribute("aria-invalid", "true");
    expect(amount).toHaveAccessibleDescription(/minimum amount is/i);
    expect(screen.getByLabelText("Loan term")).toHaveAttribute("aria-invalid", "true");
    expect(amount).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("ignores a double-click and disables submit while pending", async () => {
    let resolve!: (r: Response) => void;
    fetchMock.mockReturnValue(new Promise<Response>((r) => (resolve = r)));
    render(<ApplyForm borrowerId="b-1" generateKey={generateKey} />);
    await fillValid();
    const button = screen.getByRole("button", { name: "Submit application" });
    const form = button.closest("form")!;
    act(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Submitting…" })).toBeDisabled();
    await act(async () => resolve(jsonResponse(201, view)));
    await waitFor(() => expect(push).toHaveBeenCalled());
  });

  it("reuses the same Idempotency-Key when retrying after a network failure or 5xx", async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(jsonResponse(502, { error: "backend_unavailable", detail: "down" }))
      .mockResolvedValueOnce(jsonResponse(201, view));
    render(<ApplyForm borrowerId="b-1" generateKey={generateKey} />);
    const user = await fillValid();
    const submit = () => user.click(screen.getByRole("button", { name: "Submit application" }));

    await submit();
    expect(await screen.findByRole("alert")).toHaveTextContent(/safe to press/i);
    await submit();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await screen.findByRole("alert");
    await submit();
    await waitFor(() => expect(push).toHaveBeenCalled());

    expect(keysSent(fetchMock)).toEqual(["test-key-1", "test-key-1", "test-key-1"]);
  });

  it("uses a new key when the borrower changes the application after a failure", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(503, { error: "x", detail: "y" }))
      .mockResolvedValueOnce(jsonResponse(201, view));
    render(<ApplyForm borrowerId="b-1" generateKey={generateKey} />);
    const user = await fillValid();
    await user.click(screen.getByRole("button", { name: "Submit application" }));
    await screen.findByRole("alert");
    await user.selectOptions(screen.getByLabelText("Loan term"), "9");
    await user.click(screen.getByRole("button", { name: "Submit application" }));
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(keysSent(fetchMock)).toEqual(["test-key-1", "test-key-2"]);
  });

  it("mints a fresh key after a definitive 422 rejection", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(422, { error: "domain_rule_violation", detail: "nope" }))
      .mockResolvedValueOnce(jsonResponse(201, view));
    render(<ApplyForm borrowerId="b-1" generateKey={generateKey} />);
    const user = await fillValid();
    await user.click(screen.getByRole("button", { name: "Submit application" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("nope");
    await user.click(screen.getByRole("button", { name: "Submit application" }));
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(keysSent(fetchMock)).toEqual(["test-key-1", "test-key-2"]);
  });
});
