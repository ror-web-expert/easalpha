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
});
