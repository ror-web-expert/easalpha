import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { toast, toastDuration, useToastStore } from "./toast";
import { Toaster } from "@/components/ui/toast";

const titles = () => useToastStore.getState().toasts.map((t) => t.title);

describe("toast timing (owner's request, 22 Dec 2026: an error stays 10 seconds, with a close button)", () => {
  beforeEach(() => { vi.useFakeTimers(); useToastStore.setState({ toasts: [] }); });
  afterEach(() => { vi.useRealTimers(); useToastStore.setState({ toasts: [] }); });

  it("keeps an error 10 seconds, a success 4 and an info 6", () => {
    expect(toastDuration({ variant: "error" })).toBe(10_000);
    expect(toastDuration({ variant: "success" })).toBe(4000);
    expect(toastDuration({ variant: "info" })).toBe(6000);
    toast.error("Could not print the slip", "No printer has been added on this computer yet.");
    toast.success("Order voided");
    vi.advanceTimersByTime(4000);
    expect(titles()).toEqual(["Could not print the slip"]);
    vi.advanceTimersByTime(5999);
    expect(titles()).toEqual(["Could not print the slip"]);
    vi.advanceTimersByTime(1);
    expect(titles()).toEqual([]);
  });
  it("holds a message while the pointer is over it, then gives it the rest of its time", () => {
    toast.error("Could not print");
    const id = useToastStore.getState().toasts[0].id;
    vi.advanceTimersByTime(7000);
    useToastStore.getState().pause(id);
    vi.advanceTimersByTime(60_000);
    expect(titles()).toEqual(["Could not print"]);
    useToastStore.getState().resume(id);
    vi.advanceTimersByTime(2999);
    expect(titles()).toEqual(["Could not print"]);
    vi.advanceTimersByTime(1);
    expect(titles()).toEqual([]);
  });
  it("an Undo toast keeps its own five seconds", () => {
    toast.undo("Removed", () => {});
    vi.advanceTimersByTime(5000);
    expect(titles()).toEqual([]);
  });
});

describe("Toaster", () => {
  afterEach(() => useToastStore.setState({ toasts: [] }));

  it("shows an error as an alert in the top right, with its fix as a button and a close button", () => {
    const fix = vi.fn();
    toast.error("Could not print the slip", "Press Open Printers, add the receipt printer, then print again.", { label: "Open Printers", onClick: fix });
    render(<Toaster />);
    const alert = screen.getByRole("alert");
    expect(alert.parentElement!.className).toContain("top-20");
    expect(alert.parentElement!.className).toContain("right-4");
    expect(alert).toHaveTextContent("Could not print the slip");
    expect(alert).toHaveTextContent("Press Open Printers, add the receipt printer, then print again.");
    expect(screen.getByTestId("toast-countdown").style.animationDuration).toBe("10000ms");
    fireEvent.click(screen.getByRole("button", { name: "Open Printers" }));
    expect(fix).toHaveBeenCalledTimes(1);
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });
  it("closes a message with its close button", () => {
    toast.success("Order voided");
    render(<Toaster />);
    expect(screen.getByRole("status")).toHaveTextContent("Order voided");
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });
  // Review of 22 Dec 2026: a held card pushed below the newest four never got its time back, and a card shown again
  // restarted its bar at full while its timer had less left.
  it("gives a held card its time back when newer messages push it off the screen, and carries its bar on", () => {
    vi.useFakeTimers();
    try {
      toast.error("First error");
      const first = useToastStore.getState().toasts[0].id;
      render(<Toaster />);
      fireEvent.mouseEnter(screen.getByRole("alert"));
      act(() => { vi.advanceTimersByTime(60_000); });
      expect(titles()).toEqual(["First error"]);
      act(() => { for (const n of [1, 2, 3, 4]) toast.info(`Info ${n}`); });
      expect(screen.queryByText("First error")).toBeNull();
      // Held with all 10 seconds left, it runs again once pushed off: when the four infos go after 6 seconds it is back,
      // its bar 6 seconds in, and it goes 4 seconds later.
      act(() => { vi.advanceTimersByTime(6000); });
      expect(screen.getByRole("alert")).toHaveTextContent("First error");
      expect(screen.getByTestId("toast-countdown").style.animationDelay).toBe("-6000ms");
      act(() => { vi.advanceTimersByTime(4000); });
      expect(useToastStore.getState().toasts.map((t) => t.id)).not.toContain(first);
    } finally { vi.useRealTimers(); }
  });
  it("starts a card that is drawn again from the time it has left", () => {
    vi.useFakeTimers();
    try {
      toast.error("Slip failed");
      act(() => { vi.advanceTimersByTime(4000); });
      render(<Toaster />);
      expect(screen.getByTestId("toast-countdown").style.animationDelay).toBe("-4000ms");
    } finally { vi.useRealTimers(); }
  });
});
