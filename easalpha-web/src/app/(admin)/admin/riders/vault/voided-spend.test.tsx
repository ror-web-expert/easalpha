import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Rider, RiderMovement, RiderStatement, Session, SettlementPreview } from "@/lib/types";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { useAuthStore } from "@/store/auth";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/riders/vault", useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams(), useParams: () => ({}) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));

import RiderVaultPage from "./page";

// 29 Dec 2026 check (cash-finance-server-0): the row a voided spend writes is a spend with a positive amount, the
// money back on the float. The statement printed every spend as money out, so the row read "-Rs 300" in red while the
// balance beside it went up by Rs 300.
const signIn = () =>
  useAuthStore.setState({ session: { access_token: "t", refresh_token: "r", user: { name: "Owner" }, business: { id: "biz", name: "Victim Grill" }, branch: { id: "b1" }, membership: { id: "m1", role: { name: "Owner", system_key: "owner" } },
    permissions: ["app.admin", "RIDERS", "RIDER_VIEW", "RIDER_EDIT", "riders.manage", "cash.in_out"], businesses: [], modules: {} } as unknown as Session, branchId: "b1" });
const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RiderVaultPage /></QueryClientProvider>);

const asad: Rider = {
  id: "r-asad", branch_id: "b1", membership_id: null, name: "Asad", phone: "+923122222222", vehicle: "bike", vehicle_no: null, address: null, charge_per_delivery_minor: 0, float_minor: 100_000, status: "available",
  last_lat: null, last_lng: null, last_seen_at: null, active: true, archived_at: null, open_deliveries: 0, temporary: false, assigned_count: 0, completed_count: 0,
};
const movement = (id: string, kind: RiderMovement["kind"], amount_minor: number, balance_minor: number, reason: string): RiderMovement =>
  ({ id, kind, amount_minor, balance_minor, reason, expense_id: kind === "spend" ? "e1" : null, settlement_id: null, business_day: "2026-12-29", occurred_at: "2026-12-29T12:00:00+05:00", by_membership_id: null });
const statement: RiderStatement = {
  rider: asad, float_minor: 100_000, opening_minor: 0, closing_minor: 100_000,
  rows: [movement("m1", "issue", 100_000, 100_000, "Morning float"), movement("m2", "spend", -30_000, 70_000, "Petrol"), movement("m3", "spend", 30_000, 100_000, "Void EXP-1: Never happened")],
};
let preview: SettlementPreview;

beforeEach(() => {
  preview = { rider: asad, deliveries_count: 1, cash_collected_minor: 0, collected_total_minor: 116_000, paid_at_till_minor: 0, voided_minor: 0, completed_unpaid_minor: 116_000, float_held_minor: 100_000, expected_minor: 100_000, deliveries: [] };
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation((async (path: string) => {
    if (path === "/riders") return { data: [asad] };
    if (path === "/riders/summary") return { from: "2026-12-29", to: "2026-12-29", cards: { deliveries: 0, completed: 0, charges_minor: 0, out_with_riders_minor: 100_000, issued_minor: 100_000, returned_minor: 0, spent_minor: 0, adjustment_minor: 0, settled_minor: 0 }, riders: [] };
    if (path === "/riders/r-asad/statement") return statement;
    if (path === "/riders/r-asad/settlement_preview") return preview;
    return { data: [] };
  }) as typeof api);
});
afterEach(() => { cleanup(); useAuthStore.setState({ session: null, branchId: null }); });

describe("Rider Vault: a voided spend", () => {
  it("shows the money a void put back on the float as money in, and the spend itself as money out", async () => {
    signIn();
    show();
    const back = (await screen.findByText("Void EXP-1: Never happened")).closest("tr")!;
    const amount = within(back).getByText(`+${formatMoney(30_000)}`);
    expect(amount.className).toContain("text-success");
    expect(within(back).queryByText(`-${formatMoney(30_000)}`)).toBeNull();
    const spent = screen.getByText("Petrol").closest("tr")!;
    expect(within(spent).getByText(`-${formatMoney(30_000)}`).className).toContain("text-danger");
    expect(within(screen.getByText("Morning float").closest("tr")!).getByText(`+${formatMoney(100_000)}`)).toBeInTheDocument();
  });
});

// 29 Dec 2026 check (online-delivery-guests-2): cash on an order completed unpaid after the delivery was called
// "paid at the till", although the till took nothing for it.
describe("Rider Vault: settling a rider whose order was completed unpaid", () => {
  it("shows that cash apart, with what to do, and not as paid at the till", async () => {
    signIn();
    const user = userEvent.setup();
    show();
    await screen.findByText("Morning float");
    await user.click(screen.getByRole("button", { name: /Settle/ }));
    const label = await screen.findByText("Collected on orders completed unpaid");
    expect(label.parentElement!.textContent).toContain(formatMoney(116_000));
    expect(screen.getByText(/Reopen the order/)).toBeInTheDocument();
    expect(screen.queryByText("Already paid at the till")).toBeNull();
  });

  it("says nothing of it when no such order is there", async () => {
    signIn();
    const user = userEvent.setup();
    show();
    await screen.findByText("Morning float");
    preview = { ...preview, completed_unpaid_minor: 0, collected_total_minor: 0 };
    await user.click(screen.getByRole("button", { name: /Settle/ }));
    await screen.findByText("Unsettled deliveries");
    expect(screen.queryByText("Collected on orders completed unpaid")).toBeNull();
  });
});
