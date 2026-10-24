import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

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

  it("requires the privacy notice and credit check; marketing is optional and unticked", () => {
    render(<OnboardingFlow initialName="" email={null} />);
    completeStepOne();
    expect(screen.getByText("Step 2 of 3")).toBeInTheDocument();
    const marketing = screen.getByRole("checkbox", { name: /news and offers/i });
    expect(marketing).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Agree and continue" }));
    expect(screen.getAllByText("You need to agree to this to use LendWise.")).toHaveLength(2);
  });

  it("saves the profile and consents, then shows the finish screen", async () => {
    const fetchMock = routeFetch({
      "/api/onboarding": () => jsonResponse(200, { id: "a", onboarding_completed: true }),
    });
    render(<OnboardingFlow initialName="" email={null} />);
    completeStepOne(" Sarah Namutebi ", "+256 772 123456");
    fireEvent.click(screen.getByRole("checkbox", { name: /privacy notice/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /credit reference/i }));
    fireEvent.click(screen.getByRole("button", { name: "Agree and continue" }));
    expect(await screen.findByRole("heading", { name: "You're all set, Sarah" })).toBeInTheDocument();
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      full_name: "Sarah Namutebi",
      mobile_money_number: "256772123456",
      consents: { privacy_notice: true, credit_reference_check: true, marketing: false },
    });
    expect(screen.getByRole("link", { name: "Apply for a loan" })).toHaveAttribute("href", "/apply");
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
