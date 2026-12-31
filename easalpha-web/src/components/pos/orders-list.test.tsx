import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { LocalOrder } from "@/lib/db";
import { waiterCounts } from "@/lib/order-views";
import { filterOrders, OrdersList, PanelFilters } from "./orders-list";

// The running orders list the Orders page and the New order screen's Orders panel share (B2 to B4 of the canteen
// speed work, 22 Dec 2026).
const row = (p: Partial<LocalOrder> & { id: string }): LocalOrder => ({
  label: `#${p.id}`, status: "preparing", order_type: "dine_in", payment_status: "unpaid", total_minor: 100000, paid_minor: 0,
  created_at: new Date().toISOString(), business_day: "2026-12-22", payments: [], lines: [], ...p,
} as unknown as LocalOrder);
const rows = [
  row({ id: "12", table_code: "5", waiter_name: "Bilal", lines: [{ key: "a", name: "Chicken karahi", quantity: 1, unit_price_minor: 100000, modifiers: [], status: "sent" }] as never }),
  row({ id: "13", order_type: "takeaway", customer_name: "Hamza", total_minor: 50000 }),
  row({ id: "14", order_type: "walk_in", status: "paid", payment_status: "paid", paid_minor: 30000, total_minor: 30000 }),
  row({ id: "15", order_type: "delivery", guest_name: "Usman", paid_minor: 20000 }),
];

describe("filterOrders", () => {
  it("finds an order by token, with or without the hash, by table, by a name and by an item", () => {
    expect(filterOrders(rows, { q: "#12" }).map((o) => o.id)).toEqual(["12"]);
    expect(filterOrders(rows, { q: "12" }).map((o) => o.id)).toEqual(["12"]);
    expect(filterOrders(rows, { q: "t5" }).map((o) => o.id)).toEqual(["12"]);
    expect(filterOrders(rows, { q: "table 5" }).map((o) => o.id)).toEqual(["12"]);
    expect(filterOrders(rows, { q: "hamza" }).map((o) => o.id)).toEqual(["13"]);
    expect(filterOrders(rows, { q: "usman" }).map((o) => o.id)).toEqual(["15"]);
    expect(filterOrders(rows, { q: "karahi" }).map((o) => o.id)).toEqual(["12"]);
  });
  it("filters by type, and 'all' keeps everything", () => {
    expect(filterOrders(rows, { type: "takeaway" }).map((o) => o.id)).toEqual(["13"]);
    expect(filterOrders(rows, { type: "all" })).toHaveLength(4);
  });
});

describe("PanelFilters", () => {
  it("lists every waiter with their count and hands back the state and the waiter picked", () => {
    const onView = vi.fn(); const onWaiter = vi.fn();
    const waiters = waiterCounts([row({ id: "1", waiter_id: "w1", waiter_name: "Bilal" }), row({ id: "2", waiter_id: "w9", waiter_name: "Left Staff" }), row({ id: "3" })], [{ id: "w1", name: "Bilal" }, { id: "w2", name: "Asad" }]);
    render(<PanelFilters view="open" onView={onView} waiter={null} onWaiter={onWaiter} waiters={waiters} dense />);
    expect(within(screen.getByLabelText("Waiter")).getAllByRole("option").map((o) => o.textContent)).toEqual(["All waiters", "Asad · 0", "Bilal · 1", "Left Staff · 1"]);
    expect(within(screen.getByLabelText("Order state")).getAllByRole("option").map((o) => o.textContent)).toEqual(["Open", "Unpaid", "Paid", "All"]);
    fireEvent.change(screen.getByLabelText("Order state"), { target: { value: "paid" } });
    expect(onView).toHaveBeenCalledWith("paid");
    fireEvent.change(screen.getByLabelText("Waiter"), { target: { value: "w1" } });
    expect(onWaiter).toHaveBeenCalledWith("w1");
    fireEvent.change(screen.getByLabelText("Waiter"), { target: { value: "" } });
    expect(onWaiter).toHaveBeenLastCalledWith(null);
  });
});

describe("OrdersList", () => {
  const setup = (p: Partial<Parameters<typeof OrdersList>[0]> = {}) => {
    const onSelect = vi.fn(); const onQuickPay = vi.fn(); const onEnter = vi.fn();
    const props = { rows, onSelect, onQuickPay, onEnter, day: "2026-12-22", type: "all", onType: vi.fn(), q: "", onQ: vi.fn(), currency: "PKR", ...p };
    const view = render(<OrdersList {...props} />);
    return { ...view, onSelect, onQuickPay, onEnter, props };
  };

  it("counts each type on its tab and says how many are shown and what is unpaid", () => {
    setup();
    expect(screen.getByTestId("type-count-dine_in")).toHaveTextContent("2"); // an older walk-in order counts here
    expect(screen.getByTestId("type-count-takeaway")).toHaveTextContent("1");
    expect(screen.getByTestId("orders-count")).toHaveTextContent("4 of 4 orders");
    // 1,000 + 500 + (1,000 - 200) still owed; the paid walk-in owes nothing.
    expect(screen.getByTestId("orders-unpaid")).toHaveTextContent("Rs 2,300 unpaid");
  });

  it("narrows the count line to the chosen type", () => {
    setup({ type: "takeaway" });
    expect(screen.getByTestId("orders-count")).toHaveTextContent("1 of 4 orders");
  });

  it("offers Quick Pay only on an open order that still owes money", () => {
    setup();
    expect(screen.getByTestId("quick-pay-12")).toBeInTheDocument();
    expect(screen.getByTestId("quick-pay-15")).toBeInTheDocument();
    expect(screen.queryByTestId("quick-pay-14")).toBeNull();
  });

  it("Quick Pay on a card pays that order without selecting it", () => {
    const { onQuickPay, onSelect } = setup();
    fireEvent.click(screen.getByTestId("quick-pay-13"));
    expect(onQuickPay).toHaveBeenCalledWith(expect.objectContaining({ id: "13" }));
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("Enter in the search gives the first match (B4)", () => {
    const { onEnter } = setup({ q: "13" });
    fireEvent.keyDown(screen.getByLabelText("Search orders"), { key: "Enter" });
    expect(onEnter).toHaveBeenCalledWith(expect.objectContaining({ id: "13" }));
  });

  it("marks the selected card and shows the waiter, the table and the tags", () => {
    setup({ selectedId: "12" });
    const list = screen.getByRole("navigation", { name: "Order list" });
    const card = within(list).getByText("#12").closest("[data-order-id]") ?? within(list).getByText("#12").closest("li, div")!;
    expect(card).toHaveTextContent("Bilal");
    expect(card).toHaveTextContent("Table 5");
    expect(card).toHaveTextContent("Unpaid");
  });
});
