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
    const { container } = renderAs(<RolesMatrix />, staffMe(["auditor"]));
    expect(screen.getByRole("button", { name: /Auditor/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: "Auditor" })).toBeInTheDocument();
    expect(within(screen.getByRole("button", { name: /Auditor/ })).getByText("You")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it("lists only Admin and Auditor; only admins release payouts", async () => {
    const user = userEvent.setup();
    renderAs(<RolesMatrix />, staffMe(["auditor"]));
    expect(
      screen
        .getAllByRole("button", { pressed: false })
        .concat(screen.getAllByRole("button", { pressed: true }))
        .map((b) => b.textContent),
    ).toHaveLength(2);
    expect(cells("Release payouts")[1]).toHaveTextContent("Not allowed");
    await user.click(screen.getByRole("button", { name: /Admin/ }));
    expect(cells("Release payouts")[1]).toHaveTextContent("Allowed");
    expect(cells("Release payouts")[0]).toHaveTextContent("Does not apply");
  });

  it("admins draft and approve levels; auditors only view", () => {
    const levels = PERMISSIONS.find((p) => p.task === "Levels")!;
    expect(markFor(levels.work, "admin")).toBe("yes");
    expect(markFor(levels.approve, "admin")).toBe("yes");
    expect(markFor(levels.view, "auditor")).toBe("yes");
    expect(markFor(levels.work, "auditor")).toBe("no");
  });
});
