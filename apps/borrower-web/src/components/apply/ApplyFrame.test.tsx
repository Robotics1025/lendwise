import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useContext, useEffect } from "react";
import { describe, expect, it, vi } from "vitest";

import { ApplyFrameContext, ApplyOverlay } from "./ApplyFrame";

const back = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ back, push: vi.fn() }) }));

function Child({ dirty, step = 1 }: { dirty: boolean; step?: 1 | 2 | 3 }) {
  const frame = useContext(ApplyFrameContext)!;
  useEffect(() => {
    frame.setDirty(dirty);
    frame.setStep(step);
  }, [frame, dirty, step]);
  return <input aria-label="Field" />;
}

describe("ApplyOverlay", () => {
  it("is a labelled modal dialog that locks page scroll and shows the step", () => {
    const { unmount } = render(
      <ApplyOverlay>
        <Child dirty={false} step={2} />
      </ApplyOverlay>,
    );
    const dialog = screen.getByRole("dialog", { name: "Apply for a loan" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByText("Step 2 of 3 · About you")).toBeInTheDocument();
    expect(document.body.style.overflow).toBe("hidden");
    unmount();
    expect(document.body.style.overflow).toBe("");
  });

  it("closes straight away on Esc when nothing was entered", () => {
    back.mockReset();
    render(
      <ApplyOverlay>
        <Child dirty={false} />
      </ApplyOverlay>,
    );
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("asks before discarding answers; Keep editing stays, Discard closes", () => {
    back.mockReset();
    render(
      <ApplyOverlay>
        <Child dirty />
      </ApplyOverlay>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    const ask = screen.getByRole("alertdialog", { name: "Discard your application?" });
    expect(screen.getByRole("button", { name: "Keep editing" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(ask).not.toBeInTheDocument();
    expect(back).not.toHaveBeenCalled();

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("returns focus to the opener when it closes", async () => {
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    opener.focus();
    const { unmount } = render(
      <ApplyOverlay>
        <Child dirty={false} />
      </ApplyOverlay>,
    );
    expect(screen.getByRole("dialog")).toHaveFocus();
    unmount();
    await waitFor(() => expect(opener).toHaveFocus());
    opener.remove();
  });
});
