import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Button, Card, MoneyText, StatusChip } from "../index";

describe("Button", () => {
  it("renders a type=button with the variant's token classes", () => {
    render(<Button variant="primary">Apply</Button>);
    const button = screen.getByRole("button", { name: "Apply" });
    expect(button).toHaveAttribute("type", "button");
    expect(button.className).toContain("bg-brand-mint");
    expect(button.className).toContain("text-brand-navy");
    expect(button.className).toContain("min-h-11"); // 44 px touch target
  });

  it("defaults to primary and lets callers override type and add classes", () => {
    render(
      <Button type="submit" className="w-full">
        Send
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Send" });
    expect(button).toHaveAttribute("type", "submit");
    expect(button.className).toContain("bg-brand-mint");
    expect(button.className).toContain("w-full");
  });

  it("styles secondary and ghost differently", () => {
    render(
      <>
        <Button variant="secondary">Back</Button>
        <Button variant="ghost">Skip</Button>
      </>,
    );
    expect(screen.getByRole("button", { name: "Back" }).className).toContain("border");
    expect(screen.getByRole("button", { name: "Skip" }).className).toContain("text-brand-green-text");
  });
});

describe("Card", () => {
  it("renders children on a raised token surface", () => {
    render(<Card data-testid="card">Body</Card>);
    const card = screen.getByTestId("card");
    expect(card).toHaveTextContent("Body");
    expect(card.className).toContain("rounded-card");
    expect(card.className).toContain("bg-surface");
  });
});

describe("StatusChip", () => {
  it("shows the label as text (colour is never the only signal)", () => {
    render(<StatusChip tone="danger" icon={<svg data-testid="icon" />} label="Overdue" />);
    const chip = screen.getByText("Overdue").closest("span[data-tone]");
    expect(chip).toHaveAttribute("data-tone", "danger");
    expect(chip?.className).toContain("text-danger");
    expect(screen.getByTestId("icon").parentElement).toHaveAttribute("aria-hidden", "true");
  });

  it("renders without an icon", () => {
    render(<StatusChip tone="neutral" label="Draft" />);
    expect(screen.getByText("Draft")).toBeInTheDocument();
  });
});

describe("MoneyText", () => {
  it("formats UGX with tabular numerals", () => {
    render(<MoneyText amount="1089300" />);
    const money = screen.getByText("UGX 1,089,300");
    expect(money.className).toContain("tabular-nums");
  });
});
