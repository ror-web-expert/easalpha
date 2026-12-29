import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { GoodsReceipt, PurchaseOrderRow, Session } from "@/lib/types";
import { api, ApiError, type RequestOptions } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import PurchaseOrderPage from "@/app/(admin)/admin/purchasing/purchase-orders/[id]/page";
import GoodsReceiptPage from "@/app/(admin)/admin/purchasing/goods-received/[id]/page";

// 29 Dec 2026 review: the supplier ledger covers every branch and links each order, so a manager limited to one branch
// opens another branch's order by an ordinary click. The API refuses it (403 branch.not_allowed), and the order page
// and the receipt page showed their loading spinner for good. They say why, with the way back to the list.
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("next/navigation", () => ({ useParams: () => ({ id: "x1" }), useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => "/admin", useSearchParams: () => new URLSearchParams() }));

type Route = (path: string, opts?: RequestOptions) => unknown;
/** Answers each call by path; an Error value is thrown. Lists the pages also ask for (units, sections, methods) are empty. */
function serve(routes: Record<string, unknown>) {
  vi.mocked(api).mockImplementation((async (path: string, opts?: RequestOptions) => {
    const hit = routes[path];
    if (hit === undefined) return { data: [] };
    if (hit instanceof Error) throw hit;
    return typeof hit === "function" ? (hit as Route)(path, opts) : hit;
  }) as typeof api);
}
function show(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

const order = (over: Partial<PurchaseOrderRow>): PurchaseOrderRow => ({
  id: "x1", number: 7, label: "PO-7", status: "received", branch_id: "b1", supplier_id: "s1", supplier_name: "Metro", expected_on: null, total_minor: 520000, note: null, sent_at: "2026-12-20T08:00:00Z",
  received_at: "2026-12-21T08:00:00Z", cancelled_at: null, created_at: "2026-12-20T07:00:00Z", line_count: 0, lines: [], receipts: [], paid_minor: 0, payable_minor: 520000, due_minor: 520000, payment_status: "unpaid", ...over,
});

beforeEach(() => {
  vi.mocked(api).mockReset();
  useAuthStore.setState({ session: { business: { id: "biz1", name: "Cafe" }, branch: { id: "b1" }, membership: { role: { system_key: "manager" } }, permissions: ["purchasing.manage", "stock.view"], modules: {} } as unknown as Session });
});
afterEach(() => { cleanup(); useAuthStore.setState({ session: null }); });

describe("A purchase order or goods receipt the API will not give", () => {
  it("says why on the order page, with the way back, in place of the spinner", async () => {
    serve({ "/purchase_orders/x1": new ApiError("branch.not_allowed", "This purchase order belongs to a branch you do not work at", 403) });
    show(<PurchaseOrderPage />);
    expect(await screen.findByText("This purchase order belongs to a branch you do not work at")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to purchase orders" })).toHaveAttribute("href", "/admin/purchasing/purchase-orders");
    expect(screen.queryByText("Loading")).not.toBeInTheDocument();
    // A refusal does not change when asked again.
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });

  it("says why on the receipt page, with the way back, in place of the spinner", async () => {
    serve({ "/goods_receipts/x1": new ApiError("branch.not_allowed", "This goods receipt belongs to a branch you do not work at", 403) });
    show(<GoodsReceiptPage />);
    expect(await screen.findByText("This goods receipt belongs to a branch you do not work at")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to goods received" })).toHaveAttribute("href", "/admin/purchasing/goods-received");
    expect(screen.queryByText("Loading")).not.toBeInTheDocument();
  });

  it("says a record that does not exist was not found, and offers another try when the server could not be reached", async () => {
    serve({ "/purchase_orders/x1": new ApiError("not_found", "Not found", 404) });
    show(<PurchaseOrderPage />);
    expect(await screen.findByText(/This purchase order was not found/)).toBeInTheDocument();
    cleanup();

    serve({ "/goods_receipts/x1": new ApiError("network", "Could not reach the server", 0) });
    show(<GoodsReceiptPage />);
    expect(await screen.findByText("Could not reach the server")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("still shows a record the API gives", async () => {
    const receipt: GoodsReceipt = { id: "x1", number: 3, label: "GRN-3", status: "posted", branch_id: "b1", supplier_id: "s1", supplier_name: "Metro", purchase_order_id: null, stock_document_id: null, stock_section_id: null,
      invoice_ref: null, received_on: "2026-12-21", business_day: "2026-12-21", total_minor: 200000, note: null, cancelled_at: null, created_at: "2026-12-21T08:00:00Z", line_count: 0, lines: [] };
    serve({ "/goods_receipts/x1": receipt });
    show(<GoodsReceiptPage />);
    expect(await screen.findByRole("heading", { name: "GRN-3" })).toBeInTheDocument();
  });
});

// An order received and then returned in full on a credit note owes nothing, with nothing paid: the API calls it
// Unpaid, and the page offered "Pay Rs 0".
describe("The Pay button on the order page", () => {
  it("is not offered when nothing is due on the order", async () => {
    serve({ "/purchase_orders/x1": order({ payable_minor: 0, due_minor: 0 }) });
    show(<PurchaseOrderPage />);
    expect(await screen.findByRole("heading", { name: "PO-7" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Pay / })).not.toBeInTheDocument();
  });

  it("is offered with the amount while something is due", async () => {
    serve({ "/purchase_orders/x1": order({ payable_minor: 720000, paid_minor: 520000, due_minor: 200000, payment_status: "partial" }) });
    show(<PurchaseOrderPage />);
    expect(await screen.findByRole("button", { name: /^Pay .*2,000/ })).toBeInTheDocument();
  });
});
