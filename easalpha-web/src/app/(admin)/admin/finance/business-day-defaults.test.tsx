import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import type { Session } from "@/lib/types";
import { api } from "@/lib/api";
import { useAuthStore } from "@/store/auth";

// 29 Dec 2026 review (screens-money-5): three finance screens took the browser's calendar date for "today". Between
// midnight and the day end (02:01) that is a day that has not started: a new Journal Voucher was refused as dated
// after today, the Finance Dashboard read Rs 0 in and out, and a fixed asset was dated a day ahead (which the API now
// refuses). They use the branch's business day, as the rest of the admin does.
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));

import FinanceDashboardPage from "./dashboard/page";
import JournalVoucherPage from "./journal-voucher/page";
import FixedAssetsPage from "./fixed-assets/page";

const calls: { path: string; query?: Record<string, string | undefined> }[] = [];
const asset = { id: "fa1", name: "Oven", gl_account_id: "g1", account: "Equipment", cost_minor: 1_200_000, salvage_minor: 0, purchased_on: "2026-06-10", useful_life_months: 12, method: "straight_line",
  monthly_minor: 100_000, accumulated_minor: 0, book_value_minor: 1_200_000, depreciated_through: null, status: "active", disposed_at: null, note: null };

beforeEach(() => {
  calls.length = 0;
  // Half past midnight on 30 Dec, on this machine's clock: the branch's day runs until 02:01, so it is still 29 Dec.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 30, 0, 30));
  useAuthStore.setState({ session: { branch: { id: "b1", day_end_time: "02:01" }, permissions: ["settings.manage", "finance.view"] } as unknown as Session });
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation((async (path: string, opts: { query?: Record<string, string | undefined> } = {}) => {
    calls.push({ path, query: opts.query });
    if (path === "/finance/dashboard") return { business_day: opts.query?.business_day, total_balance_minor: 0, today_in_minor: 0, today_out_minor: 0, counts: { orders: 0, expenses: 0, supplier_payments: 0, transfers: 0 }, accounts: [], recent: [] };
    if (path === "/finance/fixed_assets") return { data: [asset], totals: { cost_minor: 1_200_000, accumulated_minor: 0, book_value_minor: 1_200_000 } };
    if (path === "/finance/journal_summary") return {};
    return { data: [], next_cursor: null };
  }) as typeof api);
});
afterEach(() => { cleanup(); vi.useRealTimers(); useAuthStore.setState({ session: null }); });

const show = (page: ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{page}</QueryClientProvider>);
const dates = (root: Element) => [...root.querySelectorAll<HTMLInputElement>('input[type="date"]')];

describe("after midnight, before the day end", () => {
  it("the Finance Dashboard asks for the business day", async () => {
    show(<FinanceDashboardPage />);
    await waitFor(() => expect(calls.find((c) => c.path === "/finance/dashboard")?.query).toEqual({ business_day: "2026-12-29" }));
    expect(screen.getByLabelText("Business day")).toHaveValue("2026-12-29");
    expect(screen.getByLabelText("Business day")).toHaveAttribute("max", "2026-12-29");
  });

  it("a new Journal Voucher is dated the business day, the latest day the API takes", async () => {
    show(<JournalVoucherPage />);
    fireEvent.click(await screen.findByRole("button", { name: /New Voucher/ }));
    const day = dates(await screen.findByRole("dialog"))[0];
    expect(day.value).toBe("2026-12-29");
    expect(day.max).toBe("2026-12-29");
  });

  it("Fixed Assets offers the business day for a purchase, a depreciation run and a disposal", async () => {
    show(<FixedAssetsPage />);
    fireEvent.click(await screen.findByRole("button", { name: /Add Asset/ }));
    let day = dates(await screen.findByRole("dialog"))[0];
    expect([day.value, day.max]).toEqual(["2026-12-29", "2026-12-29"]);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    fireEvent.click(await screen.findByRole("button", { name: /Depreciate/ }));
    day = dates(await screen.findByRole("dialog"))[0];
    expect([day.value, day.max]).toEqual(["2026-12-29", "2026-12-29"]);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    fireEvent.click(await screen.findByRole("button", { name: /Dispose/ }));
    day = dates(await screen.findByRole("dialog"))[0];
    expect([day.value, day.max]).toEqual(["2026-12-29", "2026-12-29"]);
  });
});
