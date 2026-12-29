import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Rider, RiderMovement, RiderStatement, Session } from "@/lib/types";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { useAuthStore } from "@/store/auth";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/riders/manage/r-asad", useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams(), useParams: () => ({ id: "r-asad" }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));

import RiderDetailPage from "./page";

// 29 Dec 2026 check (cash-finance-server-0): the row a voided spend writes is a spend with a positive amount, the
// money back on the float. The float statement printed every spend as money out, so the row read "-Rs 300" in red
// while the balance beside it went up by Rs 300.
const asad: Rider = {
  id: "r-asad", branch_id: "b1", membership_id: null, name: "Asad", phone: "+923122222222", vehicle: "bike", vehicle_no: null, address: null, charge_per_delivery_minor: 0, float_minor: 100_000, status: "available",
  last_lat: null, last_lng: null, last_seen_at: null, active: true, archived_at: null, open_deliveries: 0, temporary: false, assigned_count: 0, completed_count: 0,
};
const movement = (id: string, kind: RiderMovement["kind"], amount_minor: number, balance_minor: number, reason: string): RiderMovement =>
  ({ id, kind, amount_minor, balance_minor, reason, expense_id: kind === "spend" ? "e1" : null, settlement_id: null, business_day: "2026-12-29", occurred_at: "2026-12-29T12:00:00+05:00", by_membership_id: null });
const statement: RiderStatement = {
  rider: asad, float_minor: 100_000, opening_minor: 0, closing_minor: 100_000,
  rows: [movement("m1", "issue", 100_000, 100_000, "Morning float"), movement("m2", "spend", -30_000, 70_000, "Petrol"), movement("m3", "spend", 30_000, 100_000, "Void EXP-1: Never happened"),
    movement("m4", "adjust", -5_000, 95_000, "Miscount"), movement("m5", "settle", 95_000, 0, "Settled RS-1")],
};

beforeEach(() => {
  useAuthStore.setState({ session: { access_token: "t", refresh_token: "r", user: { name: "Owner" }, business: { id: "biz", name: "Victim Grill" }, branch: { id: "b1" }, membership: { id: "m1", role: { name: "Owner", system_key: "owner" } },
    permissions: ["app.admin", "RIDERS", "RIDER_VIEW", "riders.manage", "cash.in_out"], businesses: [], modules: {} } as unknown as Session, branchId: "b1" });
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation((async (path: string) => {
    if (path === "/riders/r-asad") return asad;
    if (path === "/riders/r-asad/statement") return statement;
    return { data: [] };
  }) as typeof api);
});
afterEach(() => { cleanup(); useAuthStore.setState({ session: null, branchId: null }); });

describe("Rider page: the float statement", () => {
  it("shows the money a void put back on the float as money in, and every other row with the sign of what it did to the float", async () => {
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RiderDetailPage /></QueryClientProvider>);
    const back = (await screen.findByText("Void EXP-1: Never happened")).closest("tr")!;
    expect(within(back).getByText(`+${formatMoney(30_000)}`).className).toContain("text-success");
    expect(within(back).queryByText(`-${formatMoney(30_000)}`)).toBeNull();
    const row = (reason: string) => within(screen.getByText(reason).closest("tr")!);
    expect(row("Petrol").getByText(`-${formatMoney(30_000)}`).className).toContain("text-danger");
    expect(row("Morning float").getByText(`+${formatMoney(100_000)}`)).toBeInTheDocument();
    expect(row("Miscount").getByText(`-${formatMoney(5_000)}`)).toBeInTheDocument();
    expect(row("Settled RS-1").getByText(`-${formatMoney(95_000)}`)).toBeInTheDocument(); // a settle row stores the float taken back as a positive amount
  });
});
