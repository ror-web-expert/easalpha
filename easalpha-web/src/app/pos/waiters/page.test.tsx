import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalOrder } from "@/lib/db";

// The Waiters screen (owner's request, 22 Dec 2026): a Home button that reaches the orders by waiter.
const h = vi.hoisted(() => ({ push: vi.fn(), rows: [] as LocalOrder[], staff: [] as { id: string; name: string; role: string; status: string; staff_type: string }[] }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: h.push, replace: vi.fn() }) }));
vi.mock("@/store/device", () => {
  const state = { branch: { day_end_time: "02:01" } };
  return { useDeviceStore: Object.assign((sel: (s: typeof state) => unknown) => sel(state), { getState: () => state }) };
});
vi.mock("@/store/catalog", () => {
  const state = { catalog: { branch: { id: "b1" }, business: { currency: "PKR", settings: { "pos.simple_mode": true } } } };
  return { useCatalogStore: Object.assign((sel: (s: typeof state) => unknown) => sel(state), { getState: () => state }) };
});
vi.mock("@/store/staff", () => {
  const state = { get staff() { return h.staff; }, refresh: async () => {} };
  return { useStaffStore: Object.assign((sel: (s: typeof state) => unknown) => sel(state), { getState: () => state }) };
});
vi.mock("@/lib/pos-actions", () => ({ listLocalOrders: async () => h.rows, refreshOrdersFromServer: async () => undefined }));

import WaitersPage from "./page";

const order = (status: string, total: number, waiter: string) => ({ id: `${waiter}-${status}-${total}`, status, total_minor: total, paid_minor: status === "closed" ? total : 0, waiter_id: waiter }) as unknown as LocalOrder;

beforeEach(() => {
  h.push.mockReset();
  h.staff = [
    { id: "w1", name: "Usman Ali", role: "Waiter", status: "active", staff_type: "order_taker" },
    { id: "w2", name: "Bilal", role: "Captain", status: "active", staff_type: "order_taker" },
  ];
  h.rows = [order("preparing", 120000, "w2"), order("ready", 30000, "w2"), order("closed", 50000, "w2"), order("closed", 90000, "w1")];
});

describe("Waiters", () => {
  it("shows each waiter's open orders, their amount and the orders completed, busiest first", async () => {
    render(<WaitersPage />);
    await waitFor(() => expect(screen.getAllByTestId("waiter-card")[0]).toHaveTextContent("Bilal"));
    const [bilal, usman] = screen.getAllByTestId("waiter-card");
    expect(bilal).toHaveTextContent("Captain");
    expect(bilal).toHaveTextContent(/Open2/);
    expect(bilal).toHaveTextContent(/Completed1/);
    expect(usman).toHaveTextContent("UA");
    expect(usman).toHaveTextContent(/Open0/);
    expect(screen.getByText("Today · 1 with open orders")).toBeInTheDocument();
  });
  it("opens the Orders screen on the waiter tapped: their open orders, or all of today's when none is open", async () => {
    render(<WaitersPage />);
    // With their orders: the card is there, still at 0, a moment before the till's orders are read.
    await waitFor(() => expect(screen.getAllByTestId("waiter-card")[0]).toHaveTextContent(/Bilal.*Open2/));
    fireEvent.click(screen.getAllByTestId("waiter-card")[0]);
    expect(h.push).toHaveBeenLastCalledWith("/pos/orders?show=open&waiter=w2");
    fireEvent.click(screen.getAllByTestId("waiter-card")[1]);
    expect(h.push).toHaveBeenLastCalledWith("/pos/orders?show=all&waiter=w1");
  });
  it("says where to add waiters when the branch has none", async () => {
    h.staff = []; h.rows = [];
    render(<WaitersPage />);
    expect(await screen.findByText("No waiters yet")).toBeInTheDocument();
  });
});
