import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { IdentityBanner } from "./IdentityBanner";

describe("IdentityBanner", () => {
  it.each([
    ["not_started", "Verify your identity to apply", "Verify now"],
    ["in_progress", "Finish verifying your identity", "Continue"],
    ["rejected", "We couldn't verify your ID", "Fix and resubmit"],
  ] as const)("asks to act while %s", (status, title, cta) => {
    render(<IdentityBanner status={status} />);
    expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: cta })).toHaveAttribute("href", "/verify-identity");
  });

  it("is calm while pending: no call to action", () => {
    render(<IdentityBanner status="pending" />);
    expect(screen.getByRole("heading", { name: "We're checking your ID" })).toBeInTheDocument();
    expect(screen.getByText(/up to 1 working day/)).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("disappears once verified", () => {
    const { container } = render(<IdentityBanner status="verified" />);
    expect(container).toBeEmptyDOMElement();
  });
});
