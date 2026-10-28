import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { borrowingLimit } from "@/test/fixtures";
import { jsonResponse, routeFetch } from "@/test/http";

import { BorrowingLimitCard, shortAmount } from "./BorrowingLimitCard";

afterEach(() => vi.unstubAllGlobals());

describe("BorrowingLimitCard", () => {
  it("shows the limit, the level ladder with the current level and how to increase it", async () => {
    routeFetch({ "/api/me/borrowing-limit": () => jsonResponse(200, borrowingLimit()) });
    render(<BorrowingLimitCard />);
    expect(await screen.findByTestId("limit-amount")).toHaveTextContent("UGX 400,000");
    expect(screen.getByText("Level 3 of 6")).toBeInTheDocument();
    const ladder = screen.getByRole("list", { name: "Limit levels" });
    expect(within(ladder).getAllByRole("listitem")).toHaveLength(6);
    const current = screen.getByTestId("limit-level-current");
    expect(current).toHaveAttribute("aria-current", "step");
    expect(current).toHaveTextContent(/Level 3: .*UGX 400,000 \(your level\)/);
    expect(screen.getByTestId("limit-how-to")).toHaveTextContent("Repay on time to unlock UGX 700,000");
  });

  it("explains a frozen limit calmly and links to Support", async () => {
    routeFetch({
      "/api/me/borrowing-limit": () =>
        jsonResponse(200, borrowingLimit({ status: "frozen", level: 1, limit: "100000", how_to_increase: "Repay your overdue loan in full to borrow again." })),
    });
    render(<BorrowingLimitCard />);
    expect(await screen.findByText("New loans are paused for now")).toBeInTheDocument();
    expect(screen.getByText("Paused")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Contact Support/ })).toHaveAttribute("href", "/help#contact");
    expect(screen.getByTestId("limit-how-to")).toHaveTextContent("Repay your overdue loan in full to borrow again.");
  });

  it("says when a manual limit was set by the credit team", () => {
    render(<BorrowingLimitCard initial={borrowingLimit({ source: "manual", level: null, limit: "550000" })} />);
    expect(screen.getByText("Set for you by our credit team.")).toBeInTheDocument();
    expect(screen.queryByTestId("limit-level-current")).not.toBeInTheDocument();
  });

  it("shows an error with a retry", async () => {
    const fetchMock = routeFetch({
      "/api/me/borrowing-limit": () => jsonResponse(502, { error: "backend_unavailable", detail: "down" }),
    });
    render(<BorrowingLimitCard />);
    const alert = await screen.findByRole("alert");
    within(alert).getByRole("button", { name: /Try again/ }).click();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("says calmly when limits aren't set up yet (503 limit_policy_missing)", async () => {
    routeFetch({ "/api/me/borrowing-limit": () => jsonResponse(503, { error: "limit_policy_missing", detail: "No policy." }) });
    render(<BorrowingLimitCard />);
    expect(await screen.findByTestId("limit-not-set-up")).toHaveTextContent("Borrowing limits aren't set up yet.");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("hides how_to_increase when the backend sends null (top level or manual override)", () => {
    render(<BorrowingLimitCard initial={borrowingLimit({ source: "manual", level: null, how_to_increase: null })} />);
    expect(screen.queryByTestId("limit-how-to")).not.toBeInTheDocument();
  });

  it("shows an empty state when no limit exists yet", async () => {
    routeFetch({ "/api/me/borrowing-limit": () => jsonResponse(404, { error: "not_found", detail: "none" }) });
    render(<BorrowingLimitCard />);
    expect(await screen.findByText(/appears here once your account is set up/)).toBeInTheDocument();
  });
});

describe("shortAmount", () => {
  it("re-writes exact amounts only", () => {
    expect(shortAmount("100000")).toBe("100K");
    expect(shortAmount("700000")).toBe("700K");
    expect(shortAmount("1000000")).toBe("1M");
    expect(shortAmount("2500000")).toBe("2.5M");
    expect(shortAmount("2000000.00")).toBe("2M");
    expect(shortAmount("1250000")).toBe("1,250,000");
    expect(shortAmount("950")).toBe("950");
  });
});
