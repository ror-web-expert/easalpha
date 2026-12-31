import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { LocalOrder } from "@/lib/db";
import { OrderDetail } from "./order-detail";
import type { OrderActions } from "./use-order-actions";
import { useLiveStore } from "./live";
import type { QrOrder } from "@/lib/types";

const answer = vi.hoisted(() => ({ accept: vi.fn(), reject: vi.fn() }));
vi.mock("@/lib/till-extras", async (orig) => ({ ...(await orig<typeof import("@/lib/till-extras")>()), acceptQrOrder: answer.accept, rejectQrOrder: answer.reject }));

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

// The approved compact look of the simple till (31 Dec 2026): the same actions and rules, in the order and colours of the upgrade spec, 1.10.
describe("the compact detail", () => {
  it("offers the prints, Add items, the types and Reopen, then Pay with the amount, Cancel and Complete", () => {
    const { onTakePayment, onAddItems, a } = draw(base, actions(), { dense: true });
    expect(names()).toEqual(["Print bill", "Print token", "Add items", "Takeaway", "Delivery", "Reopen", "Pay Rs 1,430 F10", "Cancel", "Complete"]);
    fireEvent.click(screen.getByTestId("btn-take-payment")); expect(onTakePayment).toHaveBeenCalledWith(base, false);
    fireEvent.click(screen.getByTestId("btn-add-items")); expect(onAddItems).toHaveBeenCalledWith(base);
    fireEvent.click(screen.getByTestId("btn-cancel")); expect(a.cancel).toHaveBeenCalledWith(base);
    fireEvent.click(screen.getByTestId("btn-delivery")); expect(a.switchType).toHaveBeenCalledWith(base, "delivery");
    expect(screen.getByTestId("btn-reopen")).toBeDisabled();
  });
  it("on a completed order leaves only the prints and Reopen", () => {
    const done = { ...base, status: "closed", payment_status: "paid", paid_minor: 143000 } as unknown as LocalOrder;
    draw(done, actions(), { dense: true });
    for (const id of ["btn-take-payment", "btn-add-items", "btn-cancel", "btn-complete"]) expect(screen.getByTestId(id)).toBeDisabled();
    expect(screen.getByTestId("btn-reopen")).toBeEnabled();
    expect(screen.getByRole("button", { name: "Print bill" })).toBeEnabled();
  });
  it("shows what is still to pay and each line's quantity, price and amount", () => {
    draw({ ...base, paid_minor: 43000 } as unknown as LocalOrder, actions(), { dense: true });
    expect(screen.getByRole("region", { name: "Payment summary" })).toHaveTextContent("Still to payRs 1,000");
    expect(screen.getByText("Chicken karahi").closest("tr")).toHaveTextContent("2 ×Chicken karahiRs 590Rs 1,180");
  });
  it("blocks every action on a cancelled order and says why", () => {
    draw({ ...base, status: "voided", void_reason: "Wrong order" } as unknown as LocalOrder, actions(), { dense: true });
    for (const id of ["btn-take-payment", "btn-add-items", "btn-cancel", "btn-complete", "btn-takeaway", "btn-delivery"]) expect(screen.getByTestId(id)).toBeDisabled();
    expect(screen.getByRole("button", { name: "Print bill" })).toBeDisabled();
    expect(screen.getByTestId("btn-delivery")).toHaveAttribute("title", "This order is cancelled");
  });
  it("prints an update once items were added after the first slip, and says Printing while it runs", () => {
    const more = { ...base, lines: [{ ...base.lines[0], sent_at: "2026-12-22T10:00:00Z" }, { ...base.lines[1], sent_at: "2026-12-22T10:20:00Z" }] } as unknown as LocalOrder;
    draw(more, { ...actions(), busy: "print" } as OrderActions, { dense: true });
    expect(names()).toEqual(expect.arrayContaining(["Printing...", "Print update"]));
  });
  it("lists what is inside a deal, and the history with who did it and the old and new total", () => {
    const o = { ...base, lines: [{ ...base.lines[0], deal_id: "d-1", name: "Pizza party", deal_contents: ["6 × Wings", "1 × Cola"] }],
      story: [{ id: "e1", type: "punched", user: "Haroon", role: "Cashier", at: "2026-12-22T10:00:00Z", diff: null, amount_before: null, amount_after: 143000, note: null },
        { id: "e2", type: "edited", user: "Bilal", role: "Manager", at: "2026-12-22T10:10:00Z", diff: { added: [{ name: "Naan", quantity: "1.0" }], removed: [], changed: [] }, amount_before: 143000, amount_after: 150000, note: null }] } as unknown as LocalOrder;
    draw(o, actions(), { dense: true });
    expect(screen.getByText("DEAL")).toBeInTheDocument(); expect(screen.getByText("6 × Wings")).toBeInTheDocument();
    const h = screen.getByRole("region", { name: "History and changes" });
    expect(h).toHaveTextContent("2 events"); expect(h).toHaveTextContent("Bilal"); expect(h).toHaveTextContent("+ Naan × 1"); expect(h).toHaveTextContent("Rs 1,430 → Rs 1,500");
    expect(h.textContent!.indexOf("Edited")).toBeLessThan(h.textContent!.indexOf("Punched"));
  });
});

// Owner, 1 Jan 2027: a website order that waits is approved or rejected on the order page itself.
describe("a web order", () => {
  const web = { ...base, id: "w-1", status: "draft", order_type: "delivery", source: "online" } as LocalOrder;
  const wait = (...ids: string[]) => useLiveStore.setState({ pending: ids.map((id) => ({ id, label: "#7", source: "online", order_type: "delivery" }) as unknown as QrOrder) });
  it("shows Approve and Reject in place of the other buttons while it waits, and approves", async () => {
    wait("w-1");
    answer.accept.mockResolvedValue({ ...web, items: [], status: "placed" });
    const onAnswered = vi.fn();
    draw(web, actions(), { dense: true, onAnswered });
    expect(screen.getByTestId("seven-buttons")).toHaveClass("hidden");
    expect(screen.getByText("Waiting for approval")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await vi.waitFor(() => expect(onAnswered).toHaveBeenCalled());
    expect(answer.accept).toHaveBeenCalledWith("w-1");
  });
  it("asks for a reason before it rejects", async () => {
    wait("w-1");
    answer.reject.mockResolvedValue({ ...web, items: [], status: "voided" });
    draw(web, actions(), { dense: true });
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    fireEvent.click(screen.getByRole("button", { name: "Outside delivery area" }));
    fireEvent.click(screen.getByRole("button", { name: "Reject order" }));
    await vi.waitFor(() => expect(answer.reject).toHaveBeenCalledWith("w-1", "Outside delivery area"));
  });
  it("once answered is marked as a web order and has its usual buttons; a till's own delivery has neither", () => {
    wait();
    draw({ ...web, status: "ready" } as LocalOrder, actions(), { dense: true });
    expect(screen.getByText("Web order")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.getByTestId("seven-buttons")).not.toHaveClass("hidden");
  });
});
