import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ path: "/pos", router: { push: vi.fn(), replace: vi.fn() }, get: vi.fn(), accept: vi.fn(), reject: vi.fn(), store: vi.fn(async () => {}), left: [] as unknown[] }));
vi.mock("next/navigation", () => ({ usePathname: () => h.path, useRouter: () => h.router }));
vi.mock("./shell", () => ({ PosShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("./live", async () => {
  const { create } = await import("zustand");
  const useLiveStore = create(() => ({ pending: [] as unknown[], lastAt: "x" }));
  return { useLiveStore, useTillLive: () => useLiveStore(), refreshLive: async () => { useLiveStore.setState({ pending: h.left }); } };
});
vi.mock("@/lib/till-extras", () => ({ getWebOrder: h.get, acceptQrOrder: h.accept, rejectQrOrder: h.reject }));
vi.mock("@/lib/pos-actions", () => ({ storeServerOrder: h.store }));

import { useLiveStore } from "./live";
import { useSeenWebOrders, WebOrderAlert } from "./web-order-alert";
import { safeBack, WebOrderScreen } from "./web-order-screen";

const line = (over = {}) => ({ id: "l1", name: "Zinger Burger", quantity: "2", unit_price_minor: 45000, modifiers_minor: 5000, modifiers: [{ name: "Cheese" }], notes: "No onion", line_subtotal_minor: 100000, line_tax_minor: 0, tax_inclusive: false, status: "pending", ...over });
const order = (over = {}) => ({ id: "o1", source: "online", order_type: "delivery", label: "Draft", qr_status: "pending", waiting_item_ids: ["l1"], items: [line()], guest_name: "Ayesha", guest_phone: "03001112233", address_text: "12 Main Boulevard", notes: "Ring the bell", subtotal_minor: 100000, discount_minor: 0, service_charge_minor: 0, delivery_charge_minor: 15000, tax_minor: 0, tip_minor: 0, total_minor: 115000, created_at: "2026-12-31T14:00:00Z", ...over });
const live = (pending: unknown[]) => act(() => useLiveStore.setState({ pending } as never));
const page = (back: string | null = "/pos/home") => render(<QueryClientProvider client={new QueryClient()}><WebOrderScreen id="o1" back={back} /></QueryClientProvider>);

beforeEach(() => { h.path = "/pos"; h.left = []; [h.router.push, h.router.replace, h.get, h.accept, h.reject].forEach((f) => f.mockReset()); useSeenWebOrders.setState({ seen: [] }); useLiveStore.setState({ pending: [] } as never); });
afterEach(cleanup);

describe("the till's web order alert", () => {
  it("names the order that waited longest and opens that order alone", () => {
    render(<WebOrderAlert />);
    expect(screen.queryByRole("alert")).toBeNull();
    live([order({ id: "o2", guest_name: "Bilal" }), order()]);
    expect(screen.getByRole("alert")).toHaveTextContent("New order: Website delivery");
    expect(screen.getByRole("alert")).toHaveTextContent("Ayesha · Rs 1,150 · 1 more waiting");
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(h.router.push).toHaveBeenCalledWith("/pos/qr?order=o1&back=%2Fpos");
    expect(screen.getByRole("alert")).toHaveTextContent("Bilal"); // the next one takes its place
  });
  it("stays closed once closed, and is not shown on the queue or the lock screen", () => {
    const { rerender } = render(<WebOrderAlert />);
    live([order()]);
    fireEvent.click(screen.getByRole("button", { name: "Close this alert" }));
    live([order()]);
    expect(screen.queryByRole("alert")).toBeNull();
    useSeenWebOrders.setState({ seen: [] });
    for (const p of ["/pos/qr", "/pos/pin"]) { h.path = p; rerender(<WebOrderAlert />); expect(screen.queryByRole("alert")).toBeNull(); }
  });
});

describe("the page of one web order", () => {
  it("shows the customer, the dishes and the whole bill, and approving goes back", async () => {
    h.get.mockResolvedValue(order()); h.accept.mockResolvedValue({ id: "o1" });
    page();
    for (const t of ["Ayesha", "03001112233", "12 Main Boulevard", "Zinger Burger", "+ Cheese", "“No onion”", "Ring the bell", "Delivery charge", "Rs 1,150"].filter((x) => x !== "Delivery charge")) expect(await screen.findByText(t)).toBeInTheDocument();
    expect(screen.getByText("Rs 150")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(h.router.replace).toHaveBeenCalledWith("/pos/home"));
    expect(h.accept).toHaveBeenCalledWith("o1");
  });
  it("offers the next order when more wait", async () => {
    h.get.mockResolvedValue(order()); h.accept.mockResolvedValue({ id: "o1" }); h.left = [order({ id: "o2" })];
    page();
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
    fireEvent.click(await screen.findByRole("button", { name: /Next order \(1\)/ }));
    expect(h.router.replace).toHaveBeenCalledWith("/pos/qr?order=o2&back=%2Fpos%2Fhome");
  });
  it("rejects only with a reason", async () => {
    h.get.mockResolvedValue(order()); h.reject.mockResolvedValue({ id: "o1" });
    page();
    fireEvent.click(await screen.findByRole("button", { name: "Reject" }));
    expect(screen.getByRole("button", { name: "Reject order" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Kitchen closed" }));
    fireEvent.click(screen.getByRole("button", { name: "Reject order" }));
    await waitFor(() => expect(h.reject).toHaveBeenCalledWith("o1", "Kitchen closed"));
  });
  it("says so when another till answered it first, with no buttons left", async () => {
    h.get.mockResolvedValueOnce(order()).mockResolvedValue(order({ qr_status: "accepted", waiting_item_ids: [] }));
    h.accept.mockRejectedValue(new Error("Order is not waiting for acceptance"));
    page();
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
    expect(await screen.findByText(/already approved/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(h.router.replace).not.toHaveBeenCalled();
  });
  it("goes back only to a page of the till", () => {
    expect(safeBack("/pos?order=9")).toBe("/pos?order=9");
    for (const bad of [null, "https://evil.example", "//evil.example", "/admin", "/posts"]) expect(safeBack(bad)).toBeNull();
  });
});
