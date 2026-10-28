import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { OriginationMetrics } from "@zenka/api-types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { staffMe } from "@/test/fixtures";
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
  fetchMock = vi.fn(async () => jsonResponse(200, METRICS));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("HomeView", () => {
  it("renders four KPI tiles from the metrics", async () => {
    renderAs(<HomeView />, staffMe(["credit_manager"]));
    expect(await screen.findByText("14")).toBeInTheDocument();
    expect(screen.getByText("Open applications")).toBeInTheDocument();
    expect(screen.getByText("SLA breaches")).toBeInTheDocument();
    expect(screen.getByText("66.7")).toBeInTheDocument();
    expect(screen.getByText("4.0")).toBeInTheDocument();
    expect(screen.getByText("90% decided within 24.8 h")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/origination/metrics", expect.anything());
  });

  it("null metrics say 'Not enough data yet'", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { ...METRICS, approval_rate_30d: null, median_hours_to_decision_30d: null, p90_hours_to_decision_30d: null }));
    renderAs(<HomeView />);
    expect(await screen.findAllByText("Not enough data yet")).toHaveLength(2);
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
    const table = screen.getByRole("table", { name: "Applications submitted per day" });
    const rows = table.querySelectorAll("tbody tr");
    expect(Array.from(rows).map((r) => r.textContent)).toEqual(["22 Oct3", "23 Oct5", "24 Oct9", "25 Oct2", "26 Oct6"]);
  });

  it("has a retry state and a role-aware shortcut list", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(jsonResponse(502, { error: "backend_unavailable" }));
    renderAs(<HomeView />, staffMe(["product_manager"]));
    expect(await screen.findByText("Couldn't load the metrics")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Products" })).toHaveAttribute("href", "/products");
    expect(screen.queryByRole("link", { name: "Applications" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("14")).toBeInTheDocument();
  });
});
