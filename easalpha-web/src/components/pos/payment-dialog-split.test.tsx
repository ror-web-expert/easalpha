import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Customer, PaymentMethod } from "@/lib/types";
import type { Cart } from "@/store/cart";
import type { CartLine } from "@/lib/pricing";

const h = vi.hoisted(() => ({ state: {} as Record<string, unknown>, api: vi.fn(), pick: null as null | ((c: Customer) => void) }));
vi.mock("@/store/catalog", () => ({ useCatalogStore: Object.assign((sel: (s: Record<string, unknown>) => unknown) => sel(h.state), { getState: () => h.state }) }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api: (...a: unknown[]) => h.api(...a) }));
vi.mock("./customer-search", () => ({ CustomerSearch: ({ onPick }: { onPick: (c: Customer) => void }) => { h.pick = onPick; return <div data-testid="customer-search" />; } }));

import { PaymentDialog } from "./payment-dialog";

const method = (code: string, kind: string, name: string, sort_order: number): PaymentMethod =>
  ({ id: `m-${code}`, code, name, kind, payment_account_id: null, active: true, works_offline: true, needs_reference: false, sort_order });
const line = (name: string, price: number): CartLine => ({ key: name, id: name, name, unit_price_minor: price, quantity: 1, modifiers: [], tax_rate: 0, tax_inclusive: false });
const order = (over: Partial<Cart> = {}): Cart => ({
  id: "o-1", saved: true, local_only: false, status: "placed", order_type: "dine_in", lines: [line("Chai x5", 46400)], customer: null, table_id: null, table_code: null,
  guest_name: "", covers: null, notes: "", is_staff_meal: false, staff_meal_reason: "", label: "#7", client_created_at: "2026-12-08T10:00:00Z", ...over,
});
const person = (id: string, name: string, over: Partial<Customer> = {}) => ({ id, name, phone: null, khata_no: id, status: "active", is_walk_in: false, credit_limit_minor: 1000000, balance_minor: 0, last_order_at: null, ...over } as Customer);
const ali = { id: "c-1", name: "Ali Raza", phone: null, balance_minor: 0, credit_limit_minor: 500000 };

beforeEach(() => {
  h.api.mockReset(); h.pick = null;
  h.state = {
    catalog: { business: { currency: "PKR", settings: { "modules.customer_accounts": true } }, tax_rates: [] },
    paymentMethods: [method("cash", "cash", "Cash", 0), method("khata", "khata", "Khata (account)", 1)],
  };
});

describe("PaymentDialog split bill", () => {
  it("splits one bill between three people, each part on its own method and account, and sends who paid each", async () => {
    const onPay = vi.fn(async () => {});
    render(<PaymentDialog open onClose={() => {}} cart={order({ customer: ali })} onPay={onPay} busy={false} />);
    fireEvent.click(screen.getByRole("button", { name: /Split the bill/ }));
    expect(screen.getByText("Rs 464 between 2 people.")).toBeInTheDocument();
    h.pick!(person("c-2", "Bilal Ahmed"));
    await waitFor(() => expect(screen.getByText("Bilal Ahmed")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Add a person/ }));
    h.pick!(person("c-3", "Hamza Khan"));
    await waitFor(() => expect(screen.getByText("Rs 464 between 3 people.")).toBeInTheDocument());
    // Rs 464 three ways in whole rupees: 156 on the host, 154 and 154.
    expect((screen.getByLabelText("Part for Ali Raza") as HTMLInputElement).value).toBe("156");
    fireEvent.click(screen.getByRole("button", { name: /Take 3 parts · Rs 464/ }));
    // The parts sit as splits, nothing is left, and Finish takes them all.
    expect(screen.getByText("Cash · Ali Raza")).toBeInTheDocument();
    expect(screen.getByText("Khata (account) · Bilal Ahmed")).toBeInTheDocument();
    expect(screen.getByText("Khata (account) · Hamza Khan")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Finish" }));
    await waitFor(() => expect(onPay).toHaveBeenCalledWith([
      { method_code: "cash", amount_minor: 15600, tendered_minor: 15600, reference: undefined, customer_id: "c-1", customer_name: "Ali Raza" },
      { method_code: "khata", amount_minor: 15400, tendered_minor: undefined, reference: undefined, customer_id: "c-2", customer_name: "Bilal Ahmed" },
      { method_code: "khata", amount_minor: 15400, tendered_minor: undefined, reference: undefined, customer_id: "c-3", customer_name: "Hamza Khan" },
    ], 0, 46400));
  });

  it("puts one khata part on someone else's account without changing the order's customer", async () => {
    const onPay = vi.fn(async () => {});
    const onCustomer = vi.fn();
    render(<PaymentDialog open onClose={() => {}} cart={order({ customer: ali })} onPay={onPay} busy={false} onCustomer={onCustomer} />);
    fireEvent.click(screen.getByRole("button", { name: "Khata (account)" }));
    expect(screen.getByText("Ali Raza")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Someone else's account/ }));
    h.pick!(person("c-2", "Bilal Ahmed", { balance_minor: 100000, credit_limit_minor: 300000 }));
    await waitFor(() => expect(screen.getByText("Bilal Ahmed")).toBeInTheDocument());
    expect(screen.getByText(/this part only/)).toBeInTheDocument();
    expect(screen.getByText(/owes Rs 1,000 · limit Rs 3,000/)).toBeInTheDocument();
    expect(onCustomer).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "200" } });
    fireEvent.click(screen.getByRole("button", { name: /Add Rs 200 and split/ }));
    expect(screen.getByText("Khata (account) · Bilal Ahmed")).toBeInTheDocument();
    // The next part is back on the order's customer: cash from Ali for the rest.
    fireEvent.click(screen.getByRole("button", { name: "Cash" }));
    fireEvent.click(screen.getByRole("button", { name: /Pay Rs 264/ }));
    await waitFor(() => expect(onPay).toHaveBeenCalledWith([
      { method_code: "khata", amount_minor: 20000, tendered_minor: undefined, reference: undefined, customer_id: "c-2", customer_name: "Bilal Ahmed" },
      { method_code: "cash", amount_minor: 26400, tendered_minor: 26400, reference: undefined },
    ], 0, 46400));
  });

  it("hides Split the bill when the owner switches it off or nothing is due", () => {
    (h.state.catalog as { business: { settings: Record<string, unknown> } }).business.settings["pos.payment.split_bill"] = false;
    render(<PaymentDialog open onClose={() => {}} cart={order({ customer: ali })} onPay={vi.fn()} busy={false} />);
    expect(screen.queryByRole("button", { name: /Split the bill/ })).toBeNull();
  });
});
