import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NOW, REASON_CODES, application, borrowingLimit, page } from "@/test/fixtures";
import { jsonResponse, routeFetch } from "@/test/http";
import { HomeView } from "./HomeView";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("HomeView", () => {
  it("loads applications from the API and never reads localStorage", async () => {
    const getItem = vi.spyOn(Storage.prototype, "getItem");
    const fetchMock = routeFetch({
      "/api/me/borrowing-limit": () => jsonResponse(200, borrowingLimit()),
      "/api/me/loan-applications": () => jsonResponse(200, page([application("in_review")])),
    });
    render(<HomeView now={NOW} />);
    expect(await screen.findByText("We're reviewing your application")).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([u]) => String(u))).toContain("/api/me/loan-applications?limit=20");
    expect(getItem).not.toHaveBeenCalled();
  });

  it("shows 'Your offer is ready' with the total to repay and a link to the offer", async () => {
    routeFetch({
      "/api/me/borrowing-limit": () => jsonResponse(200, borrowingLimit()),
      "/api/me/loan-applications": () => jsonResponse(200, page([application("approved")])),
    });
    render(<HomeView now={NOW} />);
    const card = (await screen.findByRole("heading", { name: "Your offer is ready" })).closest("article")!;
    expect(within(card).getByText("UGX 1,089,300")).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: /review your offer/i })).toHaveAttribute(
      "href",
      "/applications/app-0001/offer",
    );
    expect(within(card).getByText(/in 7 days/)).toBeInTheDocument();
  });

  it("shows the borrower wording of the reason codes on rejection, never officer ids or notes", async () => {
    const rejected = application("rejected", {
      // A misbehaving backend must still not leak staff-only fields into the borrower UI.
      assignee_id: "officer-42",
      decision: {
        outcome: "reject",
        reason_codes: ["R02", "R05"],
        decided_at: "2026-10-25T07:00:00Z",
        actor_id: "officer-42",
        note: "Internal: applicant sounded unsure",
      },
    });
    routeFetch({
      "/api/me/borrowing-limit": () => jsonResponse(200, borrowingLimit()),
      "/api/me/loan-applications": () => jsonResponse(200, page([rejected])),
      "/api/reason-codes": () => jsonResponse(200, REASON_CODES),
    });
    const { container } = render(<HomeView now={NOW} />);
    expect(
      await screen.findByText("The repayments would be too high compared with the income you told us about."),
    ).toBeInTheDocument();
    expect(screen.getByText(/already have loans/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/officer-42|Internal|DTI|arrears \(internal\)|R02/);
    for (const chip of screen.getAllByText("Not approved")) {
      expect(chip.closest("[data-tone]")).toHaveAttribute("data-tone", "neutral");
    }
  });

  it("falls back to general wording when reason codes are unavailable", async () => {
    routeFetch({
      "/api/me/borrowing-limit": () => jsonResponse(200, borrowingLimit()),
      "/api/me/loan-applications": () => jsonResponse(200, page([application("rejected")])),
      "/api/reason-codes": () => jsonResponse(403, { error: "forbidden", detail: "staff only" }),
    });
    render(<HomeView now={NOW} />);
    expect(await screen.findByText(/could not offer a loan right now/)).toBeInTheDocument();
  });

  it("offers a cost check when there are no applications (no fake balances)", async () => {
    routeFetch({ "/api/me/loan-applications": () => jsonResponse(200, page([])) });
    render(<HomeView now={NOW} />);
    expect(await screen.findByRole("heading", { name: "Check your loan cost" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /check your loan cost/i })).toHaveAttribute("href", "/apply");
    expect(document.body.textContent).not.toMatch(/UGX/);
  });

  it("features the newest application and lists every application in the loan history", async () => {
    routeFetch({
      "/api/me/borrowing-limit": () => jsonResponse(200, borrowingLimit()),
      "/api/me/loan-applications": () =>
        jsonResponse(
          200,
          page([
            application("rejected", { id: "old", submitted_at: "2026-09-01T08:00:00Z" }),
            application("approved", { id: "new" }),
          ]),
        ),
      "/api/reason-codes": () => jsonResponse(200, REASON_CODES),
    });
    render(<HomeView now={NOW} />);
    expect(await screen.findByRole("heading", { name: "Your offer is ready" })).toBeInTheDocument();
    const history = screen.getByRole("heading", { name: "Loan history" }).closest("section")!;
    const links = within(history).getAllByRole("link", { name: /^View/ });
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["/applications/new", "/applications/old"]);
  });

  it("greets the borrower and shows their mobile money line", async () => {
    routeFetch({
      "/api/me/borrowing-limit": () => jsonResponse(200, borrowingLimit()),
      "/api/me/loan-applications": () =>
        jsonResponse(200, page([application("rejected")])),
      "/api/reason-codes": () => jsonResponse(200, REASON_CODES),
    });
    render(<HomeView now={NOW} firstName="Sarah" mobileMoneyNumber="256772123456" />);
    expect(screen.getByRole("heading", { level: 1, name: "Welcome back, Sarah!" })).toBeInTheDocument();
    const momo = screen.getByRole("heading", { name: "MTN MoMo status" }).closest("section")!;
    expect(within(momo).getByText("+256 772 123 456")).toBeInTheDocument();
    expect(within(momo).getByRole("img", { name: "MTN MoMo" })).toHaveAttribute("src", "/brands/mtn.svg");
    expect(within(momo).getByText("Connected")).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /apply for a new loan/i })).toHaveAttribute("href", "/apply");
  });

  it("shows a retry on 502", async () => {
    routeFetch({
      "/api/me/borrowing-limit": () => jsonResponse(200, borrowingLimit()),
      "/api/me/loan-applications": () => jsonResponse(502, { error: "backend_unavailable", detail: "down" }),
    });
    render(<HomeView now={NOW} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/unavailable right now/);
    expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();
  });

  it("shows the identity banner until identity is verified", async () => {
    routeFetch({ "/api/me/loan-applications": () => jsonResponse(200, page([])) });
    const { rerender } = render(<HomeView now={NOW} identityStatus="not_started" />);
    expect(screen.getByRole("link", { name: "Verify now" })).toHaveAttribute("href", "/verify-identity");
    rerender(<HomeView now={NOW} identityStatus="pending" />);
    expect(screen.getByRole("heading", { name: "We're checking your ID" })).toBeInTheDocument();
    rerender(<HomeView now={NOW} identityStatus="verified" />);
    expect(screen.queryByTestId("identity-banner")).not.toBeInTheDocument();
  });
});
