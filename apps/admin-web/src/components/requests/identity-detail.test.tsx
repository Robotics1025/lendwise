import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { IdentityReview } from "@lendwise/api-types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { notify } from "@/components/app/notify";
import { expectNoAxeViolations } from "@/test/axe";
import { identityReview, staffMe } from "@/test/fixtures";
import { jsonResponse, renderAs } from "@/test/render";

import { IdentityDetail } from "./IdentityDetail";
import { celebrate } from "@/components/app/SuccessOverlay";

vi.mock("@/components/app/SuccessOverlay", async (real) => ({ ...(await real<object>()), celebrate: vi.fn() }));

vi.mock("@/components/app/notify", () => ({ notify: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

let fetchMock: ReturnType<typeof vi.fn>;
let reviews: Response[];
let decisions: Response[];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-28T09:00:00Z"));
  vi.mocked(notify.success).mockClear();
  vi.mocked(notify.info).mockClear();
  reviews = [jsonResponse(200, identityReview())];
  decisions = [];
  fetchMock = vi.fn(async (url: string) => {
    const u = String(url);
    if (u.endsWith("/decision")) return decisions.length > 1 ? decisions.shift()! : decisions[0]!;
    if (u.startsWith("/api/identity-reviews/")) return (reviews.length > 1 ? reviews.shift()! : reviews[0]!).clone();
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

async function confirmIn(user: ReturnType<typeof setup>, button: string) {
  await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: button }));
}

describe("IdentityDetail", () => {
  it("shows every detail including age, and the three photos through the no-store proxy", async () => {
    const { container } = renderAs(<IdentityDetail accountId="acc-sarah" />);
    expect(await screen.findByRole("heading", { level: 1, name: "Sarah Namutebi" })).toBeInTheDocument();
    for (const text of ["sarah@example.com", "256772123456", "012345678", "12 Mar 1994", "32 years"]) expect(screen.getAllByText(text, { exact: false }).length).toBeGreaterThan(0);
    expect(screen.getAllByText("CM9001234567AB", { exact: false }).length).toBeGreaterThan(0);
    const imgs = screen.getAllByRole("img", { name: /of Sarah Namutebi/ });
    expect(imgs.map((i) => i.getAttribute("src"))).toEqual([
      "/api/identity-reviews/acc-sarah/documents/id_front",
      "/api/identity-reviews/acc-sarah/documents/id_back",
      "/api/identity-reviews/acc-sarah/documents/selfie",
    ]);
    expect(screen.getByRole("link", { name: "Back to ID checks" })).toHaveAttribute("href", "/requests?tab=id-checks");
    expect(screen.getByRole("link", { name: "Customer profile" })).toHaveAttribute("href", "/customers/acc-sarah");
    await expectNoAxeViolations(container);
  });

  it("opens a photo full size with zoom and rotate", async () => {
    const user = setup();
    renderAs(<IdentityDetail accountId="acc-sarah" />);
    await user.click(await screen.findByRole("button", { name: "Open id front full size" }));
    const dialog = screen.getByRole("dialog", { name: "ID front, Sarah Namutebi" });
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

  it("offers Retry when a photo fails to load", async () => {
    const user = setup();
    renderAs(<IdentityDetail accountId="acc-sarah" />);
    const img = (await screen.findAllByRole("img", { name: /of Sarah Namutebi/ }))[2]!;
    fireEvent.error(img);
    const alert = await screen.findByText(/Couldn't load the selfie/);
    await user.click(within(alert.closest("[role=alert]") as HTMLElement).getByRole("button", { name: "Retry" }));
    expect(screen.getAllByRole("img", { name: /of Sarah Namutebi/ })[2]).toHaveAttribute("src", "/api/identity-reviews/acc-sarah/documents/selfie?attempt=1");
  });

  it("verifies only once every check is ticked, then sends ID_OK with an Idempotency-Key", async () => {
    const user = setup();
    decisions = [jsonResponse(200, identityReview({ status: "verified", decided_by: "staff-ann", decided_at: "2026-10-28T09:05:00Z", reason_code: "ID_OK", note: "All good" }))];
    renderAs(<IdentityDetail accountId="acc-sarah" />);
    await user.click(await screen.findByRole("radio", { name: "Verify" }));
    await user.click(screen.getByRole("button", { name: "Verify…" }));
    expect(screen.getByText(/Tick every check/)).toBeInTheDocument();
    for (const box of screen.getAllByRole("checkbox", { name: /: matches$/ })) await user.click(box);
    await user.type(screen.getByLabelText("Internal note"), "All good");
    await user.click(screen.getByRole("button", { name: "Verify…" }));
    const dialog = screen.getByRole("alertdialog", { name: "Verify this ID?" });
    expect(within(dialog).getByText("ID_OK")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Verify ID" }));
    expect(await screen.findByRole("heading", { name: "Identity verified" })).toBeInTheDocument();
    expect(celebrate).toHaveBeenCalledWith(expect.objectContaining({ title: "Identity verified" }));
    const [url, init] = decisionCalls()[0]!;
    expect(url).toBe("/api/identity-reviews/acc-sarah/decision");
    expect(JSON.parse(init.body)).toEqual({ outcome: "verify", reason_code: "ID_OK", note: "All good" });
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toMatch(/^.{8,128}$/);
  });

  it("rejects with a contract reason, suggested from the first unticked check", async () => {
    const user = setup();
    decisions = [jsonResponse(200, identityReview({ status: "rejected", reason_code: "NAME_MISMATCH", decided_by: "staff-ann" }))];
    renderAs(<IdentityDetail accountId="acc-sarah" />);
    await user.click(await screen.findByRole("radio", { name: "Reject" }));
    expect(screen.getByRole("radio", { name: /Name doesn't match/ })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: /Selfie doesn't match/ }));
    await user.click(screen.getByRole("button", { name: "Reject…" }));
    await confirmIn(user, "Reject ID");
    expect(await screen.findByRole("heading", { name: "Identity rejected" })).toBeInTheDocument();
    expect(JSON.parse(decisionCalls()[0]![1].body)).toMatchObject({ outcome: "reject", reason_code: "SELFIE_MISMATCH" });
  });

  it("reuses the key on retry after a network failure", async () => {
    const user = setup();
    decisions = [jsonResponse(502, { error: "backend_unavailable" }), jsonResponse(200, identityReview({ status: "rejected", reason_code: "ID_UNREADABLE" }))];
    renderAs(<IdentityDetail accountId="acc-sarah" />);
    await user.click(await screen.findByRole("radio", { name: "Reject" }));
    await user.click(screen.getByRole("radio", { name: /ID photos unreadable/ }));
    await user.click(screen.getByRole("button", { name: "Reject…" }));
    await confirmIn(user, "Reject ID");
    await user.click(await screen.findByRole("button", { name: "Retry recording decision" }));
    await waitFor(() => expect(decisionCalls()).toHaveLength(2));
    const keys = decisionCalls().map((c) => (c[1].headers as Record<string, string>)["Idempotency-Key"]);
    expect(keys[0]).toBe(keys[1]);
  });

  it("on 409 re-fetches and says it was already decided", async () => {
    const user = setup();
    reviews = [jsonResponse(200, identityReview()), jsonResponse(200, identityReview({ status: "verified", decided_by: "staff-bob", reason_code: "ID_OK" }))];
    decisions = [jsonResponse(409, { error: "state_conflict", detail: "not pending" })];
    renderAs(<IdentityDetail accountId="acc-sarah" />);
    await user.click(await screen.findByRole("radio", { name: "Reject" }));
    await user.click(screen.getByRole("button", { name: "Reject…" }));
    await confirmIn(user, "Reject ID");
    expect(await screen.findByRole("heading", { name: "Identity verified" })).toBeInTheDocument();
    expect(notify.info).toHaveBeenCalledWith("Already decided", expect.stringMatching(/already decided by staff-bob/));
  });

  it("auditors get the record read-only with no photos", async () => {
    renderAs(<IdentityDetail accountId="acc-sarah" />, staffMe(["auditor"]));
    expect(await screen.findByText(/ID photos are shown only to loan officers and credit managers/)).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /of Sarah/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("/documents/"))).toBe(false);
  });

  it("without a selfie the photo check does not apply", async () => {
    reviews = [jsonResponse(200, identityReview({ documents: [{ kind: "id_front", uploaded_at: "x" }, { kind: "id_back", uploaded_at: "x" }] } as Partial<IdentityReview>))];
    renderAs(<IdentityDetail accountId="acc-sarah" />);
    expect(await screen.findByText("Not applicable: no selfie")).toBeInTheDocument();
    expect(screen.getByText("Not uploaded")).toBeInTheDocument();
    expect(screen.getAllByRole("checkbox", { name: /: matches$/ })).toHaveLength(4);
  });

  it("shows Retry when the check can't load", async () => {
    reviews = [jsonResponse(502, { error: "backend_unavailable" })];
    renderAs(<IdentityDetail accountId="acc-sarah" />);
    expect(await screen.findByText("Couldn't load this ID check")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});
