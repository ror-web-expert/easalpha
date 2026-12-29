import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api, type RequestOptions } from "@/lib/api";
import type { SupplierAgingReport } from "@/lib/types";
import PayablesAgingPage from "@/app/(admin)/admin/purchasing/payables-aging/page";

// 29 Dec 2026 review: the page always sent "as of" the browser's date. Since the aging learned to show a past day as it
// stood then, a browser whose date is behind the branch's day (an owner abroad) got yesterday's figures: a receipt of
// Rs 2,000 posted today read "Nothing owed to any supplier" under a card saying Rs 2,000 owed. The page now asks for
// the branch's own today until the user chooses a date.
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const supplier = { id: "s1", name: "Metro", phone: null, payment_terms_days: 0 };
const owed = { current: 200000, "31_60": 0, "61_90": 0, over_90: 0, total: 200000 };
const none = { current: 0, "31_60": 0, "61_90": 0, over_90: 0, total: 0 };
/** The API as it answers: with no as_of, today at the branch (29 Dec) with the receipt; for the 28th, nothing owed yet. */
function serve() {
  vi.mocked(api).mockImplementation((async (path: string, opts?: RequestOptions) => {
    if (path === "/purchasing/summary") return { payables_minor: 200000, suppliers_with_due: 1, suppliers: 1 };
    if (path !== "/purchasing/aging") throw new Error(`unexpected ${path}`);
    const asOf = opts?.query?.as_of;
    if (!asOf || asOf === "2026-12-29") return { as_of: "2026-12-29", rows: [{ supplier, aging: owed }], totals: owed, suppliers_with_due: 1 } as unknown as SupplierAgingReport;
    return { as_of: asOf, rows: [], totals: none, suppliers_with_due: 0 } as unknown as SupplierAgingReport;
  }) as typeof api);
}
const agingCalls = () => vi.mocked(api).mock.calls.filter(([p]) => p === "/purchasing/aging").map(([, o]) => o?.query?.as_of);
function show() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><PayablesAgingPage /></QueryClientProvider>);
}

beforeEach(() => {
  vi.mocked(api).mockReset();
  serve();
  // The browser is a day behind the branch: 28 Dec, 23:00 where the owner is.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 28, 23, 0));
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("Payables aging, as of", () => {
  it("asks for the branch's today, not the browser's date, and shows the day the API answered for", async () => {
    show();
    expect(await screen.findByRole("link", { name: "Metro" })).toBeInTheDocument();
    expect(agingCalls()).toEqual([undefined]);
    expect(screen.queryByText("Nothing owed to any supplier.")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("As of")).toHaveValue("2026-12-29"));
  });

  it("asks for the day the user chooses", async () => {
    show();
    await screen.findByRole("link", { name: "Metro" });
    fireEvent.change(screen.getByLabelText("As of"), { target: { value: "2026-12-28" } });
    expect(await screen.findByText("Nothing owed to any supplier.")).toBeInTheDocument();
    expect(agingCalls()).toEqual([undefined, "2026-12-28"]);
    expect(screen.getByLabelText("As of")).toHaveValue("2026-12-28");
  });
});
