import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalOrder } from "@/lib/db";
import { formatMoney } from "@/lib/money";

// The simple till's Home, changed at the owner's request on 22 Dec 2026: five active orders in view and a scrollbar for
// the rest; quick actions for Preparing, Unpaid, Paid and Waiters with their counts; since 31 Dec 2026 Reports, Expenses and More again (EASALPHA_POS_SPEC 1.5).
const h = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), rows: [] as LocalOrder[] }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: h.push, replace: h.replace }) }));
vi.mock("@/store/device", () => {
  const state = { branch: { day_end_time: "02:01" }, session: { permissions: ["customers.view", "staff.manage"] } };
  return { useDeviceStore: Object.assign((sel: (s: typeof state) => unknown) => sel(state), { getState: () => state }), usePosCan: () => () => true };
});
vi.mock("@/store/catalog", () => {
  const state = { catalog: { business: { currency: "PKR", settings: { "pos.simple_mode": true } } } };
  return { useCatalogStore: Object.assign((sel: (s: typeof state) => unknown) => sel(state), { getState: () => state }) };
});
vi.mock("@/lib/pos-actions", () => ({ listLocalOrders: async () => h.rows, refreshOrdersFromServer: async () => undefined }));
vi.mock("@/components/pos/home-top-bar", () => ({ HomeTopBar: () => null }));
vi.mock("@/components/pos/simple-chrome", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/components/pos/simple-chrome")>()), TillBottomBar: () => null }));

vi.mock("@/components/pos/home-tools", () => ({ Calculator: () => null }));
vi.mock("@/components/pos/daily-sales", () => ({ DailySales: () => null }));
vi.mock("@/components/pos/pin-unlock", () => ({ PinUnlock: ({ area }: { area: string | null }) => (area ? <div>PIN for {area}</div> : null) }));

import PosHomePage from "./page";

const order = (id: string, status: string, paid: number, total: number, waiter?: string) => ({
  id, label: `#${id}`, status, order_type: "dine_in", payment_status: paid >= total ? "paid" : "unpaid", total_minor: total, paid_minor: paid,
  created_at: new Date().toISOString(), lines: [{ name: `Item ${id}`, quantity: 1, status: "pending" }], payments: [], waiter_id: waiter ?? null, waiter_name: waiter ? `Waiter ${waiter}` : null,
}) as unknown as LocalOrder;

const day = [
  order("1", "preparing", 0, 100000, "w1"), order("2", "preparing", 0, 50000, "w2"), order("3", "placed", 0, 70000, "w1"),
  order("4", "ready", 80000, 80000), order("5", "served", 0, 60000), order("6", "dispatched", 0, 90000), order("7", "held", 0, 30000),
  order("8", "closed", 0, 150000), order("9", "closed", 200000, 200000), order("10", "voided", 0, 40000),
];

beforeEach(() => { h.push.mockReset(); h.rows = day; });

describe("simple Home", () => {
  it("lists every active order in a window five rows high that scrolls, and opens the order tapped", async () => {
    render(<PosHomePage />);
    const scroll = await screen.findByTestId("active-orders-scroll");
    await waitFor(() => expect(within(scroll).getAllByRole("row")).toHaveLength(1 + 7));
    expect(scroll.className).toContain("max-h-[273px]");
    expect(scroll.className).toContain("overflow-auto");
    expect(scroll.className).toContain("scrollbar-visible");
    fireEvent.click(within(scroll).getByText("#3"));
    expect(h.push).toHaveBeenCalledWith("/pos/orders?focus=3");
  });

  it("does not limit the height when five or fewer orders are open", async () => {
    h.rows = day.slice(0, 5);
    render(<PosHomePage />);
    const scroll = await screen.findByTestId("active-orders-scroll");
    await waitFor(() => expect(within(scroll).getAllByRole("row")).toHaveLength(1 + 5));
    expect(scroll.className).not.toContain("max-h-");
  });

  it("counts Preparing, Unpaid (with what is due), Paid and the waiters with open orders, each opening its list", async () => {
    render(<PosHomePage />);
    const tile = (id: string) => screen.getByTestId(id);
    await waitFor(() => expect(tile("state-preparing")).toHaveTextContent(/Preparing.*3$/));
    expect(tile("state-preparing")).toHaveAttribute("href", "/pos/orders?show=preparing");
    // Owes money: 1, 2, 3, 5, 6 still open and 8 completed unpaid. Not 4 (paid), 7 (held), 9 (paid) or 10 (voided).
    expect(tile("state-unpaid")).toHaveTextContent(`Unpaid${formatMoney(520000)} due6`);
    expect(tile("state-unpaid")).toHaveAttribute("href", "/pos/orders?show=unpaid");
    // Order 8 was completed with nothing paid: it is not Paid.
    expect(tile("state-paid")).toHaveTextContent(/Paid.*1$/);
    expect(tile("state-paid")).toHaveAttribute("href", "/pos/orders?show=paid");
    expect(tile("state-waiters")).toHaveTextContent("Waiters2 with open orders2");
    expect(tile("state-waiters")).toHaveAttribute("href", "/pos/waiters");
  });

  it("shows the approved quick actions in order, and More with the count of what is inside", async () => {
    render(<PosHomePage />);
    const actions = screen.getByRole("region", { name: "Quick actions" });
    const names = ["Orders", "Kitchen display", "Expenses", "Reports", "Rider orders", "QR orders", "Web orders", "Marketing", "Shift & cash", "More"];
    const found = names.map((n) => within(actions).getByText(n));
    for (let i = 1; i < found.length; i++) expect(found[i - 1].compareDocumentPosition(found[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(found[5].closest("a")).toHaveAttribute("href", "/pos/qr?show=table");
    expect(found[6].closest("a")).toHaveAttribute("href", "/pos/qr?show=web");
    expect(found[9].closest("button")).toHaveTextContent("6");
    fireEvent.click(found[9]);
    const panel = screen.getByRole("dialog", { name: "More actions" });
    for (const n of ["Customers", "Settings", "Tables", "Waiters", "Calculator", "Attendance"]) expect(within(panel).getByText(n)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("state-paid")).toHaveTextContent(/1$/));
  });

  it("asks for a PIN before Expenses and Reports", async () => {
    render(<PosHomePage />);
    fireEvent.click(screen.getByText("Reports"));
    expect(screen.getByText("PIN for reports")).toBeInTheDocument();
    expect(h.push).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByTestId("state-paid")).toHaveTextContent(/1$/));
  });

  it("answers its bottom bar's keys: F1 a new order, F7 the orders", async () => {
    render(<PosHomePage />);
    fireEvent.keyDown(window, { key: "F7" });
    expect(h.push).toHaveBeenLastCalledWith("/pos/orders");
    fireEvent.keyDown(window, { key: "F1" });
    expect(h.push).toHaveBeenLastCalledWith("/pos");
    await waitFor(() => expect(screen.getByTestId("state-paid")).toHaveTextContent(/1$/));
  });
});
