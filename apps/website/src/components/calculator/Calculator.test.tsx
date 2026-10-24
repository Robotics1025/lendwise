import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PRODUCT, QUOTE_1M_6, QUOTE_2M_12, jsonResponse } from "@/test/fixtures";

import { Calculator } from "./Calculator";

const fetchMock = vi.fn<typeof fetch>();

function renderCalculator() {
  return render(
    <Calculator product={PRODUCT} initialQuote={QUOTE_1M_6} initialAmount="1000000" initialMonths={6} />,
  );
}

function typeAmount(value: string) {
  fireEvent.change(screen.getByLabelText("How much do you need?"), { target: { value } });
}

async function flushDebounce() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(350);
  });
}

function sentBody(call = 0) {
  return JSON.parse(String(fetchMock.mock.calls[call][1]?.body));
}

beforeEach(() => {
  vi.useFakeTimers();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Calculator", () => {
  it("renders the server quote with the total you repay first and largest", () => {
    renderCalculator();
    const total = screen.getByTestId("total-repayable");
    expect(total).toHaveTextContent("UGX 1,089,300");
    expect(screen.getByTestId("instalments")).toHaveTextContent("6 × UGX 181,550");
    expect(screen.getByTestId("amount-received")).toHaveTextContent("UGX 1,000,000");
    expect(screen.getByTestId("rate")).toHaveTextContent("2.5% a month (30% a year) on a reducing balance");
  });

  it("normalises '1,000,000' and asks the server (via /api/quote) for the figures", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, QUOTE_2M_12));
    renderCalculator();
    typeAmount("2,000,000");
    fireEvent.click(screen.getByLabelText("12 months"));
    await flushDebounce();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/quote");
    expect(sentBody()).toEqual({ product_id: "personal-loan", product_version: 1, amount: "2000000", term_months: 12 });
    expect(screen.getByTestId("total-repayable")).toHaveTextContent("UGX 2,339,690");
    expect(screen.getByTestId("instalments")).toHaveTextContent("11 × UGX 194,975, then UGX 194,965");
  });

  it("sends exactly '1000000' when the user types '1,000,000'", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, QUOTE_1M_6));
    renderCalculator();
    typeAmount(" 1,000,000 ");
    await flushDebounce();
    expect(sentBody().amount).toBe("1000000");
    expect(screen.getByTestId("total-repayable")).toHaveTextContent("UGX 1,089,300");
  });

  it("rejects non-whole input locally without calling the server", async () => {
    renderCalculator();
    typeAmount("12.5");
    await flushDebounce();
    expect(fetchMock).not.toHaveBeenCalled();
    const input = screen.getByLabelText("How much do you need?");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText(/whole shillings/)).toBeInTheDocument();
  });

  it("shows the backend's detail next to the field for an out-of-range amount", async () => {
    const detail = "Choose an amount between UGX 100,000 and UGX 5,000,000.";
    fetchMock.mockResolvedValue(jsonResponse(422, { error: "amount_out_of_range", detail }));
    renderCalculator();
    typeAmount("9,000,000");
    await flushDebounce();

    const input = screen.getByLabelText("How much do you need?");
    expect(input).toHaveAttribute("aria-invalid", "true");
    const describedBy = input.getAttribute("aria-describedby") ?? "";
    const message = screen.getByText(detail);
    expect(describedBy.split(" ")).toContain(message.id);
    // The last good result stays visible.
    expect(screen.getByTestId("total-repayable")).toHaveTextContent("UGX 1,089,300");
  });

  it("on 502 keeps the last good quote, explains, and retries on request", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(502, { error: "backend_unavailable", detail: "Couldn't reach the loan service." }),
    );
    renderCalculator();
    typeAmount("2000000");
    await flushDebounce();

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Couldn't update — showing your last result. Try again.");
    expect(screen.getByTestId("total-repayable")).toHaveTextContent("UGX 1,089,300");

    fetchMock.mockResolvedValueOnce(jsonResponse(200, QUOTE_2M_12));
    await act(async () => {
      fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sentBody(1).amount).toBe("2000000");
    expect(screen.getByTestId("total-repayable")).toHaveTextContent("UGX 2,339,690");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("treats a network failure like a 502", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    renderCalculator();
    typeAmount("2000000");
    await flushDebounce();
    expect(screen.getByRole("alert")).toHaveTextContent("showing your last result");
  });

  it("ignores a stale response that arrives after a newer request", async () => {
    let resolveFirst: (r: Response) => void = () => {};
    fetchMock
      .mockImplementationOnce(() => new Promise<Response>((resolve) => (resolveFirst = resolve)))
      .mockResolvedValueOnce(jsonResponse(200, QUOTE_1M_6));
    renderCalculator();
    typeAmount("2000000");
    await flushDebounce();
    typeAmount("1000000");
    await flushDebounce();
    await act(async () => resolveFirst(jsonResponse(200, QUOTE_2M_12)));
    expect(screen.getByTestId("total-repayable")).toHaveTextContent("UGX 1,089,300");
  });

  it("debounces typing into a single request", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, QUOTE_1M_6));
    renderCalculator();
    for (const v of ["2", "20", "200", "2000", "20000", "200000"]) typeAmount(v);
    await flushDebounce();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sentBody().amount).toBe("200000");
  });
});
