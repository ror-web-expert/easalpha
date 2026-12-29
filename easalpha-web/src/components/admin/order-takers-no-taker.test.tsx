import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { ArfaOrderTakerRow, ArfaOrderTakers, OrderTakerDailyRow } from "@/lib/types";
import OrderTakersPage from "@/app/(admin)/admin/reports/order-takers/page";

// 29 Dec 2026 check (reports-server-1): orders nobody at the till took (a guest's QR order, an online order) were left
// out of Order Taker Reports, so its Total Sales stood below the Sales report. The API now sends them as a row with no
// member behind it. The page lists that row with the others and shows no staff status on it.
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const LABEL = "No order taker (online and QR)";
const row = (over: Partial<ArfaOrderTakerRow>): ArfaOrderTakerRow => ({
  membership_id: "m1", name: "Bilal", completed: 1, pending: 0, cancelled: 0, sales_minor: 52200, service_charge_minor: 0, avg_order_minor: 52200, status: "active",
  discounted_orders: 0, discount_minor: 0, gross_minor: 45000, net_minor: 45000, discount_percent: 0, impact_percent: 0, with_service_charge: 0, without_service_charge: 1, coverage_percent: 0, ...over,
});
// A guest's dine-in order of Rs 467 with a Rs 45 service charge and one more still open, and Bilal's burger of Rs 522.
const report: ArfaOrderTakers = {
  from: "2026-12-28", to: "2026-12-29",
  cards: { order_takers: 1, active: 1, sales_minor: 98900, orders: 2, avg_order_minor: 49450, service_charge_minor: 4500, discount_minor: 0, no_service_charge: 1, discount_rate_percent: 0 },
  by_category: [], by_type: { dine_in: 1, walk_in: 1 }, categories: [],
  rows: [row({}), row({ membership_id: null, name: LABEL, pending: 1, sales_minor: 46700, service_charge_minor: 4500, avg_order_minor: 46700, status: "inactive", with_service_charge: 1, without_service_charge: 0, coverage_percent: 100 })],
};
const daily: OrderTakerDailyRow[] = [
  { business_day: "2026-12-28", membership_id: "m1", name: "Bilal", orders: 1, revenue_minor: 52200 },
  { business_day: "2026-12-29", membership_id: null, name: null, orders: 1, revenue_minor: 46700 },
];

function show() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><OrderTakersPage /></QueryClientProvider>);
}

beforeEach(() => {
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation((async (path: string) => {
    if (path === "/reports/arfapos/order_takers") return report;
    if (path === "/reports/order_takers/daily") return { data: daily };
    throw new Error(`unexpected ${path}`);
  }) as typeof api);
});
afterEach(cleanup);

describe("Order Taker Reports, orders with no order taker", () => {
  it("lists them in a row of their own with no staff status, beside the totals that count them", async () => {
    show();
    await screen.findByText("Order Taker Performance");
    const table = (await screen.findAllByText(LABEL)).map((el) => el.closest("tr")).filter((tr) => tr && within(tr).getAllByRole("cell").length === 9)[0]!;
    expect(within(table).getAllByRole("cell").map((c) => c.textContent)).toEqual(["2", LABEL, "1", "1", "0", "Rs 467", "Rs 45", "Rs 467", "-"]);
    const bilal = screen.getAllByText("Bilal").map((el) => el.closest("tr")).filter((tr) => tr && within(tr).getAllByRole("cell").length === 9)[0]!;
    expect(within(bilal).getAllByRole("cell").map((c) => c.textContent)).toEqual(["1", "Bilal", "1", "0", "0", "Rs 522", "Rs 0", "Rs 522", "Active"]);
    // The cards are the API's totals, the guest order included.
    expect(screen.getByText("Rs 989")).toBeInTheDocument();
    // Day by day names the same row the same way.
    const day = screen.getByText("Day by day").closest("div")!.parentElement!;
    expect(within(day).getByText(LABEL)).toBeInTheDocument();
    expect(screen.queryByText("Unknown")).not.toBeInTheDocument();
  });
});
