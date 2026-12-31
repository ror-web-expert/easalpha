import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Storefront } from "@/lib/types";
import { useStorefrontCart } from "@/store/storefront-cart";

const apiMock = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: (...args: unknown[]) => apiMock(...args) };
});

import { StorefrontView } from "./storefront";

// 29 Dec 2026 review, online-delivery-guests-3: a Zinger Burger with a menu price of Rs 450 and a delivery price of
// Rs 500 was listed and totalled at Rs 450, and the delivery order was charged Rs 500. The menu, the cart, the Place
// order button and the delivery minimum now show the price of the order type the guest has chosen.

const storefront = (delivery: Record<string, unknown> = { enabled: true, eta_minutes: 45, min_order_minor: 0 }): Storefront => ({
  business: { name: "Demo Cafe", slug: "demo-cafe", currency: "PKR", logo_key: null, phone: "+923001112222" },
  branch: { id: "b1", name: "Main", address: "1 Mall Road", hours: "09:00 to 23:00" },
  config: { identity: { name: "Demo Cafe", theme_color: "#10294d" }, pages: { menu: true, contact: true, reviews: true }, delivery, availability: { online_ordering: true }, pricing: { show_prices: true } },
  menus: [],
  categories: [{ id: "c1", name: "Mains", subtitle: null, menu_id: null }],
  products: [
    { id: "p1", name: "Zinger Burger", description: null, category_id: "c1", price_minor: 45000, prices: { delivery: 50000, takeaway: 45000 }, image_key: null, variants: [] },
    { id: "p2", name: "Pizza", description: null, category_id: "c1", price_minor: 0, prices: { delivery: 0, takeaway: 0 }, image_key: null,
      variants: [{ id: "v1", name: "Small", price_minor: 90000, prices: { delivery: 99000, takeaway: 90000 } }, { id: "v2", name: "Large", price_minor: 150000, prices: { delivery: 160000, takeaway: 150000 } }] },
  ],
  reviews: { summary: { total: 0, rated: 0, pending: 0, average: null, five_star: 0, one_star: 0, by_rating: {} }, recent: [] },
});

function renderStore(data = storefront()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><StorefrontView slug="demo-cafe" data={data} /></QueryClientProvider>);
}
/** The server's bill: the prices of the order type, Rs 150 delivery and 16% tax. */
const quote = (_: string, opts: { body: { order_type: string; lines: { quantity: number }[] } }) => {
  const each = opts.body.order_type === "delivery" ? 50000 : 45000;
  const subtotal = opts.body.lines.reduce((n, l) => n + l.quantity * each, 0);
  const delivery = opts.body.order_type === "delivery" ? 15000 : 0;
  const tax = Math.round(subtotal * 0.16);
  return Promise.resolve({ subtotal_minor: subtotal, discount_minor: 0, service_charge_minor: 0, delivery_charge_minor: delivery, tax_minor: tax, tax_inclusive_minor: 0, rounding_minor: 0, total_minor: subtotal + delivery + tax, currency: "PKR", min_order_minor: 0 });
};
const card = (name: string) => screen.getByRole("heading", { name, level: 4 }).closest("li")!;

beforeEach(() => {
  localStorage.clear();
  apiMock.mockReset();
  apiMock.mockImplementation(quote);
  window.history.replaceState({}, "", "/store/demo-cafe");
  useStorefrontCart.setState({ slug: null, lines: [], lastOrder: null, hydrated: false, order_type: "delivery", customer: { name: "", phone: "", address: "", area: "", city: "" }, notes: "" });
});

describe("StorefrontView order-type prices", () => {
  it("lists and totals a delivery order at the delivery price, and follows the guest to pickup", async () => {
    renderStore();
    await waitFor(() => expect(useStorefrontCart.getState().hydrated).toBe(true));
    // Delivery is the cart's order type until the guest changes it: the menu shows what a delivery order pays.
    expect(within(card("Zinger Burger")).getByText("Rs 500")).toBeInTheDocument();
    expect(within(card("Pizza")).getByText("Rs 990")).toBeInTheDocument(); // "From" the cheapest size, delivered
    fireEvent.click(screen.getByRole("button", { name: "Add Zinger Burger" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Zinger Burger quantity" })).getByRole("button", { name: "Increase quantity" }));
    expect(screen.getByText("2 items · Rs 1,000")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "View cart" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Rs 500 each")).toBeInTheDocument();
    // The whole bill before ordering: 1,000 + 150 delivery + 160 tax (31 Dec 2026 review).
    expect(await within(dialog).findByRole("button", { name: "Place order · Rs 1,310" })).toBeInTheDocument();
    expect(within(dialog).getByText("Delivery charge").nextSibling).toHaveTextContent("Rs 150");

    // Pickup pays the menu price: the lines, the button, the bar and the menu all follow.
    fireEvent.click(within(dialog).getByRole("radio", { name: "Pickup" }));
    expect(within(dialog).getByText("Rs 450 each")).toBeInTheDocument();
    expect(await within(dialog).findByRole("button", { name: "Place order · Rs 1,044" })).toBeInTheDocument();
    expect(within(dialog).queryByText("Delivery charge")).toBeNull();
    expect(screen.getByText("2 items · Rs 900")).toBeInTheDocument();
    expect(within(card("Zinger Burger")).getByText("Rs 450")).toBeInTheDocument();
    expect(within(card("Pizza")).getByText("Rs 900")).toBeInTheDocument();
  });

  it("checks the delivery minimum against the delivery prices, as the server does", async () => {
    // Two burgers are Rs 900 at the menu price and Rs 1,000 delivered: a Rs 1,000 minimum is met.
    renderStore(storefront({ enabled: true, min_order_minor: 100000 }));
    await waitFor(() => expect(useStorefrontCart.getState().hydrated).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "Add Zinger Burger" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Zinger Burger quantity" })).getByRole("button", { name: "Increase quantity" }));
    fireEvent.click(screen.getByRole("button", { name: "View cart" }));
    expect(within(screen.getByRole("dialog")).queryByText(/minimum order for delivery is/)).toBeNull();
  });

  it("shows pickup prices when the restaurant does not deliver, and a size's own price for the order type", async () => {
    renderStore(storefront({ enabled: false }));
    await waitFor(() => expect(useStorefrontCart.getState().hydrated).toBe(true));
    expect(within(card("Zinger Burger")).getByText("Rs 450")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Choose Pizza" }));
    expect(within(card("Pizza")).getByText(/Rs 1,500/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add Pizza Large" }));
    expect(screen.getByText("1 item · Rs 1,500")).toBeInTheDocument();
  });
});
