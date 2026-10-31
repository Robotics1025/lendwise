import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { identityView } from "@/test/fixtures";
import { jsonResponse, routeFetch } from "@/test/http";

const { OnboardingFlow } = await import("./OnboardingFlow");

afterEach(() => vi.unstubAllGlobals());

function completeStepOne(name = "Sarah Namutebi", phone = "0772 123 456") {
  fireEvent.change(screen.getByLabelText("Full name"), { target: { value: name } });
  fireEvent.change(screen.getByLabelText("Mobile money number"), { target: { value: phone } });
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
}

describe("OnboardingFlow", () => {
  it("shows progress and validates name and number", () => {
    render(<OnboardingFlow initialName="" email="jane@example.com" />);
    expect(screen.getByText("Step 1 of 3")).toBeInTheDocument();
    completeStepOne("", "0412123456");
    expect(screen.getByText("Enter your full name.")).toBeInTheDocument();
    expect(screen.getByText(/Enter an MTN or Airtel number/)).toBeInTheDocument();
    expect(screen.getByText("Step 1 of 3")).toBeInTheDocument();
  });

  it("pre-fills the name typed at sign-up, once, unless the account already has one", () => {
    localStorage.setItem("lw-signup-name", "Jane Achieng");
    const { unmount } = render(<OnboardingFlow initialName="" email={null} />);
    expect(screen.getByLabelText("Full name")).toHaveValue("Jane Achieng");
    expect(localStorage.getItem("lw-signup-name")).toBeNull();
    unmount();

    localStorage.setItem("lw-signup-name", "Jane Achieng");
    render(<OnboardingFlow initialName="Sarah Namutebi" email={null} />);
    expect(screen.getByLabelText("Full name")).toHaveValue("Sarah Namutebi");
  });

  it("requires the privacy notice and credit check; marketing is optional and unticked", () => {
    render(<OnboardingFlow initialName="" email={null} />);
    completeStepOne();
    expect(screen.getByText("Step 2 of 3")).toBeInTheDocument();
    const marketing = screen.getByRole("checkbox", { name: /news and offers/i });
    expect(marketing).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Agree and continue" }));
    expect(screen.getAllByText("You need to agree to this to use LendWise.")).toHaveLength(2);
  });

  it("saves the profile and consents, then asks for identity as step 3", async () => {
    const fetchMock = routeFetch({
      "/api/onboarding": () => jsonResponse(200, { id: "a", onboarding_completed: true }),
      "/api/me/identity": () => jsonResponse(200, identityView()),
    });
    render(<OnboardingFlow initialName="" email={null} />);
    completeStepOne(" Sarah Namutebi ", "+256 772 123456");
    fireEvent.click(screen.getByRole("checkbox", { name: /privacy notice/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /credit reference/i }));
    fireEvent.click(screen.getByRole("button", { name: "Agree and continue" }));
    expect(await screen.findByRole("heading", { name: "Verify your identity" })).toBeInTheDocument();
    expect(screen.getByText("Step 3 of 3")).toBeInTheDocument();
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      full_name: "Sarah Namutebi",
      mobile_money_number: "256772123456",
      consents: { privacy_notice: true, credit_reference_check: true, marketing: false },
    });
  });

  it("finishes with 'You're all set' once identity is sent for checking", async () => {
    routeFetch({
      "/api/onboarding": () => jsonResponse(200, { id: "a", onboarding_completed: true }),
      "/api/me/identity": () => jsonResponse(200, identityView({ status: "pending" })),
    });
    render(<OnboardingFlow initialName="" email={null} />);
    completeStepOne();
    fireEvent.click(screen.getByRole("checkbox", { name: /privacy notice/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /credit reference/i }));
    fireEvent.click(screen.getByRole("button", { name: "Agree and continue" }));
    fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("heading", { name: "You're all set, Sarah" })).toBeInTheDocument();
    expect(screen.getByText(/checking your ID, usually within 1 working day/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Apply for a loan" })).toHaveAttribute("href", "/apply");
  });

  it("skipping identity ends honestly: the account is ready but applying needs ID", async () => {
    routeFetch({
      "/api/onboarding": () => jsonResponse(200, { id: "a", onboarding_completed: true }),
      "/api/me/identity": () => jsonResponse(200, identityView()),
    });
    render(<OnboardingFlow initialName="" email={null} />);
    completeStepOne();
    fireEvent.click(screen.getByRole("checkbox", { name: /privacy notice/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /credit reference/i }));
    fireEvent.click(screen.getByRole("button", { name: "Agree and continue" }));
    fireEvent.click(await screen.findByRole("button", { name: "I'll do this later" }));
    expect(await screen.findByRole("heading", { name: "Your account is ready, Sarah" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /all set/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Verify your identity" })).toHaveAttribute("href", "/verify-identity");
  });

  it("keeps the borrower on step 2 with a clear message if saving fails", async () => {
    routeFetch({ "/api/onboarding": () => jsonResponse(502, { error: "backend_unavailable", detail: "x" }) });
    render(<OnboardingFlow initialName="Sarah" email={null} />);
    completeStepOne("Sarah Namutebi");
    fireEvent.click(screen.getByRole("checkbox", { name: /privacy notice/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /credit reference/i }));
    fireEvent.click(screen.getByRole("button", { name: "Agree and continue" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("We couldn't save your details"));
    expect(screen.getByText("Step 2 of 3")).toBeInTheDocument();
  });
});
