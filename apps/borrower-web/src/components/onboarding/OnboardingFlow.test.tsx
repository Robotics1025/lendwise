import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { identityView } from "@/test/fixtures";
import { jsonResponse, routeFetch } from "@/test/http";

const { OnboardingFlow } = await import("./OnboardingFlow");

const PHOTOS = [
  { kind: "id_front" as const, uploaded_at: "2026-10-31T08:00:00Z", content_type: "image/jpeg" as const },
  { kind: "id_back" as const, uploaded_at: "2026-10-31T08:00:00Z", content_type: "image/jpeg" as const },
];

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

const change = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

function fillPersonal() {
  change("Full legal name", "Sarah Namutebi");
  change("Date of birth", "12031994");
  change("Phone number (+256)", "772 123 456");
  change("Nationality", "Ugandan");
  change("District of residence", "Wakiso");
  change("Residential address (village, parish or area)", "Kira, Kira parish");
}

function fillIncome() {
  fireEvent.click(screen.getByRole("radio", { name: "Self-employed" }));
  change("Occupation", "Tailor");
  change("Primary source of income", "business");
  change("Estimated monthly income (UGX)", "1200000");
}

describe("OnboardingFlow (Figma design)", () => {
  it("shows the four steps and explains every problem on step 1", async () => {
    routeFetch({ "/api/me/identity": () => jsonResponse(200, identityView()) });
    render(<OnboardingFlow initialName="" email="jane@example.com" />);
    expect(screen.getByRole("heading", { name: "Let’s get to know you" })).toBeInTheDocument();
    expect(screen.getByText(/Step 1 of 4/)).toBeInTheDocument();
    for (const step of ["Personal Information", "National ID Verification", "Employment & Income", "Review & Consent"]) {
      expect(screen.getAllByText(step).length).toBeGreaterThan(0);
    }
    click(/^Continue/);
    expect(await screen.findByText("Enter your full name.")).toBeInTheDocument();
    expect(screen.getByText("Enter your date of birth.")).toBeInTheDocument();
    expect(screen.getByText(/Enter an MTN or Airtel number/)).toBeInTheDocument();
    expect(screen.getByText("Select your nationality.")).toBeInTheDocument();
    expect(screen.getByLabelText("Full legal name")).toHaveFocus();
  });

  it("formats the date of birth as the borrower types", () => {
    routeFetch({ "/api/me/identity": () => jsonResponse(200, identityView()) });
    render(<OnboardingFlow initialName="" email={null} />);
    change("Date of birth", "12031994");
    expect(screen.getByLabelText("Date of birth")).toHaveValue("12 / 03 / 1994");
  });

  it("goes through all four steps, then saves the profile and consents and sends the ID for checking", async () => {
    const fetchMock = routeFetch({
      "/api/me/identity/submission": () => jsonResponse(200, identityView({ status: "pending", documents: PHOTOS })),
      "/api/me/identity": (init) =>
        jsonResponse(
          200,
          identityView({
            documents: PHOTOS,
            ...(init?.method === "PUT"
              ? { nin_masked: "CM90••••••••AB", card_number_masked: "•••••5678", status: "in_progress" as const }
              : {}),
          }),
        ),
      "/api/onboarding": () => jsonResponse(200, { id: "a", onboarding_completed: true }),
    });
    render(<OnboardingFlow initialName="" email={null} />);
    fillPersonal();
    click(/^Continue/);

    expect(await screen.findByRole("heading", { name: "Verify your identity" })).toHaveFocus();
    change("National Identification Number (NIN)", "cm9001234567ab");
    expect(screen.getByLabelText("National Identification Number (NIN)")).toHaveValue("CM90 0123 4567 AB");
    change("National ID card number", "012345678");
    await waitFor(() => expect(screen.getAllByText("Uploaded · Replace")).toHaveLength(2));
    click(/^Continue/);

    expect(await screen.findByRole("heading", { name: "Tell us about your income" })).toBeInTheDocument();
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT")!;
    expect(JSON.parse(String(put[1]?.body))).toEqual({
      nin: "CM9001234567AB",
      card_number: "012345678",
      date_of_birth: "1994-03-12",
    });
    fillIncome();
    expect(screen.getByLabelText("Estimated monthly income (UGX)")).toHaveValue("1,200,000");
    click(/^Continue/);

    expect(await screen.findByRole("heading", { name: "Review your information" })).toBeInTheDocument();
    expect(screen.getByText("12 March 1994")).toBeInTheDocument();
    expect(screen.getByText("+256 772 123 456")).toBeInTheDocument();
    expect(screen.getByText("UGX 1,200,000")).toBeInTheDocument();
    click(/Submit for Review/);
    expect(await screen.findByText(/Select all four to submit/)).toBeInTheDocument();
    for (const box of screen.getAllByRole("checkbox")) fireEvent.click(box);
    click(/Submit for Review/);

    expect(await screen.findByRole("heading", { name: "You're all set, Sarah" })).toBeInTheDocument();
    const onboarding = fetchMock.mock.calls.find(([url]) => String(url) === "/api/onboarding")!;
    expect(JSON.parse(String(onboarding[1]?.body))).toEqual({
      full_name: "Sarah Namutebi",
      mobile_money_number: "256772123456",
      consents: {
        privacy_notice: true,
        credit_reference_check: true,
        marketing: false,
        accurate_information: true,
        identity_verification: true,
      },
      profile: {
        nationality: "Ugandan",
        district: "Wakiso",
        address: "Kira, Kira parish",
        employment_status: "self_employed",
        occupation: "Tailor",
        employer: null,
        income_source: "business",
        monthly_income: "1200000",
      },
    });
    expect(fetchMock.mock.calls.some(([url]) => String(url) === "/api/me/identity/submission")).toBe(true);
  });

  it("needs both ID photos before leaving step 2", async () => {
    routeFetch({ "/api/me/identity": () => jsonResponse(200, identityView()) });
    render(<OnboardingFlow initialName="" email={null} />);
    fillPersonal();
    click(/^Continue/);
    await screen.findByRole("heading", { name: "Verify your identity" });
    change("National Identification Number (NIN)", "CM9001234567AB");
    change("National ID card number", "012345678");
    click(/^Continue/);
    expect(await screen.findByText("Add a photo of the front of your National ID.")).toBeInTheDocument();
    expect(screen.getByText("Add a photo of the back of your National ID.")).toBeInTheDocument();
  });

  it("Save Draft keeps the typed details in this browser and brings them back", async () => {
    routeFetch({ "/api/me/identity": () => jsonResponse(200, identityView()) });
    const { unmount } = render(<OnboardingFlow initialName="" email={null} />);
    change("Full legal name", "Sarah Namutebi");
    click("Save Draft");
    expect(await screen.findByText(/Draft saved on this device/)).toBeInTheDocument();
    unmount();
    render(<OnboardingFlow initialName="" email={null} />);
    await waitFor(() => expect(screen.getByLabelText("Full legal name")).toHaveValue("Sarah Namutebi"));
  });

  it("keeps the borrower on the review step with a clear message if saving fails", async () => {
    routeFetch({
      "/api/me/identity": () =>
        jsonResponse(
          200,
          identityView({ documents: PHOTOS, nin_masked: "CM90••", card_number_masked: "••", date_of_birth: "1994-03-12" }),
        ),
      "/api/onboarding": () => jsonResponse(502, { error: "backend_unavailable", detail: "x" }),
    });
    render(<OnboardingFlow initialName="" email={null} />);
    fillPersonal();
    click(/^Continue/);
    await screen.findByRole("heading", { name: "Verify your identity" });
    await waitFor(() =>
      expect(screen.getByLabelText("National Identification Number (NIN)")).toHaveAttribute("placeholder", "Saved: CM90••"),
    );
    click(/^Continue/);
    await screen.findByRole("heading", { name: "Tell us about your income" });
    fillIncome();
    click(/^Continue/);
    await screen.findByRole("heading", { name: "Review your information" });
    for (const box of screen.getAllByRole("checkbox")) fireEvent.click(box);
    click(/Submit for Review/);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("We couldn't save your details"));
    expect(screen.getByRole("heading", { name: "Review your information" })).toBeInTheDocument();
  });
});
