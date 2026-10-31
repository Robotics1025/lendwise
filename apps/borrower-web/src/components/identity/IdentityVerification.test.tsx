import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { IdentityView } from "@/lib/api-types";
import { IDENTITY_DETAILS_SAVED, identityView } from "@/test/fixtures";
import { jsonResponse, routeFetch } from "@/test/http";

const upload = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock("@/lib/client-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/client-api")>()),
  uploadIdentityDocument: upload.fn,
}));
vi.mock("@/lib/image", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/image")>()),
  prepareImage: vi.fn(async (file: File) => ({ ok: true, blob: file, width: 1600, height: 1000, filename: file.name })),
}));

const { IdentityVerification } = await import("./IdentityVerification");

let n = 0;
const generateKey = () => `identity-key-${++n}`;
const NOW = new Date("2026-10-25T06:00:00Z");

beforeEach(() => {
  n = 0;
  upload.fn.mockReset();
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.unstubAllGlobals());

function fillDetails(nin = "cm9001234567ab", card = "012345678", dob = ["12", "3", "1994"]) {
  fireEvent.change(screen.getByLabelText("NIN (National Identification Number)"), { target: { value: nin } });
  fireEvent.change(screen.getByLabelText("Card number"), { target: { value: card } });
  fireEvent.change(screen.getByLabelText("Day"), { target: { value: dob[0] } });
  fireEvent.change(screen.getByLabelText("Month"), { target: { value: dob[1] } });
  fireEvent.change(screen.getByLabelText("Year"), { target: { value: dob[2] } });
}

function photo(name = "front.jpg") {
  return new File([new Uint8Array(100)], name, { type: "image/jpeg" });
}

describe("IdentityVerification", () => {
  it("shows the NIN grouped and upper-cased, and validates every field next to it", async () => {
    routeFetch({ "/api/me/identity": () => jsonResponse(200, identityView()) });
    render(<IdentityVerification variant="page" now={NOW} generateKey={generateKey} />);
    await screen.findByRole("heading", { name: "Verify your identity" });
    const nin = screen.getByLabelText("NIN (National Identification Number)");
    fireEvent.change(nin, { target: { value: "cm9001234567ab" } });
    expect(nin).toHaveValue("CM90 0123 4567 AB");

    fireEvent.change(nin, { target: { value: "XX12" } });
    fireEvent.change(screen.getByLabelText("Card number"), { target: { value: "12ab3" } });
    expect(screen.getByLabelText("Card number")).toHaveValue("123");
    fireEvent.click(screen.getByRole("button", { name: "Save and continue" }));
    expect(nin).toHaveAccessibleDescription(/14 letters and numbers/);
    expect(nin).toHaveFocus();
    expect(screen.getByLabelText("Card number")).toHaveAccessibleDescription(/9 digits/);
    expect(screen.getByText("Enter your date of birth.")).toBeInTheDocument();
  });

  it("saves details, uploads both sides with progress, then submits and shows pending", async () => {
    let view: IdentityView = identityView();
    const fetchMock = routeFetch({
      "/api/me/identity/submission": () => {
        view = { ...view, status: "pending", submitted_at: "2026-10-25T06:00:00Z" };
        return jsonResponse(200, view);
      },
      "/api/me/identity": (init) => {
        if (init?.method === "PUT") view = identityView(IDENTITY_DETAILS_SAVED);
        return jsonResponse(200, view);
      },
    });
    upload.fn.mockImplementation(async (kind: string, _blob: Blob, _name: string, options: { onProgress?: (p: number) => void }) => {
      options.onProgress?.(50);
      view = { ...view, documents: [...view.documents, { kind: kind as "id_front", uploaded_at: "2026-10-25T06:00:00Z", content_type: "image/jpeg" as const }] };
      return { ok: true, status: 201, data: view };
    });

    render(<IdentityVerification variant="page" next="apply" now={NOW} generateKey={generateKey} />);
    await screen.findByRole("heading", { name: "Verify your identity" });
    fillDetails();
    fireEvent.click(screen.getByRole("button", { name: "Save and continue" }));

    expect(await screen.findByRole("heading", { name: "Photos of your ID" })).toBeInTheDocument();
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT")!;
    expect(JSON.parse(String(put[1]!.body))).toEqual({
      nin: "CM9001234567AB",
      card_number: "012345678",
      date_of_birth: "1994-03-12",
    });
    expect((put[1]!.headers as Record<string, string>)["Idempotency-Key"]).toBe("identity-key-1");
    expect(screen.getByText("CM•••••••••7AB")).toBeInTheDocument();
    expect(screen.queryByText("Selfie")).not.toBeInTheDocument();

    // Submitting without photos points at the first missing one.
    fireEvent.click(screen.getByRole("button", { name: "Send for checking" }));
    expect(screen.getByText("Add a photo: front of your id.")).toBeInTheDocument();

    const front = screen.getByLabelText("Front of your ID: take photo");
    expect(front).toHaveAttribute("capture", "environment");
    expect(front).toHaveAttribute("accept", "image/*");
    await act(async () => {
      fireEvent.change(front, { target: { files: [photo()] } });
    });
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Back of your ID: take photo"), { target: { files: [photo("back.jpg")] } });
    });
    expect(upload.fn.mock.calls.map((c) => c[0])).toEqual(["id_front", "id_back"]);
    expect(screen.getAllByText("Uploaded")).toHaveLength(2);
    expect(screen.getByAltText("Preview of front of your id")).toBeInTheDocument();
    expect(screen.getByLabelText("Front of your ID: retake photo")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Send for checking" }));
    expect(await screen.findByRole("heading", { name: "We're checking your ID" })).toBeInTheDocument();
    expect(screen.getByText(/up to 1 working day/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Continue to your application/ })).toHaveAttribute("href", "/apply");
  });

  it("shows the contract's upload errors in plain words", async () => {
    routeFetch({ "/api/me/identity": () => jsonResponse(200, identityView(IDENTITY_DETAILS_SAVED)) });
    upload.fn.mockResolvedValue({ ok: false, status: 413, code: "file_too_large", message: "x" });
    render(<IdentityVerification variant="page" now={NOW} />);
    const front = await screen.findByLabelText("Front of your ID: take photo");
    await act(async () => {
      fireEvent.change(front, { target: { files: [photo()] } });
    });
    expect(screen.getByText(/larger than 5 MB/)).toBeInTheDocument();
    expect(screen.getByLabelText("Front of your ID: take photo")).toHaveAttribute("aria-invalid", "true");
  });

  it("asks for a selfie with the front camera when the backend requires one", async () => {
    routeFetch({
      "/api/me/identity": () => jsonResponse(200, identityView({ ...IDENTITY_DETAILS_SAVED, selfie_required: true })),
    });
    render(<IdentityVerification variant="page" now={NOW} />);
    expect(await screen.findByLabelText("Selfie: take photo")).toHaveAttribute("capture", "user");
  });

  it("explains what is missing when the backend says identity_incomplete", async () => {
    routeFetch({
      "/api/me/identity/submission": () =>
        jsonResponse(422, { error: "identity_incomplete", detail: "x", missing: ["selfie"] }),
      "/api/me/identity": () =>
        jsonResponse(
          200,
          identityView({
            ...IDENTITY_DETAILS_SAVED,
            documents: [
              { kind: "id_front", uploaded_at: "2026-10-25T06:00:00Z", content_type: "image/jpeg" as const },
              { kind: "id_back", uploaded_at: "2026-10-25T06:00:00Z", content_type: "image/jpeg" as const },
            ],
          }),
        ),
    });
    render(<IdentityVerification variant="page" now={NOW} />);
    fireEvent.click(await screen.findByRole("button", { name: "Send for checking" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("We still need a selfie.");
  });

  it("shows the rejection reason and lets the borrower fix and resubmit", async () => {
    routeFetch({
      "/api/me/identity": () =>
        jsonResponse(
          200,
          identityView({
            ...IDENTITY_DETAILS_SAVED,
            status: "rejected",
            rejection_reason: "The photo of the front of your ID was too blurry to read.",
            documents: [{ kind: "id_front", uploaded_at: "2026-10-25T06:00:00Z", content_type: "image/jpeg" as const }],
          }),
        ),
    });
    render(<IdentityVerification variant="page" now={NOW} />);
    expect(await screen.findByRole("heading", { name: "We couldn't verify your ID" })).toBeInTheDocument();
    expect(screen.getByText(/too blurry/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Fix and resubmit" }));
    expect(screen.getByRole("heading", { name: "Verify your identity" })).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent(/too blurry/);
    expect(screen.getByLabelText("Front of your ID: retake photo")).toBeInTheDocument();
  });

  it("shows a verified identity as done", async () => {
    routeFetch({ "/api/me/identity": () => jsonResponse(200, identityView({ status: "verified" })) });
    render(<IdentityVerification variant="page" />);
    expect(await screen.findByRole("heading", { name: "Your identity is verified" })).toBeInTheDocument();
  });

  it("can be skipped during onboarding", async () => {
    routeFetch({ "/api/me/identity": () => jsonResponse(200, identityView()) });
    const onSkip = vi.fn();
    render(<IdentityVerification variant="onboarding" onSkip={onSkip} />);
    fireEvent.click(await screen.findByRole("button", { name: "I'll do this later" }));
    await waitFor(() => expect(onSkip).toHaveBeenCalled());
  });
});
