import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { PaymentMethod } from "@/lib/types";
import type { Cart } from "@/store/cart";
import type { CartLine } from "@/lib/pricing";

// 29 Dec 2026 review (ledger-screens-1): the payment screen fetched the account only when the cart's customer had no
// balance. A customer with a balance but no known limit (a pick from the recent list as it was stored before, with
// nothing saved on the till) showed no limit and got no over-limit warning; the account is fetched for them too.

const h = vi.hoisted(() => ({ state: {} as Record<string, unknown>, api: vi.fn() }));
vi.mock("@/store/catalog", () => ({ useCatalogStore: Object.assign((sel: (s: Record<string, unknown>) => unknown) => sel(h.state), { getState: () => h.state }) }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api: (...a: unknown[]) => h.api(...a) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

import { PaymentDialog } from "./payment-dialog";
import { useSyncStore } from "@/store/sync";

const method = (code: string, kind: string, name: string, sort_order: number): PaymentMethod =>
  ({ id: `m-${code}`, code, name, kind, payment_account_id: null, active: true, works_offline: true, needs_reference: false, sort_order });
const line = (name: string, price: number): CartLine => ({ key: name, id: name, name, unit_price_minor: price, quantity: 1, modifiers: [], tax_rate: 0, tax_inclusive: false });
const order = (over: Partial<Cart> = {}): Cart => ({
  id: "o-1", saved: true, local_only: false, status: "placed", order_type: "takeaway", lines: [line("Karahi", 125600)], customer: null, table_id: null, table_code: null,
  guest_name: "", covers: null, notes: "", is_staff_meal: false, staff_meal_reason: "", label: "#7", client_created_at: "2026-10-13T10:00:00Z", ...over,
});

beforeEach(() => {
  h.api.mockReset();
  useSyncStore.setState({ status: "online" });
  h.state = {
    catalog: { business: { currency: "PKR", settings: { "modules.customer_accounts": true } }, tax_rates: [] },
    paymentMethods: [method("cash", "cash", "Cash", 0), method("khata", "khata", "Khata (account)", 1)],
  };
});

describe("PaymentDialog khata line for a customer whose limit the till does not know", () => {
  it("fetches the account, so the limit and the warning can show", async () => {
    h.api.mockResolvedValue({ id: "c-1", name: "Sadia Akhtar", phone: null, balance_minor: 450000, credit_limit_minor: 500000 });
    const onCustomer = vi.fn();
    const cart = order({ customer: { id: "c-1", name: "Sadia Akhtar", phone: null, balance_minor: 0 } }); // no credit_limit_minor: not known
    const { rerender } = render(<PaymentDialog open onClose={() => {}} cart={cart} onPay={vi.fn()} busy={false} onCustomer={onCustomer} />);
    fireEvent.click(screen.getByRole("button", { name: "Khata (account)" }));
    await waitFor(() => expect(onCustomer).toHaveBeenCalledWith(expect.objectContaining({ id: "c-1", balance_minor: 450000, credit_limit_minor: 500000 })));
    expect(h.api).toHaveBeenCalledWith("/customers/c-1", { auth: "pos" });
    rerender(<PaymentDialog open onClose={() => {}} cart={{ ...cart, customer: onCustomer.mock.calls[0][0] }} onPay={vi.fn()} busy={false} onCustomer={onCustomer} />);
    expect(screen.getByText(/owes Rs 4,500 · limit Rs 5,000/)).toBeInTheDocument();
    expect(screen.getByText(/passes the limit of Rs 5,000 by Rs 756/)).toBeInTheDocument();
    expect(h.api).toHaveBeenCalledTimes(1);
  });

  it("asks nothing when both figures are on the cart, a limit of none included", async () => {
    const onCustomer = vi.fn();
    render(<PaymentDialog open onClose={() => {}} cart={order({ customer: { id: "c-1", name: "Sadia Akhtar", phone: null, balance_minor: 0, credit_limit_minor: null } })} onPay={vi.fn()} busy={false} onCustomer={onCustomer} />);
    fireEvent.click(screen.getByRole("button", { name: "Khata (account)" }));
    expect(screen.getByText(/owes nothing · no limit/)).toBeInTheDocument();
    expect(h.api).not.toHaveBeenCalled();
  });
});
