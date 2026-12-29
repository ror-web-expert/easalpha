import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Billing, BillingInvoice, BillingPlan, BillingSubscription, Session } from "@/lib/types";
import { api } from "@/lib/api";
import { useAuthStore } from "@/store/auth";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/settings/plan", useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams(), useParams: () => ({}) }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));

import PlanPage from "./page";

// 29 Dec 2026 review: the page tested invoice statuses the API never sends (unpaid, pending, overdue, issued) instead
// of open and reported (Invoice::STATUSES), so the Open invoices card always read "0, Nothing due" and no invoice
// offered Report payment: an owner could not tell EasAlpha about a payment from the screen.
const invoice = (over: Partial<BillingInvoice>): BillingInvoice => ({
  id: "inv-1", number: "INV-202612-AAAAAA", amount_minor: 3_649_00, currency: "PKR", due_on: "2027-01-05", status: "open", period_label: "Pro December 2026", lines: [], payment_method: null, payment_reference: null,
  reported_at: null, confirmed_at: null, created_at: "2026-12-29T08:00:00Z", ...over,
});
const plan = (code: string, name: string, price: number): BillingPlan => ({ code, name, price_pkr_minor: price, price_usd_minor: null, limits: { tills: 2 }, features: {} });
const PLANS = [plan("starter", "Starter", 1_825_00), plan("pro", "Pro", 3_649_00)];
const subscription = (over: Partial<BillingSubscription>): BillingSubscription => ({
  id: "sub-1", plan_code: "starter", plan_name: "Starter", billing_cycle: "monthly", status: "active", current_period_start: "2026-12-29T08:00:00Z", current_period_end: new Date(Date.now() + 20 * 86_400_000).toISOString(),
  grace_ends_on: null, tills: 1, provider: "manual", ...over,
});
const billing = (invoices: BillingInvoice[], sub: BillingSubscription | null = null): Billing => ({
  business: { id: "biz", name: "Karachi Grill", country: "PK", currency: "PKR", status: sub ? "active" : "trial", trial_ends_on: "2027-01-05", trial_days_left: 7, plan: { code: "starter", name: "Starter" } } as unknown as Billing["business"],
  subscription: sub, plans: PLANS, invoices, usage: {}, payment_instructions: { jazzcash: "0300 1234567" },
});

function show(data: Billing) {
  vi.mocked(api).mockImplementation(async (path: string) => (path === "/billing" ? data : {}) as never);
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><PlanPage /></QueryClientProvider>);
}
const rowOf = (number: string) => screen.getByText(number).closest("tr") as HTMLElement;

beforeEach(() => {
  useAuthStore.setState({ session: { access_token: "t", refresh_token: "r", user: { name: "Owner" }, business: { id: "biz", name: "Karachi Grill" }, branch: { id: "b1" }, membership: { id: "m1", role: { name: "Owner", system_key: "owner" } }, permissions: ["billing.manage", "settings.manage"], businesses: [], modules: {} } as unknown as Session, branchId: "b1" });
  vi.mocked(api).mockReset();
});
afterEach(() => { cleanup(); useAuthStore.setState({ session: null, branchId: null }); });

describe("Plan page, invoices as the API sends them", () => {
  it("counts an open invoice as due and lets the owner report its payment", async () => {
    show(billing([invoice({}), invoice({ id: "inv-2", number: "INV-202612-BBBBBB", status: "paid", amount_minor: 1_825_00 }), invoice({ id: "inv-3", number: "INV-202612-CCCCCC", status: "void", amount_minor: 36_490_00 })]));
    expect(await screen.findByText("Rs 3,649 due")).toBeInTheDocument();
    expect(within(screen.getByText("Open invoices").closest("div")!.parentElement!).getByText("1")).toBeInTheDocument();
    // a paid or void invoice offers nothing
    expect(within(rowOf("INV-202612-BBBBBB")).queryByRole("button")).toBeNull();
    expect(within(rowOf("INV-202612-CCCCCC")).queryByRole("button")).toBeNull();

    fireEvent.click(within(rowOf("INV-202612-AAAAAA")).getByRole("button", { name: "Report payment" }));
    fireEvent.change(await screen.findByLabelText("Transaction reference"), { target: { value: "TXN123" } });
    fireEvent.click(screen.getByRole("button", { name: "Report" }));
    await waitFor(() => expect(vi.mocked(api)).toHaveBeenCalledWith("/billing/invoices/inv-1/report_payment", { method: "POST", body: { method: "jazzcash", reference: "TXN123" } }));
  });

  it("shows a reported invoice as waiting for EasAlpha, with its reference open to correction", async () => {
    show(billing([invoice({ status: "reported", payment_method: "easypaisa", payment_reference: "TXN-WRONG", reported_at: "2026-12-29T09:00:00Z" })]));
    expect(await screen.findByText("Rs 3,649 reported; EasAlpha confirms it")).toBeInTheDocument();
    expect(screen.queryByText("Nothing due")).toBeNull();
    fireEvent.click(within(rowOf("INV-202612-AAAAAA")).getByRole("button", { name: "Change reference" }));
    const reference = await screen.findByLabelText("Transaction reference") as HTMLInputElement;
    expect(reference.value).toBe("TXN-WRONG");
    expect((screen.getByLabelText("Paid by") as HTMLSelectElement).value).toBe("easypaisa");
  });

  it("says nothing is due when every invoice is paid or void", async () => {
    show(billing([invoice({ status: "paid" }), invoice({ id: "inv-3", number: "INV-202612-CCCCCC", status: "void" })]));
    expect(await screen.findByText("Nothing due")).toBeInTheDocument();
  });
});

describe("Plan page, choosing a plan while a paid period runs", () => {
  const open = async (data: Billing) => { show(data); fireEvent.click(await screen.findByRole("button", { name: /Choose plan/ })); };

  it("says the same plan paid early is added to the end of the period", async () => {
    await open(billing([], subscription({})));
    expect(await screen.findByText(/You are on Starter until .*: the month you pay for now is added after that day\./)).toBeInTheDocument();
  });

  it("says a change of plan starts its own period and the days left are not carried over", async () => {
    await open(billing([], subscription({})));
    fireEvent.change(screen.getByLabelText("Plan"), { target: { value: "pro" } });
    expect(await screen.findByText(/Pro starts on the day EasAlpha confirms the payment, for a full month\. The days left on Starter \(until .*\) are not carried over\./)).toBeInTheDocument();
  });

  it("says neither during the trial", async () => {
    await open(billing([]));
    expect(await screen.findByText(/The exact amount is on the invoice\./)).toBeInTheDocument();
    expect(screen.queryByText(/added after that day|not carried over/)).toBeNull();
  });
});
