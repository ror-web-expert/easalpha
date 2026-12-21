import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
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
});
