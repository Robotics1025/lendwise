import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { IdentityReview } from "@lendwise/api-types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { identityReview, page, staffMe } from "@/test/fixtures";
import { jsonResponse, renderAs } from "@/test/render";

import { IdentityQueue } from "./IdentityQueue";
import { IdentityReviewView } from "./IdentityReviewView";

let fetchMock: ReturnType<typeof vi.fn>;
let reviews: Response[];
let decisions: Response[];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-28T09:00:00Z"));
  reviews = [jsonResponse(200, identityReview())];
  decisions = [];
  fetchMock = vi.fn(async (url: string) => {
    const u = String(url);
    if (u.startsWith("/api/identity-reviews?")) return jsonResponse(200, page([identityReview(), identityReview({ account_id: "acc-2", full_name: "John Ssempa" })], "c2"));
    if (u.endsWith("/decision")) return decisions.length > 1 ? decisions.shift()! : decisions[0];
    if (u.startsWith("/api/identity-reviews/")) return (reviews.length > 1 ? reviews.shift()! : reviews[0]).clone();
    throw new Error(`unexpected ${u}`);
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const setup = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
const decisionCalls = () => fetchMock.mock.calls.filter((c) => String(c[0]).endsWith("/decision"));

describe("IdentityQueue", () => {
  it("lists pending IDs in the backend's (oldest-first) order with waiting time", async () => {
    renderAs(<IdentityQueue tab="pending" />);
    const links = await screen.findAllByRole("link", { name: /Sarah Namutebi|John Ssempa/ });
    expect(links.map((l) => l.textContent)).toEqual(["Sarah Namutebi", "John Ssempa"]);
    expect(links[0]).toHaveAttribute("href", "/id-checks/acc-sarah");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/identity-reviews?status=pending&limit=25");
    expect(screen.getAllByText("47h")).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Pending" })).toHaveAttribute("aria-current", "page");
    expect(screen.getAllByText("ID check pending")[0].closest("[data-tone]")!.querySelector("svg")).not.toBeNull();
  });

  it("Verified and Rejected tabs query their status", async () => {
    renderAs(<IdentityQueue tab="rejected" />);
    await screen.findAllByRole("link", { name: /Sarah/ });
    expect(fetchMock.mock.calls[0][0]).toBe("/api/identity-reviews?status=rejected&limit=25");
  });

  it("has empty and error states", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, page([])));
    const { unmount } = renderAs(<IdentityQueue tab="pending" />);
    expect(await screen.findByText(/No ID checks are waiting/)).toBeInTheDocument();
    unmount();
    fetchMock.mockResolvedValueOnce(jsonResponse(502, { error: "backend_unavailable" }));
    renderAs(<IdentityQueue tab="pending" />);
    expect(await screen.findByText("Couldn't load ID checks")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});

describe("IdentityReviewView", () => {
  it("shows every detail including age, and the three images through the no-store proxy", async () => {
    renderAs(<IdentityReviewView accountId="acc-sarah" />);
    expect(await screen.findByRole("heading", { name: "Sarah Namutebi" })).toBeInTheDocument();
    for (const text of ["sarah@example.com", "256772123456", "012345678", "12 Mar 1994", "32 years"]) expect(screen.getAllByText(text, { exact: false }).length).toBeGreaterThan(0);
    expect(screen.getAllByText("CM9001234567AB", { exact: false }).length).toBeGreaterThan(0);
    const imgs = screen.getAllByRole("img", { name: /of Sarah Namutebi/ });
    expect(imgs.map((i) => i.getAttribute("src"))).toEqual([
      "/api/identity-reviews/acc-sarah/documents/id_front",
      "/api/identity-reviews/acc-sarah/documents/id_back",
      "/api/identity-reviews/acc-sarah/documents/selfie",
    ]);
  });

  it("opens an image full size with zoom and rotate", async () => {
    const user = setup();
    renderAs(<IdentityReviewView accountId="acc-sarah" />);
    await user.click(await screen.findByRole("button", { name: "Open id front full size" }));
    const dialog = screen.getByRole("dialog", { name: "ID front — Sarah Namutebi" });
    const img = within(dialog).getByTestId("viewer-image");
    expect(img.style.transform).toBe("rotate(0deg) scale(1)");
    await user.click(within(dialog).getByRole("button", { name: "Zoom in" }));
    await user.click(within(dialog).getByRole("button", { name: "Rotate 90 degrees clockwise" }));
    expect(img.style.transform).toBe("rotate(90deg) scale(1.5)");
    expect(within(dialog).getByText("150%")).toBeInTheDocument();
    await user.keyboard("-");
    expect(img.style.transform).toBe("rotate(90deg) scale(1)");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("offers Retry when an image fails to load", async () => {
    const user = setup();
    renderAs(<IdentityReviewView accountId="acc-sarah" />);
    const img = (await screen.findAllByRole("img", { name: /of Sarah Namutebi/ }))[2];
    fireEvent.error(img);
    const alert = await screen.findByText(/Couldn't load the selfie/);
    await user.click(within(alert.closest("[role=alert]") as HTMLElement).getByRole("button", { name: "Retry" }));
    expect(screen.getAllByRole("img", { name: /of Sarah Namutebi/ })[2]).toHaveAttribute("src", "/api/identity-reviews/acc-sarah/documents/selfie?attempt=1");
  });

  it("only verifies once every check is ticked, then sends ID_OK with an Idempotency-Key", async () => {
    const user = setup();
    decisions = [jsonResponse(200, identityReview({ status: "verified", decided_by: "staff-ann", decided_at: "2026-10-28T09:05:00Z", reason_code: "ID_OK", note: "All good" }))];
    renderAs(<IdentityReviewView accountId="acc-sarah" />);
    await user.click(await screen.findByRole("radio", { name: "Verify" }));
    await user.click(screen.getByRole("button", { name: "Verify…" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Tick every check/);
    for (const box of screen.getAllByRole("checkbox", { name: /: matches$/ })) await user.click(box);
    await user.type(screen.getByLabelText(/internal note/i), "All good");
    await user.click(screen.getByRole("button", { name: "Verify…" }));
    const dialog = screen.getByRole("dialog", { name: "Confirm ID verification" });
    expect(within(dialog).getByText("ID_OK")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Verify ID" }));
    expect(await screen.findByRole("heading", { name: "Identity verified" })).toBeInTheDocument();
    const [url, init] = decisionCalls()[0];
    expect(url).toBe("/api/identity-reviews/acc-sarah/decision");
    expect(JSON.parse(init.body)).toEqual({ outcome: "verify", reason_code: "ID_OK", note: "All good" });
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toMatch(/^.{8,128}$/);
  });

  it("rejects with a contract reason code, suggested from the first unticked check", async () => {
    const user = setup();
    decisions = [jsonResponse(200, identityReview({ status: "rejected", reason_code: "NAME_MISMATCH", decided_by: "staff-ann" }))];
    renderAs(<IdentityReviewView accountId="acc-sarah" />);
    await user.click(await screen.findByRole("radio", { name: "Reject" }));
    expect(screen.getByRole("radio", { name: /NAME_MISMATCH/ })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: /SELFIE_MISMATCH/ }));
    await user.click(screen.getByRole("button", { name: "Reject…" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Reject ID" }));
    expect(await screen.findByRole("heading", { name: "Identity rejected" })).toBeInTheDocument();
    expect(JSON.parse(decisionCalls()[0][1].body)).toMatchObject({ outcome: "reject", reason_code: "SELFIE_MISMATCH" });
  });

  it("reuses the key on retry after a network failure", async () => {
    const user = setup();
    decisions = [jsonResponse(502, { error: "backend_unavailable" }), jsonResponse(200, identityReview({ status: "rejected", reason_code: "ID_UNREADABLE" }))];
    renderAs(<IdentityReviewView accountId="acc-sarah" />);
    await user.click(await screen.findByRole("radio", { name: "Reject" }));
    await user.click(screen.getByRole("radio", { name: /ID_UNREADABLE/ }));
    await user.click(screen.getByRole("button", { name: "Reject…" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Reject ID" }));
    await user.click(await screen.findByRole("button", { name: "Retry recording decision" }));
    await waitFor(() => expect(decisionCalls()).toHaveLength(2));
    const keys = decisionCalls().map((c) => (c[1].headers as Record<string, string>)["Idempotency-Key"]);
    expect(keys[0]).toBe(keys[1]);
  });

  it("on 409 re-fetches and says it was already decided", async () => {
    const user = setup();
    reviews = [jsonResponse(200, identityReview()), jsonResponse(200, identityReview({ status: "verified", decided_by: "staff-bob", reason_code: "ID_OK" }))];
    decisions = [jsonResponse(409, { error: "state_conflict", detail: "not pending" })];
    renderAs(<IdentityReviewView accountId="acc-sarah" />);
    await user.click(await screen.findByRole("radio", { name: "Reject" }));
    await user.click(screen.getByRole("button", { name: "Reject…" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Reject ID" }));
    expect(await screen.findByText(/already decided by staff-bob/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Identity verified" })).toBeInTheDocument();
  });

  it("auditors get the record read-only with no images", async () => {
    renderAs(<IdentityReviewView accountId="acc-sarah" />, staffMe(["auditor"]));
    expect(await screen.findByText(/ID images are only shown to loan officers and credit managers/)).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /of Sarah/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("/documents/"))).toBe(false);
  });

  it("without a selfie the photo check is not applicable", async () => {
    reviews = [jsonResponse(200, identityReview({ documents: [{ kind: "id_front", uploaded_at: "x" }, { kind: "id_back", uploaded_at: "x" }] } as Partial<IdentityReview>))];
    renderAs(<IdentityReviewView accountId="acc-sarah" />);
    expect(await screen.findByText("Not applicable")).toBeInTheDocument();
    expect(screen.getByText("Not uploaded")).toBeInTheDocument();
  });
});
