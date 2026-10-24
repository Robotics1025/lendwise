import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { quote } from "@/test/fixtures";

import { QuoteSummary, quoteAnnouncement } from "./QuoteSummary";

describe("QuoteSummary", () => {
  it("shows the server's figures: received, each fee, interest, total, instalment, first due date", () => {
    const q = quote({
      amount_received: "980000",
      fees: [
        { name: "Arrangement fee", amount: "15000" },
        { name: "Insurance", amount: "5000" },
      ],
    });
    render(<QuoteSummary quote={q} />);
    const row = (label: string) => screen.getByText(label).closest("div")!;
    expect(within(row("Amount you receive")).getByText("UGX 980,000")).toBeInTheDocument();
    expect(within(row("Arrangement fee")).getByText("UGX 15,000")).toBeInTheDocument();
    expect(within(row("Insurance")).getByText("UGX 5,000")).toBeInTheDocument();
    expect(within(row("Total interest")).getByText("UGX 89,300")).toBeInTheDocument();
    expect(within(row("Monthly instalment")).getByText("UGX 181,550")).toBeInTheDocument();
    expect(within(row("First payment due")).getByText("25 Nov 2026")).toBeInTheDocument();
    expect(screen.getByTestId("quote-total")).toHaveTextContent("UGX 1,089,300");
    expect(screen.getByText("Total you repay")).toBeInTheDocument();
  });

  it("has a collapsible full schedule", () => {
    render(<QuoteSummary quote={quote()} />);
    const summary = screen.getByText("See the full repayment schedule");
    expect(summary.closest("details")).not.toHaveAttribute("open");
    const table = screen.getByRole("table", { hidden: true });
    expect(within(table).getAllByRole("row", { hidden: true })).toHaveLength(7);
    expect(within(table).getByText("25 Apr 2027")).toBeInTheDocument();
  });

  it("labels a varying schedule's first payment honestly", () => {
    const q = quote();
    q.instalments[5] = { ...q.instalments[5]!, amount: "181551" };
    render(<QuoteSummary quote={q} />);
    expect(screen.getByText("First instalment")).toBeInTheDocument();
  });

  it("announces one sentence", () => {
    expect(quoteAnnouncement(quote())).toBe(
      "Total you repay UGX 1,089,300, 6 payments of about UGX 181,550. You receive UGX 1,000,000.",
    );
  });
});
