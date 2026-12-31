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

describe("the till additions of the upgrade spec, 1.9", () => {
  it("writes a note inside the cart line", () => {
    const onLineNote = vi.fn(); render(<SimpleSell {...props({ cart: cart({ lines: [line] }), onLineNote })} />);
    fireEvent.click(screen.getByRole("button", { name: "Note for Zinger Burger" }));
    fireEvent.change(screen.getByLabelText("Instructions for Zinger Burger"), { target: { value: " no onion " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onLineNote).toHaveBeenCalledWith(expect.objectContaining({ key: "l1" }), "no onion");
  });

  it("gives one line a percent or a rupee discount, refuses more than 100%, and hides it without the permission", async () => {
    const onLineDiscount = vi.fn().mockResolvedValue(false); const p = props({ cart: cart({ lines: [line] }), onLineDiscount }); const view = render(<SimpleSell {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "Discount on Zinger Burger" }));
    expect(screen.getByRole("button", { name: "None" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "10%" }));
    expect(onLineDiscount).toHaveBeenLastCalledWith(expect.objectContaining({ key: "l1" }), { kind: "percent", value: 10 });
    fireEvent.change(screen.getByLabelText("Discount percent"), { target: { value: "150" } });
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Rs" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await vi.waitFor(() => expect(onLineDiscount).toHaveBeenLastCalledWith(expect.anything(), { kind: "fixed", value: 15000 }));
    view.rerender(<SimpleSell {...p} onLineDiscount={undefined} />);
    expect(screen.queryByRole("button", { name: "Discount on Zinger Burger" })).toBeNull();
  });

  it("stars and arranges for a menu editor only, and shows how many are in the cart", async () => {
    const two = { ...catalog, products: [...catalog.products, product("32", "Beef Burger", "c1")] } as Catalog;
    const onFavourite = vi.fn(); const onArrange = vi.fn().mockResolvedValue(true);
    const p = props({ catalog: two, cart: cart({ lines: [line] }), onFavourite, onArrange }); const view = render(<SimpleSell {...p} />);
    expect(screen.getByTestId("tile-count")).toHaveTextContent("2");
    fireEvent.click(screen.getByRole("button", { name: "Make Zinger Burger a favourite" }));
    expect(onFavourite).toHaveBeenCalledWith(expect.objectContaining({ id: "31" })); expect(p.onProduct).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Arrange" }));
    fireEvent.click(screen.getByTitle("Zinger Burger")); expect(p.onProduct).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Move Zinger Burger forward" }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await vi.waitFor(() => expect(onArrange).toHaveBeenCalledWith(["32", "31"]));
    view.rerender(<SimpleSell {...p} onFavourite={undefined} onArrange={undefined} />);
    expect(screen.queryByRole("button", { name: /Arrange|favourite/ })).toBeNull();
  });

  it("picks the area it sells from, and cannot when the admin holds it to one", () => {
    const selling_areas = { own_id: "a1", held: false, areas: [{ id: "a1", name: "Tea counter", category_ids: ["c2"] }] };
    const onArea = vi.fn(); const p = props({ catalog: { ...catalog, selling_areas } as Catalog, areaId: "a1", onArea }); const view = render(<SimpleSell {...p} />);
    fireEvent.change(screen.getByLabelText("This till sells from"), { target: { value: "" } }); expect(onArea).toHaveBeenCalledWith(null);
    view.rerender(<SimpleSell {...p} onArea={undefined} />);
    expect(screen.getByLabelText("This till sells from")).toBeDisabled();
  });

  it("takes the waiter off with the cross on the chip", () => {
    const onClearWaiter = vi.fn(); render(<SimpleSell {...props({ cart: cart({ waiter_id: "w1", waiter_name: "Bilal" }), onWaiter: vi.fn(), onClearWaiter })} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove the waiter" })); expect(onClearWaiter).toHaveBeenCalled();
  });
});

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
    for (const name of [/^Order & Pay/, /^Place Order/, /^Hold/]) expect(screen.getByRole("button", { name })).toBeDisabled();
    view.rerender(<SimpleSell {...p} cart={cart({ lines: [line] })} />);
    expect(screen.getByRole("button", { name: /^Order & Pay/ })).toHaveTextContent("Order & Pay Rs 500 F10");
    fireEvent.click(screen.getByRole("button", { name: /^Order & Pay/ })); expect(p.onPayNow).toHaveBeenCalledTimes(1);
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
    fireEvent.click(screen.getByTitle("View pending orders (F7)")); expect(p.onLeftPane).toHaveBeenCalledWith("orders");
    view.rerender(<SimpleSell {...p} leftPane="orders" ordersPanel={<p>the orders</p>} />);
    expect(screen.getByText("the orders")).toBeInTheDocument();
    fireEvent.click(screen.getByTitle("Menu (F7)")); expect(p.onLeftPane).toHaveBeenCalledWith("menu");
    fireEvent.click(screen.getByRole("button", { name: "Tables" })); expect(p.onTable).toHaveBeenCalledTimes(1);
  });
});
