import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { OriginationMetrics } from "@lendwise/api-types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { identityReview, page, staffMe } from "@/test/fixtures";
import { jsonResponse, renderAs } from "@/test/render";

import { HomeView } from "./HomeView";
import { summarise } from "./SubmittedChart";

const METRICS: OriginationMetrics = {
  open_applications: 14,
  sla_breaches: 2,
  approval_rate_30d: "66.7",
  median_hours_to_decision_30d: "4.0",
  p90_hours_to_decision_30d: "24.8",
  submitted_per_day: [
    { date: "2026-10-22", count: 3 },
    { date: "2026-10-23", count: 5 },
    { date: "2026-10-24", count: 9 },
    { date: "2026-10-25", count: 2 },
    { date: "2026-10-26", count: 6 },
  ],
};

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async (url: string) => {
    const u = String(url);
    if (u.startsWith("/api/identity-reviews?status=pending")) return jsonResponse(200, page([identityReview(), identityReview()], "next"));
    if (u.startsWith("/api/identity-reviews?")) return jsonResponse(200, page([identityReview()]));
    return jsonResponse(200, METRICS);
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("HomeView", () => {
  it("renders KPI cards as links with label and number", async () => {
    renderAs(<HomeView />, staffMe(["credit_manager"]));
    const open = await screen.findByRole("link", { name: /^Open applications\s*14/ });
    expect(open).toHaveAttribute("href", "/applications?view=open");
    expect(screen.getByRole("link", { name: /^SLA breaches\s*2/ })).toHaveAttribute("href", "/applications?view=due");
    expect(screen.getByRole("link", { name: /^Pending ID checks\s*2\+/ })).toHaveAttribute("href", "/id-checks?status=pending");
    expect(screen.getByRole("link", { name: /^Approval rate \(30d\)\s*66\.7/ })).toBeInTheDocument();
  });

  it("section cards link each stat row to the filtered list", async () => {
    renderAs(<HomeView />, staffMe(["loan_officer"]));
    const ids = await screen.findByRole("region", { name: "ID checks" });
    expect(ids.querySelector('a[href="/id-checks?status=verified"]')).toHaveTextContent("1Verified");
    const apps = screen.getByRole("region", { name: "Applications" });
    expect(apps.querySelector('a[href="/applications?view=decided"]')).toHaveTextContent("4.0h");
  });

  it("null metrics say 'Not enough data yet'", async () => {
    fetchMock.mockImplementation(async (url: string) =>
      String(url).startsWith("/api/identity-reviews") ? jsonResponse(200, page([])) : jsonResponse(200, { ...METRICS, approval_rate_30d: null, median_hours_to_decision_30d: null, p90_hours_to_decision_30d: null }),
    );
    renderAs(<HomeView />);
    expect(await screen.findAllByText("Not enough data yet")).toHaveLength(3);
  });

  it("the chart is an image with a summary label and a data table toggle with the same numbers", async () => {
    const user = userEvent.setup();
    renderAs(<HomeView />);
    const chart = await screen.findByRole("img", { name: /Applications submitted per day/ });
    expect(chart.getAttribute("aria-label")).toBe(summarise(METRICS.submitted_per_day));
    expect(chart.getAttribute("aria-label")).toContain("25 in total, highest 9 on 24 Oct, rising overall");
    const toggle = screen.getByRole("button", { name: "Show data table" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await user.click(toggle);
    expect(screen.getByRole("button", { name: "Hide data table" })).toHaveAttribute("aria-expanded", "true");
    const rows = screen.getByRole("table", { name: "Applications submitted per day" }).querySelectorAll("tbody tr");
    expect(Array.from(rows).map((r) => r.textContent)).toEqual(["22 Oct3", "23 Oct5", "24 Oct9", "25 Oct2", "26 Oct6"]);
  });

  it("product managers see no ID check figures; errors retry", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(jsonResponse(502, { error: "backend_unavailable" }));
    renderAs(<HomeView />, staffMe(["product_manager"]));
    expect(await screen.findByText("Couldn't load the dashboard")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("link", { name: /^Open applications/ })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "ID checks" })).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("identity-reviews"))).toBe(false);
  });
});
