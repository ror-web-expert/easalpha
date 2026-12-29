import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { ArfaOrderTakerDaily } from "@/lib/types";
import { OrderTakerDailyReport } from "@/components/admin/order-taker-daily";

// 29 Dec 2026 review (reports-server-1): the Daily Report tab counted orders still open as revenue. The API now counts
// sold orders only, refunds taken off, and sends the open orders apart; the tab shows them in an Open column and a
// Still Open card, so the method columns and Account add up to the revenue beside them.
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));

// One waiter's day: three sold orders worth Rs 944 after refunds, all in cash, and one burger of Rs 522 still open.
const day: ArfaOrderTakerDaily = {
  day: "2026-12-29", method_codes: ["cash"],
  cards: { orders: 3, revenue_minor: 94400, open_orders: 1, open_minor: 52200, staff_active: 1 },
  rows: [{ membership_id: "m1", name: "Bilal", orders: 3, revenue_minor: 94400, methods: { cash: 94400 }, account_minor: 0, open_orders: 1, open_minor: 52200 }],
};

function show() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><OrderTakerDailyReport /></QueryClientProvider>);
}

beforeEach(() => {
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation((async (path: string) => {
    if (path !== "/reports/arfapos/order_taker_daily") throw new Error(`unexpected ${path}`);
    return day;
  }) as typeof api);
});
afterEach(cleanup);

describe("Order Takers, Daily Report tab", () => {
  it("shows open orders in their own column and card, apart from the revenue", async () => {
    show();
    const row = (await screen.findByText("Bilal")).closest("tr")!;
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["ORDER TAKER", "ORDERS", "REVENUE", "CASH", "ACCOUNT", "OPEN"]);
    // Orders 3, revenue Rs 944, cash Rs 944, nothing on account, one open order of Rs 522.
    expect(within(row).getAllByRole("cell").map((c) => c.textContent)).toEqual(["Bilal", "3", "Rs 944", "Rs 944", "-", "Rs 522 (1)"]);
    const total = screen.getByText("Total").closest("tr")!;
    expect(within(total).getAllByRole("cell").map((c) => c.textContent)).toEqual(["Total", "3", "Rs 944", "Rs 944", "Rs 0", "Rs 522"]);
    expect(screen.getByText("1 open orders, not in revenue")).toBeInTheDocument();
    expect(screen.getByText("Sold orders, refunds taken off")).toBeInTheDocument();
  });
});
