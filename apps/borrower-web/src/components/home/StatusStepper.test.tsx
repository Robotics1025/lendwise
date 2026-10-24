import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ApplicationStatus } from "@/lib/api-types";
import { StatusStepper } from "./StatusStepper";

function current() {
  const items = screen.getAllByRole("listitem");
  const marked = items.filter((li) => li.getAttribute("aria-current") === "step");
  expect(marked).toHaveLength(1);
  return marked[0].textContent;
}

describe("StatusStepper", () => {
  it.each<[ApplicationStatus, RegExp]>([
    ["submitted", /^Submitted/],
    ["in_review", /^In review/],
    ["approved", /^Decision.*offer is ready/],
    ["rejected", /^Decision.*Not approved/],
    ["offer_expired", /^Decision.*expired/],
    ["offer_accepted", /^Offer accepted/],
  ])("%s marks exactly one current step", (status, expected) => {
    render(<StatusStepper status={status} />);
    expect(current()).toMatch(expected);
  });

  it("always shows 'Money sent' as coming soon", () => {
    render(<StatusStepper status="offer_accepted" />);
    const items = screen.getAllByRole("listitem");
    expect(items.map((li) => li.querySelector("p")?.firstChild?.textContent)).toEqual([
      "Submitted",
      "In review",
      "Decision",
      "Offer accepted",
      "Money sent",
    ]);
    expect(items[4]).toHaveTextContent("Coming soon");
    expect(items[4]).not.toHaveAttribute("aria-current");
  });
});
