import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { expectNoAxeViolations } from "@/test/axe";
import { staffMe } from "@/test/fixtures";
import { jsonResponse, renderAs } from "@/test/render";

import { CreditScoreCard } from "./CreditScoreCard";

const SCORED = {
  enabled: true,
  check: {
    status: "scored",
    provider: "gnugrid",
    checked_at: "2026-11-26T09:00:00Z",
    reference: "R1",
    open_loans: 1,
    worst_days_in_arrears: 0,
    note: null,
    scores: [
      { source: "CRB", score: "722", band: "AAA", rating: "Excellent", default_probability_percent: "6.25", period: "2026-11", no_file: false, note: null },
      { source: "MNO", score: null, band: null, rating: null, default_probability_percent: null, period: null, no_file: true, note: "not found" },
    ],
  },
};

afterEach(() => vi.unstubAllGlobals());

describe("CreditScoreCard", () => {
  it("shows the bureau score, its rating and the chance of not repaying, axe clean", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse(200, SCORED)),
    );
    const { container } = renderAs(<CreditScoreCard applicationId="app-1" canRecheck />, staffMe(["admin"]));
    expect(await screen.findByText("722")).toBeInTheDocument();
    expect(screen.getByText("Excellent")).toBeInTheDocument();
    expect(screen.getByText("6.3% chance of not repaying")).toBeInTheDocument();
    expect(screen.getByText("No record of this person")).toBeInTheDocument();
    expect(screen.getByText("1 open loan elsewhere · worst arrears now 0 days")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("says when the bureau did not answer and lets a decider ask again", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === "POST" ? jsonResponse(200, SCORED) : jsonResponse(200, { enabled: true, check: { ...SCORED.check, status: "unavailable", scores: [] } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderAs(<CreditScoreCard applicationId="app-1" canRecheck />, staffMe(["admin"]));
    expect(await screen.findByText(/didn.t answer/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: /Check again/ }));
    expect(await screen.findByText("722")).toBeInTheDocument();
  });

  it("is hidden when no bureau is set up", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse(200, { enabled: false, check: null })),
    );
    const { container } = renderAs(<CreditScoreCard applicationId="app-1" canRecheck={false} />, staffMe(["auditor"]));
    await vi.waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});
