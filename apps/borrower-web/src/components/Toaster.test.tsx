import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { dismissToast, getToasts, toast } from "@/lib/toast";

import { Toaster } from "./Toaster";

afterEach(() => {
  act(() => getToasts().forEach((t) => dismissToast(t.id)));
  vi.useRealTimers();
});

describe("Toaster", () => {
  it("announces a toast politely and lets the borrower dismiss it", () => {
    render(<Toaster />);
    act(() => void toast.success("Login successful", "Welcome back."));
    const region = screen.getByRole("region", { name: "Notifications" });
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveTextContent("Login successful");
    expect(region).toHaveTextContent("Welcome back.");
    fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));
    expect(screen.queryByTestId("toast")).not.toBeInTheDocument();
  });

  it("goes on its own, and keeps errors on screen longer", () => {
    vi.useFakeTimers();
    render(<Toaster />);
    act(() => {
      toast.success("Code sent");
      toast.error("Login failed");
    });
    act(() => void vi.advanceTimersByTime(4100));
    expect(screen.queryByText("Code sent")).not.toBeInTheDocument();
    expect(screen.getByText("Login failed")).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(2500));
    expect(screen.queryByText("Login failed")).not.toBeInTheDocument();
  });

  it("shows at most three at once, newest kept", () => {
    render(<Toaster />);
    act(() => ["one", "two", "three", "four"].forEach((t) => toast.info(t)));
    expect(screen.getAllByTestId("toast")).toHaveLength(3);
    expect(screen.queryByText("one")).not.toBeInTheDocument();
  });
});
