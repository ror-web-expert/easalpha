import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ActionButton } from "./action-button";

// A4 (22 Dec 2026): one tap, one action. While the handler's promise runs the button is busy and ignores taps.
describe("ActionButton", () => {
  it("runs the handler once however many times it is tapped while the first run is still going", async () => {
    let finish!: () => void;
    const onClick = vi.fn(() => new Promise<void>((r) => { finish = r; }));
    render(<ActionButton onClick={onClick}>Take payment</ActionButton>);
    const b = screen.getByRole("button", { name: "Take payment" });
    fireEvent.click(b);
    fireEvent.click(b);
    fireEvent.click(b);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(b).toBeDisabled();
    expect(b).toHaveAttribute("aria-busy", "true");
    await act(async () => { finish(); });
    expect(b).not.toBeDisabled();
    fireEvent.click(b);
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it("is a plain button for a handler that returns nothing", () => {
    const onClick = vi.fn();
    render(<ActionButton onClick={onClick}>Void</ActionButton>);
    fireEvent.click(screen.getByRole("button", { name: "Void" }));
    fireEvent.click(screen.getByRole("button", { name: "Void" }));
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it("stays in place when disabled and explains itself through the tooltip", () => {
    render(<ActionButton disabled hint="Paid orders only">Reopen</ActionButton>);
    const b = screen.getByRole("button", { name: "Reopen" });
    expect(b).toBeDisabled();
    expect(b).toHaveAttribute("title", "Paid orders only");
    expect(b.className).toContain("min-h-12");
  });
});
