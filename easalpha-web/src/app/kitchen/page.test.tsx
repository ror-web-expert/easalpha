import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { KitchenOrder } from "@/lib/types";

// Leftovers of 7 Nov 2026 (L3): a deal's card line named the deal and nothing of what is in it, on every station.
const h = vi.hoisted(() => ({ api: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: h.push, replace: vi.fn() }) }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: (...a: unknown[]) => h.api(...a) }));
vi.mock("@/lib/cable", () => ({ subscribe: () => ({ close: () => {} }) }));
vi.mock("@/components/admin/push-enable", () => ({ PushToggle: () => null }));
vi.mock("@/components/kitchen/auth", () => ({
  KitchenGate: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useKitchenToken: () => ({ token: "kds", ready: true, kind: "device", tillOnly: false }),
  useBeep: () => () => {},
}));

import KitchenPage from "./page";
import { useDeviceStore } from "@/store/device";
import { useCatalogStore } from "@/store/catalog";

const part = (name: string, station_id: string, quantity = 1) => ({ name, station_id, quantity, product_id: `p-${name}`, variant_id: null });
const order = {
  id: "o-1", label: "#12", status: "placed", order_type: "takeaway", table_code: null, notes: null, placed_at: new Date().toISOString(), created_at: new Date().toISOString(), elapsed_seconds: 30,
  items: [{ id: "i-1", name: "Lunch Box", quantity: "2.0", status: "sent", station_id: "grill", deal_id: "deal-1", modifiers: [], notes: null, deal_components: [part("Zinger Burger", "grill"), part("Chai", "drinks", 2)] }],
} as unknown as KitchenOrder;

beforeEach(() => {
  localStorage.clear();
  h.api.mockReset();
  h.api.mockImplementation(async (path: string) => {
    if (path === "/stations") return { data: [{ id: "grill", name: "Grill" }, { id: "drinks", name: "Drinks" }] };
    if (path === "/kitchen/orders") return { data: [order], server_time: new Date().toISOString() };
    if (path === "/kitchen/tickets") return { data: [] };
    return {};
  });
});
afterEach(() => {
  cleanup();
  h.push.mockReset();
  useDeviceStore.setState({ session: null, device: null });
  useCatalogStore.setState({ catalog: null });
});

const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><KitchenPage /></QueryClientProvider>);
const parts = async () => within(await screen.findByLabelText("Parts of Lunch Box")).getAllByRole("listitem").map((li) => li.textContent);

describe("Kitchen display: a deal's parts", () => {
  it("lists every part with its station on All stations, and only the station's own on its screen, where a line bump names the station", async () => {
    show();
    await waitFor(async () => expect(await parts()).toEqual(["2 Zinger Burger · Grill", "4 Chai · Drinks"]));
    fireEvent.change(screen.getByLabelText("Station"), { target: { value: "drinks" } });
    await waitFor(async () => expect(await parts()).toEqual(["4 Chai"]));
    fireEvent.click(screen.getByLabelText("Lunch Box ready"));
    await waitFor(() => expect(h.api).toHaveBeenCalledWith("/kitchen/items/i-1/bump", { method: "POST", body: { station_id: "drinks" } }));
  });
});

// Owner's report, 22 Dec 2026: the kitchen display opened from the till's Home had no way back to the till.
describe("Kitchen display: the way back to the till", () => {
  const onTill = (kind: string, settings: Record<string, unknown>) => {
    useDeviceStore.setState({ session: { access_token: "pos" } as never, device: { kind } as never });
    useCatalogStore.setState({ catalog: { business: { settings } } as never, loaded: true });
  };

  it("takes a simple till back to Home", async () => {
    onTill("till", { "pos.simple_mode": "true" });
    show();
    fireEvent.click(await screen.findByRole("button", { name: /Home/ }));
    expect(h.push).toHaveBeenCalledWith("/pos/home");
  });

  it("takes a classic till or tablet back to its Sell screen", async () => {
    onTill("tablet", {});
    show();
    fireEvent.click(await screen.findByRole("button", { name: /Back to till/ }));
    expect(h.push).toHaveBeenCalledWith("/pos");
  });

  it("shows no way back on a kitchen screen, which has no till behind it", async () => {
    onTill("kitchen", { "pos.simple_mode": "true" });
    show();
    await screen.findByText("Kitchen");
    expect(screen.queryByRole("button", { name: /Home|Back to till/ })).toBeNull();
  });
});

// Owner's request, 30 Dec 2026: three columns, the newest on top, and a clock that reads in hours after the first one.
describe("Kitchen display: Placed, Preparing and Ready", () => {
  const card = (id: string, over: object, line = "sent") => ({ ...order, id, label: `#${id}`, items: [{ id: `i-${id}`, name: "Chai", quantity: "1.0", status: line, station_id: null, modifiers: [], notes: null }], ...over });
  const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

  it("puts each order in its column, newest first, and an order paid at once by its lines", async () => {
    const rows = [card("1", { placed_at: ago(30) }), card("2", { placed_at: ago(5) }), card("3", { status: "paid", placed_at: ago(65) }, "preparing"), card("4", { status: "ready", ready_at: ago(2) }, "ready"), card("5", { status: "ready", ready_at: ago(90) }, "ready")];
    h.api.mockImplementation(async (path: string) => (path === "/kitchen/orders" ? { data: rows, server_time: ago(0) } : { data: [] }));
    show();
    const column = (name: string) => within(screen.getByRole("region", { name })).queryAllByRole("article").map((a) => a.textContent!.match(/#\d/)![0]);
    await waitFor(() => expect(column("Placed")).toEqual(["#2", "#1"]));
    expect(column("Preparing")).toEqual(["#3"]);
    expect(column("Ready")).toEqual(["#4"]); // ready 90 minutes ago: off the board
    expect(screen.getByText("1 h 05 min")).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("region", { name: "Placed" })).getAllByRole("button", { name: "Start" })[0]);
    await waitFor(() => expect(h.api).toHaveBeenCalledWith("/kitchen/orders/2/start", expect.objectContaining({ method: "POST" })));
  });
});

describe("Kitchen display: search and views", () => {
  it("finds an order by its item, and keeps the tab view on this screen", async () => {
    show();
    expect(await screen.findByText("#12")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Search orders"), { target: { value: "pizza" } });
    expect(screen.queryByText("#12")).toBeNull();
    fireEvent.change(screen.getByLabelText("Search orders"), { target: { value: "lunch takeaway" } });
    fireEvent.click(screen.getByRole("button", { name: "Tab view" }));
    expect(screen.getByRole("tab", { name: /^All\s*1$/ })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(screen.getByRole("tab", { name: /^Ready\s*0$/ }));
    expect(screen.queryByText("#12")).toBeNull();
    cleanup(); show();
    expect(await screen.findByRole("button", { name: "Column view" })).toBeInTheDocument();
  });
});
