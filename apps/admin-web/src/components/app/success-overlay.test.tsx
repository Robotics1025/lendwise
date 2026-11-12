import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { celebrate, resetCelebrations, SuccessOverlayHost } from "./SuccessOverlay";

afterEach(() => resetCelebrations());

describe("SuccessOverlay", () => {
  it("shows nothing until an action celebrates", () => {
    render(<SuccessOverlayHost />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows the title, the description and a Done button that closes it", async () => {
    const user = userEvent.setup();
    render(<SuccessOverlayHost />);
    act(() => celebrate({ title: "Loan approved", description: "Joel's offer is ready to accept." }));
    const dialog = await screen.findByRole("dialog", { name: "Loan approved" });
    expect(dialog).toHaveTextContent("Joel's offer is ready to accept.");
    expect(screen.getByTestId("success-check")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("offers the next step as a link", async () => {
    render(<SuccessOverlayHost />);
    act(() => celebrate({ title: "Product published", action: { label: "View product", href: "/settings/products/quick-loan" } }));
    const link = await screen.findByRole("link", { name: "View product" });
    expect(link).toHaveAttribute("href", "/settings/products/quick-loan");
  });

  it("shows the newest celebration when two arrive", async () => {
    render(<SuccessOverlayHost />);
    act(() => {
      celebrate({ title: "First" });
      celebrate({ title: "Second" });
    });
    expect(await screen.findByRole("dialog", { name: "Second" })).toBeInTheDocument();
  });
});
