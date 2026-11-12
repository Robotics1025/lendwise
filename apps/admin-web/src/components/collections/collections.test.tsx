import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { expectNoAxeViolations } from "@/test/axe";
import { staffMe } from "@/test/fixtures";
import { jsonResponse, renderAs } from "@/test/render";
import { collectionItem, customer } from "@/test/servicing-fixtures";

import { clearBorrowerNames } from "../BorrowerName";
import { CollectionList } from "./CollectionList";

let fetchMock: ReturnType<typeof vi.fn>;
function stub(handler: (url: URL) => Response) {
  fetchMock = vi.fn(async (input: RequestInfo | URL) => handler(new URL(String(input), "http://localhost")));
  vi.stubGlobal("fetch", fetchMock);
}

beforeEach(() => clearBorrowerNames());
afterEach(() => vi.unstubAllGlobals());

const ITEMS = [
  collectionItem({ loan_id: "loan-40", borrower_id: "acc-a", days_overdue: 40, bucket: "31+", amount_overdue: "280000" }),
  collectionItem({ loan_id: "loan-12", borrower_id: "acc-james", days_overdue: 12, bucket: "8-30" }),
  collectionItem({ loan_id: "loan-3", borrower_id: "acc-c", days_overdue: 3, bucket: "1-7" }),
];

function handler(next: number | null = null) {
  return (url: URL) => {
    if (url.pathname === "/api/collections") {
      if (url.searchParams.get("offset") === "50") return jsonResponse(200, { items: [collectionItem({ loan_id: "loan-2", days_overdue: 2, bucket: "1-7" })], next_offset: null });
      return jsonResponse(200, { items: ITEMS, next_offset: next });
    }
    if (url.pathname.startsWith("/api/customers/")) {
      const id = decodeURIComponent(url.pathname.split("/").pop()!);
      return id === "acc-james" ? jsonResponse(200, customer({ id, full_name: "James Okello" })) : jsonResponse(404, { error: "not_found", detail: "" });
    }
    throw new Error(`Unexpected fetch ${url}`);
  };
}

describe("CollectionList", () => {
  it("lists overdue loans in the API's order with buckets, contact and loan links, axe clean", async () => {
    stub(handler());
    const { container } = renderAs(<CollectionList />, staffMe(["credit_manager"]));
    const table = await screen.findByRole("table", { name: "Overdue loans" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((r) => r.getAttribute("data-testid"))).toEqual(["collection-loan-40", "collection-loan-12", "collection-loan-3"]);
    const james = screen.getByTestId("collection-loan-12");
    expect(james).toHaveTextContent("12 days");
    expect(james).toHaveTextContent("8–30 days");
    expect(james).toHaveTextContent("**********321");
    expect(await within(james).findByText("James Okello")).toBeInTheDocument();
    expect(within(james).getByRole("link", { name: /open loan loan-12/ })).toHaveAttribute("href", "/loans/loan-12");
    expect(screen.getByTestId("reminder-note")).toHaveTextContent("can't send one by hand");
    expect(screen.queryByRole("button", { name: /remind/i })).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("filters by bucket and back", async () => {
    const user = userEvent.setup();
    stub(handler());
    renderAs(<CollectionList />, staffMe(["operations"]));
    await screen.findByRole("table");
    const buckets = screen.getByRole("region", { name: "Overdue buckets" });
    await user.click(within(buckets).getByRole("button", { name: /31\+ days overdue/ }));
    const table = screen.getByRole("table", { name: "Overdue loans, 31+ days" });
    expect(within(table).getAllByRole("row")).toHaveLength(2);
    await user.click(within(buckets).getByRole("button", { name: /^Overdue loans/ }));
    expect(within(screen.getByRole("table", { name: "Overdue loans" })).getAllByRole("row")).toHaveLength(4);
  });

  it("loads more by offset", async () => {
    const user = userEvent.setup();
    stub(handler(50));
    renderAs(<CollectionList />, staffMe(["auditor"]));
    await screen.findByRole("table");
    await user.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByTestId("collection-loan-2")).toBeInTheDocument();
    await waitFor(() => expect(fetchMock.mock.calls.some((c) => String(c[0]) === "/api/collections?limit=50&offset=50")).toBe(true));
  });

  it("shows the empty and error states", async () => {
    const user = userEvent.setup();
    let fail = true;
    stub((url) => (url.pathname === "/api/collections" ? (fail ? jsonResponse(502, { error: "backend_unavailable", detail: "" }) : jsonResponse(200, { items: [], next_offset: null })) : jsonResponse(404, {})));
    renderAs(<CollectionList />, staffMe(["loan_officer"]));
    expect(await screen.findByText("Couldn't load collections")).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No loan is overdue")).toBeInTheDocument();
  });
});
