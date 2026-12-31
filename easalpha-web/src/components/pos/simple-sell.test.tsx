import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Catalog, Product } from "@/lib/types";
import type { Cart } from "@/store/cart";
import { SimpleSell, type SimpleSellProps } from "./simple-sell";

// The approved Sell screen of 31 Dec 2026: order types above the menu, the picture categories on the left, Pay (F10) and
// Place Order (F8) in the cart, and nothing of an order lost behind the running orders.
const h = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: h.push, replace: vi.fn() }) }));
vi.mock("./customer-search", () => ({ CustomerSearch: () => <div>customer search</div> }));

const product = (id: string, name: string, category_id: string, extra = {}) => ({ id, name, category_id, sku: id, base_price_minor: 25000, active: true, archived_at: null, sort_order: 1, variants: [], ...extra }) as unknown as Product;
const catalog = {
  business: { name: "Sky Cafe", currency: "PKR", settings: {} }, branch: { id: "b1" }, deals: [],
  categories: [{ id: "c1", name: "Burgers", sort_order: 1 }, { id: "c2", name: "Drinks", sort_order: 2 }],
  products: [product("31", "Zinger Burger", "c1"), product("71", "Cold Drink", "c2")],
} as unknown as Catalog;
const line = { key: "l1", product_id: "31", name: "Zinger Burger", quantity: 2, unit_price_minor: 25000, modifiers: [] };
const cart = (extra = {}) => ({ order_type: "dine_in", lines: [], discounts: [], discount_minor: 0, rounding_minor: 0, tip_minor: 0, ...extra }) as unknown as Cart;
const props = (extra: Partial<SimpleSellProps> = {}): SimpleSellProps => ({
  catalog, currency: "PKR", showPrices: true, cart: cart(), allowedTypes: ["dine_in", "takeaway"], onChangeType: vi.fn(), onProduct: vi.fn(), onDeal: vi.fn(), onOpenItem: vi.fn(),
  onQty: vi.fn(), onEditLine: vi.fn(), onPickCustomer: vi.fn(), onClearCustomer: vi.fn(), onAddCustomer: vi.fn(), onNotes: vi.fn(), onTable: vi.fn(), onPay: vi.fn(), onPayNow: vi.fn(), onHold: vi.fn(), onLeftPane: vi.fn(), ...extra,
});
beforeEach(() => h.push.mockReset());

describe("the simple Sell screen", () => {
  it("chooses the order type above the menu, and a type the cashier may not take is disabled", () => {
    const p = props(); render(<SimpleSell {...p} />);
    const types = within(screen.getByRole("group", { name: "Order type" }));
    expect(types.getByRole("button", { name: "Dine-in" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(types.getByRole("button", { name: "Takeaway" }));
    expect(p.onChangeType).toHaveBeenCalledWith("takeaway");
    expect(types.getByRole("button", { name: "Delivery" })).toBeDisabled();
    fireEvent.click(types.getByRole("button", { name: "Web orders" }));
    expect(h.push).toHaveBeenCalledWith("/pos/qr");
  });

  it("adds an item from its tile, which shows the code and the price", () => {
    const p = props(); render(<SimpleSell {...p} />);
    const tile = screen.getByTitle("Zinger Burger");
    expect(tile).toHaveTextContent("#31 Zinger Burger");
    expect(tile).toHaveTextContent("Rs 250");
    fireEvent.click(tile);
    expect(p.onProduct).toHaveBeenCalledWith(expect.objectContaining({ id: "31" }));
  });

  it("cannot pay, place or hold an empty cart, and does each once it has an item", () => {
    const p = props(); const view = render(<SimpleSell {...p} />);
    for (const name of [/^Pay/, /^Place Order/, /^Hold/]) expect(screen.getByRole("button", { name })).toBeDisabled();
    view.rerender(<SimpleSell {...p} cart={cart({ lines: [line] })} />);
    expect(screen.getByRole("button", { name: /^Pay/ })).toHaveTextContent("Pay Rs 500 F10");
    fireEvent.click(screen.getByRole("button", { name: /^Pay/ })); expect(p.onPayNow).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /^Place Order/ })); expect(p.onPay).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /^Hold/ })); expect(p.onHold).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "One more Zinger Burger" })); expect(p.onQty).toHaveBeenCalledWith("l1", 3);
    fireEvent.click(screen.getByRole("button", { name: "Note for Zinger Burger" })); expect(p.onEditLine).toHaveBeenCalled();
  });

  it("a reopened order has one Save & Pay button and keeps its type", () => {
    const p = props({ cart: cart({ lines: [line], reopened: true, label: "#7" }) }); render(<SimpleSell {...p} />);
    expect(screen.getByRole("button", { name: /Save & Pay/ })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /^Place Order/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Takeaway" })).toBeDisabled();
  });

  it("swaps the categories for the running orders and back", () => {
    const p = props({ openCount: 5 }); const view = render(<SimpleSell {...p} />);
    expect(screen.getByTestId("orders-badge")).toHaveTextContent("5");
    fireEvent.click(screen.getByTitle("Running orders (F7)")); expect(p.onLeftPane).toHaveBeenCalledWith("orders");
    view.rerender(<SimpleSell {...p} leftPane="orders" ordersPanel={<p>the orders</p>} />);
    expect(screen.getByText("the orders")).toBeInTheDocument();
    fireEvent.click(screen.getByTitle("Menu (F7)")); expect(p.onLeftPane).toHaveBeenCalledWith("menu");
    fireEvent.click(screen.getByRole("button", { name: "Tables" })); expect(p.onTable).toHaveBeenCalledTimes(1);
  });
});
