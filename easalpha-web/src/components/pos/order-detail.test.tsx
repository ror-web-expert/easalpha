import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { LocalOrder } from "@/lib/db";
import { OrderDetail } from "./order-detail";
import type { OrderActions } from "./use-order-actions";

// The order detail's row of seven buttons (D2, D6 of the canteen speed work, 22 Dec 2026): always the same seven, in
// order, the ones that do not apply disabled with a reason rather than hidden.
vi.mock("@/store/catalog", () => {
  const state = { paymentMethods: [], catalog: { business: { currency: "PKR", settings: {} } } };
  return { useCatalogStore: Object.assign((sel: (s: typeof state) => unknown) => sel(state), { getState: () => state }) };
});
const actions = (): OrderActions => ({
  busy: null, printBill: vi.fn(), printToken: vi.fn(), switchType: vi.fn(), reopen: vi.fn(), cancel: vi.fn(), complete: vi.fn(), refund: vi.fn(), refundFor: () => null, dialogs: null,
}) as unknown as OrderActions;
const base = {
  id: "o-1", label: "#42", status: "preparing", order_type: "dine_in", payment_status: "unpaid", total_minor: 143000, paid_minor: 0, created_at: "2026-12-22T10:00:00Z", business_day: "2026-12-22", payments: [], table_code: "5", cashier_name: "Ali",
  lines: [{ key: "a", id: "i-a", name: "Chicken karahi", quantity: 2, unit_price_minor: 59000, modifiers: [], tax_rate: 0, tax_inclusive: false, status: "sent", sent: true, station_id: "st-1" }, { key: "b", id: "i-b", name: "Naan", quantity: 1, unit_price_minor: 25000, modifiers: [], tax_rate: 0, tax_inclusive: false, status: "sent", sent: true }],
} as unknown as LocalOrder;
const can = () => true;
const draw = (o: LocalOrder, a = actions(), extra: Partial<Parameters<typeof OrderDetail>[0]> = {}) => {
  const onTakePayment = vi.fn(); const onAddItems = vi.fn();
  render(<OrderDetail order={o} actions={a} onTakePayment={onTakePayment} onAddItems={onAddItems} can={can} currency="PKR" day="2026-12-22" {...extra} />);
  return { onTakePayment, onAddItems, a };
};
const names = () => within(screen.getByTestId("seven-buttons")).getAllByRole("button").filter((b) => !/options$/.test(b.getAttribute("aria-label") ?? "")).map((b) => b.textContent?.trim());

describe("the seven buttons", () => {
  it("are always Print, Token, Takeaway, Delivery, Reopen, Cancel, Complete in that order, each at least 44px high", () => {
    draw(base);
    expect(names()).toEqual(["Print", "Token", "Takeaway", "Delivery", "Reopen", "Cancel", "Complete"]);
    for (const b of within(screen.getByTestId("seven-buttons")).getAllByRole("button")) if (b.textContent?.trim()) expect(b.className).toMatch(/min-h-12/);
  });

  it("on an open unpaid order: Reopen disabled with its reason, Cancel and Complete live, Complete takes the payment", () => {
    const { onTakePayment } = draw(base);
    const reopen = screen.getByTestId("btn-reopen");
    expect(reopen).toBeDisabled();
    expect(reopen).toHaveAttribute("title", expect.stringMatching(/open/i));
    expect(screen.getByTestId("btn-cancel")).toBeEnabled();
    fireEvent.click(screen.getByTestId("btn-complete"));
    expect(onTakePayment).toHaveBeenCalledWith(expect.objectContaining({ id: "o-1" }), true);
  });

  it("on a paid open order Complete completes it without asking for money", () => {
    const { a, onTakePayment } = draw({ ...base, paid_minor: 143000, payment_status: "paid" } as LocalOrder);
    fireEvent.click(screen.getByTestId("btn-complete"));
    expect(a.complete).toHaveBeenCalled();
    expect(onTakePayment).not.toHaveBeenCalled();
  });

  it("on a completed order: Reopen live, Cancel and Complete disabled, both still in the row", () => {
    draw({ ...base, status: "closed", paid_minor: 143000, payment_status: "paid" } as LocalOrder);
    expect(screen.getByTestId("btn-reopen")).toBeEnabled();
    expect(screen.getByTestId("btn-cancel")).toBeDisabled();
    expect(screen.getByTestId("btn-complete")).toBeDisabled();
    expect(names()).toHaveLength(7);
  });

  it("disables the type switch the order already has, and offers the other", () => {
    const { a } = draw({ ...base, order_type: "takeaway" } as LocalOrder);
    expect(screen.getByTestId("btn-takeaway")).toBeDisabled();
    fireEvent.click(screen.getByTestId("btn-delivery"));
    expect(a.switchType).toHaveBeenCalledWith(expect.objectContaining({ id: "o-1" }), "delivery");
  });

  it("Print prints the bill; its menu offers Reprint (only once settled) and Print without prices", () => {
    const { a } = draw(base);
    fireEvent.click(within(screen.getByTestId("btn-print")).getByRole("button", { name: "Print" }));
    expect(a.printBill).toHaveBeenCalledWith(expect.objectContaining({ id: "o-1" }));
    fireEvent.click(screen.getByRole("button", { name: "Print options" }));
    expect(screen.getByRole("menuitem", { name: /Reprint/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("menuitem", { name: /without prices/ }));
    expect(a.printBill).toHaveBeenLastCalledWith(expect.objectContaining({ id: "o-1" }), expect.objectContaining({ prices: false }));
  });

  it("Token prints the token slip; Print per station is offered when the lines name stations", () => {
    const { a } = draw(base);
    fireEvent.click(within(screen.getByTestId("btn-token")).getByRole("button", { name: "Token" }));
    expect(a.printToken).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Token options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /per station/ }));
    expect(a.printToken).toHaveBeenLastCalledWith(expect.objectContaining({ id: "o-1" }), expect.objectContaining({ perStation: true }));
  });

  it("shows the four tiles and the lines with quantity × unit price", () => {
    draw(base);
    expect(screen.getByTestId("tile-cashier")).toHaveTextContent("Ali");
    expect(screen.getByTestId("tile-total")).toHaveTextContent("Rs 1,430");
    expect(screen.getByTestId("tile-payment")).toHaveTextContent("Unpaid");
    expect(screen.getByTestId("tile-items")).toHaveTextContent("3");
    expect(screen.getByText(/2 × Rs 590/)).toBeInTheDocument();
  });

  it("shows the lines are loading, and says they are not cached only when there truly are none", () => {
    draw({ ...base, lines: [], item_count: 3 } as LocalOrder, actions(), { loadingLines: true });
    expect(screen.getByText("Loading items…")).toBeInTheDocument();
    expect(screen.queryByText(/not cached/)).toBeNull();
  });
});
