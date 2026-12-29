import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Customer, OrderSummary, Session } from "@/lib/types";
import { api, type RequestOptions } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import CustomerDetailPage from "./page";

// 29 Dec 2026 review (ledger-screens-9): the Orders tab loaded the first 50 orders, had no Load more, and showed 50 as
// the count for every customer with more.

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("next/navigation", () => ({ useParams: () => ({ id: "c9" }), useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/admin/order-drawer", () => ({ OrderDrawer: () => null }));

const customer = { id: "c9", name: "Sana Khan", phone: "+923001234567", khata_no: 12, balance_minor: 0, credit_limit_minor: null, orders_count: 53, net_spent_minor: 0, loyalty_points: 0, last_order_at: null, is_walk_in: false, status: "active" } as unknown as Customer;
const order = (n: number) => ({ id: `o${n}`, label: `ORD-${String(n).padStart(4, "0")}`, status: "closed", created_at: "2026-12-01T10:00:00Z", total_minor: 9_280 }) as unknown as OrderSummary;
const firstPage = Array.from({ length: 50 }, (_, i) => order(i + 1));
const secondPage = [order(51), order(52), order(53)];

function serve(pages: { first: { data: OrderSummary[]; next_cursor: string | null } }) {
  vi.mocked(api).mockImplementation((async (path: string, opts?: RequestOptions) => {
    if (path === "/me") return { modules: { customer_accounts: false, payroll: false } };
    if (path === "/customers/c9") return customer;
    if (path === "/customer_groups") return { data: [] };
    if (path === "/customers/c9/orders") return opts?.query?.cursor === "page2" ? { data: secondPage, next_cursor: null } : pages.first;
    throw new Error(`unexpected ${path}`);
  }) as typeof api);
}

function show() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><CustomerDetailPage /></QueryClientProvider>);
}

beforeEach(() => {
  vi.mocked(api).mockReset();
  useAuthStore.setState({
    session: { business: { id: "biz1", name: "Hostel Mess" }, branch: { id: "b1", day_end_time: "02:01" }, membership: { role: { system_key: "owner" } }, permissions: ["customers.manage"], modules: { customer_accounts: false, payroll: false } } as unknown as Session,
  });
});
afterEach(() => { cleanup(); useAuthStore.setState({ session: null }); });

describe("Customer page, Orders tab", () => {
  it("says there are more than the 50 loaded, and Load more brings the rest", async () => {
    serve({ first: { data: firstPage, next_cursor: "page2" } });
    const user = userEvent.setup();
    show();
    expect(await screen.findByText("ORD-0050")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Orders/ })).toHaveTextContent("50+");
    expect(screen.queryByText("ORD-0053")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByText("ORD-0053")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("tab", { name: /Orders/ })).toHaveTextContent(/Orders\s*53$/));
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
  });

  it("shows the plain count and no Load more when everything fits in one page", async () => {
    serve({ first: { data: secondPage, next_cursor: null } });
    show();
    expect(await screen.findByText("ORD-0053")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Orders/ })).toHaveTextContent(/Orders\s*3$/);
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
  });
});
