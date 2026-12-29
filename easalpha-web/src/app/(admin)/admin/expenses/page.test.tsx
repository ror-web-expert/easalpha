import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Expense, ExpenseSummary, Session } from "@/lib/types";
import { api } from "@/lib/api";
import { useAuthStore } from "@/store/auth";

// 29 Dec 2026 review. screens-money-5: Add Expense offered the browser's calendar date as "Spent on" while the page,
// its totals and the reports work on the business day, so an expense entered after midnight was filed under tomorrow
// and missing from today. screens-money-9: the Document view printed the total of the first page of rows as the
// statement total of the whole period.
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));

import ExpensesPage from "./page";

const expense = (n: number): Expense => ({
  id: `e${n}`, number: n, label: `EXP-${n}`, branch_id: "b1", category_id: "u", category: "Utilities", amount_minor: 10_000, method_code: "cash", payment_account_id: "a1", shift_id: null, receipt_key: null,
  paid_to: null, note: null, spent_on: "2026-12-29", business_day: "2026-12-29", source: "admin", by_membership_id: null, voided_at: null, void_reason: null, created_at: "2026-12-29T10:00:00Z",
});
const summary: ExpenseSummary = { from: "2026-12-29", to: "2026-12-29", days: 1, paid_orders: 0, total_minor: 30_000, count: 3, by_category: [], by_subcategory: [], by_method: [], by_source: {}, overheads: [], overheads_minor: 0, cost_per_order_minor: null };
const posted: Record<string, unknown>[] = [];
let pages: { data: Expense[]; next_cursor: string | null }[] = [];

beforeEach(() => {
  posted.length = 0;
  pages = [{ data: [expense(1), expense(2)], next_cursor: "c2" }, { data: [expense(3)], next_cursor: null }];
  // Half past midnight on 30 Dec, on this machine's clock: the branch's day runs until 02:01, so it is still 29 Dec.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 30, 0, 30));
  useAuthStore.setState({ session: { branch: { id: "b1", day_end_time: "02:01" }, business: { name: "Karachi Grill" } } as unknown as Session });
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation((async (path: string, opts: { method?: string; body?: Record<string, unknown>; query?: Record<string, string | undefined> } = {}) => {
    if (path === "/expenses" && opts.method === "POST") { posted.push(opts.body ?? {}); return expense(9); }
    if (path === "/expenses") return opts.query?.cursor ? pages[1] : pages[0];
    if (path === "/expenses/summary") return summary;
    if (path === "/expenses/categories") return { data: [{ id: "u", name: "Utilities", parent_id: null, full_name: "Utilities", sort_order: 0, archived_at: null, children: null }] };
    if (path === "/payment_methods") return { data: [{ id: "m1", code: "cash", name: "Cash", kind: "cash", active: true, internal: false, sort_order: 1 }] };
    return {};
  }) as typeof api);
});
afterEach(() => { cleanup(); vi.useRealTimers(); useAuthStore.setState({ session: null }); });

const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ExpensesPage /></QueryClientProvider>);

describe("the Expenses page", () => {
  it("offers the business day as Spent on after midnight, the day its own list and totals show", async () => {
    show();
    await screen.findByText("EXP-1");
    fireEvent.click(screen.getByRole("button", { name: /Add Expense/ }));
    const dialog = await screen.findByRole("dialog");
    const spentOn = dialog.querySelector('input[type="date"]') as HTMLInputElement;
    expect(spentOn.value).toBe("2026-12-29");
  });

  it("says the statement total is of the rows loaded so far while more wait, and names it the total once all are in", async () => {
    show();
    await screen.findByText("EXP-1");
    fireEvent.click(screen.getByRole("tab", { name: /Document/ }));
    const statement = (await screen.findByText(/Expense statement/)).closest("div.space-y-4") as HTMLElement;
    expect(statement.textContent).toContain("Total so far");
    expect(statement.textContent).toContain("First 2 expenses only. Load more for the rest of the period.");
    expect(statement.textContent).toContain("Total so far (2 loaded)");

    fireEvent.click(within(statement).getByRole("button", { name: "Load more" }));
    await waitFor(() => expect(statement.textContent).toContain("Total (3)"));
    expect(statement.textContent).not.toContain("so far");
    expect(statement.textContent).toContain("3 expenses");
    expect(statement.textContent).not.toContain("Load more for the rest");
  });
});
