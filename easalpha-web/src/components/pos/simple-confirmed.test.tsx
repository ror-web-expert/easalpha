import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ print: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/print", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/print")>()), printJob: (...a: unknown[]) => h.print(...a), toastPrintFailed: vi.fn() }));

import { SimpleConfirmed, type ConfirmedInfo } from "./simple-confirmed";

const info = (extra: Partial<ConfirmedInfo> = {}): ConfirmedInfo => ({
  orderId: "o-1", label: "#12", totalMinor: 49900, orderType: "dine_in", payment: { label: "Unpaid, pay later", className: "" }, offline: false,
  slip: { o: { label: "#12", order_type: "dine_in" } as ConfirmedInfo["slip"]["o"], items: [{ quantity: 1, name: "Chai", notes: null, modifiers: [] }] as ConfirmedInfo["slip"]["items"] },
  slipPrinted: true, ...extra,
});

// Owner's report, 22 Dec 2026: the page said "Order slip sent to the printer" while the error said nothing printed.
describe("SimpleConfirmed and the order slip", () => {
  it("says the slip is on its way when it was sent", () => {
    render(<SimpleConfirmed info={info()} onNew={vi.fn()} />);
    expect(screen.getByText("Order slip sent to the printer")).toBeInTheDocument();
    expect(screen.getByText("The order is placed and the slip is printing.")).toBeInTheDocument();
  });
  it("says it did not print, and what to do, when the printer failed", () => {
    render(<SimpleConfirmed info={info({ slipFailed: true })} onNew={vi.fn()} />);
    expect(screen.getByText("Order slip not printed")).toBeInTheDocument();
    expect(screen.queryByText("Order slip sent to the printer")).toBeNull();
    expect(screen.getByText("The order is placed, but its slip did not print. Fix the printer, then press Print slip again.")).toBeInTheDocument();
  });
  it("shows it sent once Print slip again works", async () => {
    h.print.mockResolvedValue({ ok: true, via: "desktop" });
    render(<SimpleConfirmed info={info({ slipFailed: true })} onNew={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Print slip again" }));
    await waitFor(() => expect(screen.getByText("Order slip sent to the printer")).toBeInTheDocument());
  });
  // Review 3.1: after a failed add-on slip, Print slip again printed the whole order and the kitchen made it all again.
  it("prints an add-on slip again as the add-on, with the order's item count", async () => {
    h.print.mockClear();
    h.print.mockResolvedValue({ ok: true, via: "desktop" });
    render(<SimpleConfirmed info={info({ slipFailed: true, slip: { ...info().slip, items: [{ quantity: 2, name: "Naan", notes: null, modifiers: [] }], addon: true, totalItems: 3 } })} onNew={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Print slip again" }));
    await waitFor(() => expect(h.print).toHaveBeenCalledTimes(1));
    const text = (h.print.mock.calls[0][0] as { lines: { text?: string }[] }).lines.map((l) => l.text ?? "").join("\n");
    expect(text).toContain("ADD-ON SLIP");
    expect(text).toContain("Naan");
    expect(text).not.toContain("Chai");
    expect(text).toContain("Added: 2. Order now has 3 items.");
  });
});

// Review of 22 Dec 2026: after Pay the focus went back to the menu search under this page, and a scan typed there
// added items to the next order unseen.
describe("SimpleConfirmed and the keyboard", () => {
  it("takes the focus on New order, is named as a dialog, and gives the focus back to the menu when it closes", () => {
    const onNew = vi.fn();
    const Host = ({ shown }: { shown: boolean }) => <><input aria-label="Menu search" />{shown ? <SimpleConfirmed info={info()} onNew={onNew} /> : null}</>;
    const view = render(<Host shown={false} />);
    const search = screen.getByLabelText("Menu search");
    search.focus();
    view.rerender(<Host shown />);
    expect(screen.getByRole("dialog", { name: "Order confirmed" })).toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "New order" }));
    fireEvent.click(document.activeElement as HTMLElement);
    expect(onNew).toHaveBeenCalledTimes(1);
    view.rerender(<Host shown={false} />);
    expect(document.activeElement).toBe(search);
  });

  it("clears the order's note of items saves sent with no slip once Print slip again prints, and keeps it when it fails", async () => {
    const KEY = "easalpha.till.unprinted";
    const note = JSON.stringify({ "o-1": { at: new Date().toISOString(), kinds: { k: { paper: 0, sent: 1 } } } });
    localStorage.setItem(KEY, note);
    h.print.mockReset().mockResolvedValue({ ok: false, via: "desktop", error: "Paper out" });
    const view = render(<SimpleConfirmed info={info({ slipFailed: true })} onNew={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Print slip again" }));
    await waitFor(() => expect(h.print).toHaveBeenCalledTimes(1));
    expect(localStorage.getItem(KEY)).toBe(note);
    h.print.mockResolvedValue({ ok: true, via: "desktop" });
    fireEvent.click(screen.getByRole("button", { name: "Print slip again" }));
    await waitFor(() => expect(localStorage.getItem(KEY)).toBeNull());
    view.unmount();
  });
});
