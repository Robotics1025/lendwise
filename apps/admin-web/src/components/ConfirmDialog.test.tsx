import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "./ConfirmDialog";

describe("ConfirmDialog", () => {
  it("traps focus with Tab / Shift+Tab", async () => {
    const user = userEvent.setup();
    render(
      <ConfirmDialog open title="Confirm" confirmLabel="Record" onConfirm={vi.fn()} onCancel={vi.fn()}>
        body
      </ConfirmDialog>,
    );
    const back = screen.getByRole("button", { name: /go back/i });
    const record = screen.getByRole("button", { name: /record/i });
    expect(back).toHaveFocus();
    await user.tab();
    expect(record).toHaveFocus();
    await user.tab();
    expect(back).toHaveFocus();
    await user.tab({ shift: true });
    expect(record).toHaveFocus();
  });
});
