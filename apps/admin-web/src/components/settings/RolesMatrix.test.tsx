import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { expectNoAxeViolations } from "@/test/axe";
import { staffMe } from "@/test/fixtures";
import { renderAs } from "@/test/render";

import { markFor, PERMISSIONS, RolesMatrix } from "./RolesMatrix";

const cells = (task: string) => within(screen.getByRole("rowheader", { name: new RegExp(task) }).closest("tr") as HTMLElement).getAllByRole("cell");

describe("RolesMatrix", () => {
  it("starts on the viewer's own role and marks it as theirs, axe clean", async () => {
    const { container } = renderAs(<RolesMatrix />, staffMe(["credit_manager"]));
    expect(screen.getByRole("button", { name: /Credit manager/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: "Credit manager" })).toBeInTheDocument();
    expect(within(screen.getByRole("button", { name: /Credit manager/ })).getByText("You")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("shows only Operations can release payouts", async () => {
    const user = userEvent.setup();
    renderAs(<RolesMatrix />, staffMe(["loan_officer"]));
    expect(cells("Release payouts")[1]).toHaveTextContent("Not allowed");
    await user.click(screen.getByRole("button", { name: /Operations/ }));
    expect(cells("Release payouts")[1]).toHaveTextContent("Allowed");
    expect(cells("Release payouts")[0]).toHaveTextContent("Does not apply");
  });

  it("keeps drafting and approving products with different roles", () => {
    const products = PERMISSIONS.find((p) => p.task === "Loan products")!;
    expect(markFor(products.work, "product_manager")).toBe("yes");
    expect(markFor(products.approve, "product_manager")).toBe("no");
    expect(markFor(products.approve, "product_approver")).toBe("yes");
  });
});
