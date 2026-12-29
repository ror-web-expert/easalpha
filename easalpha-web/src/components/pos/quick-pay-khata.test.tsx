import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalOrder } from "@/lib/db";
import type { Customer, PaymentMethod } from "@/lib/types";

// 29 Dec 2026 review (ledger-screens-7): Quick Pay took a khata payment offline whatever the customer's saved limit
// (the payment page refuses it, docs/FLOWS.md 7.3), and listed Khata with the Customer Accounts module switched off.
const h = vi.hoisted(() => ({ pay: vi.fn(), methods: [] as PaymentMethod[], settings: {} as Record<string, unknown> }));
h.methods.push(
  { id: "m-cash", code: "cash", name: "Cash", kind: "cash", payment_account_id: null, active: true, works_offline: true, needs_reference: false, sort_order: 1 },
  { id: "m-card", code: "card", name: "Card", kind: "card", payment_account_id: null, active: true, works_offline: false, needs_reference: false, sort_order: 2 },
  { id: "m-khata", code: "khata", name: "Khata", kind: "khata", payment_account_id: null, active: true, works_offline: true, needs_reference: false, sort_order: 6 },
);
vi.mock("@/store/catalog", () => {
  const state = { paymentMethods: h.methods, shift: { id: "s1" }, catalog: { business: { currency: "PKR", get settings() { return h.settings; } }, products: [], categories: [], deals: [] } };
  return { useCatalogStore: Object.assign((sel: (s: typeof state) => unknown) => sel(state), { getState: () => state }) };
});
vi.mock("@/store/device", () => {
  const state = { device: { id: "d1" }, session: { permissions: [] } };
  return { useDeviceStore: Object.assign((sel: (s: typeof state) => unknown) => sel(state), { getState: () => state }), usePosCan: () => () => true };
});
vi.mock("@/components/approval", () => ({ useApproval: () => ({ run: (fn: (pin?: string) => Promise<unknown>) => fn(undefined), dialog: null }) }));
vi.mock("@/lib/pos-actions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/pos-actions")>()),
  payOrder: (...a: unknown[]) => h.pay(...a),
  fetchFullOrder: async () => null,
  completeOrder: vi.fn(),
}));
import { QuickPay, quickPayTiles } from "./quick-pay";
import { toCachedCustomer } from "@/lib/offline-customers";
import { useCustomerStore } from "@/store/customers";
import { useSyncStore } from "@/store/sync";

const order = {
  id: "o-1", label: "#42", status: "preparing", order_type: "takeaway", payment_status: "unpaid", total_minor: 200000, paid_minor: 0, created_at: "2026-12-22T10:00:00Z", business_day: "2026-12-22", payments: [],
  customer_id: "c1", customer_name: "Sadia Akhtar", customer_phone: null,
  lines: [{ key: "a", id: "i-a", name: "Chicken karahi", quantity: 1, unit_price_minor: 200000, modifiers: [], tax_rate: 0, tax_inclusive: false, status: "sent", sent: true }],
} as unknown as LocalOrder;
const sadia = (over: Partial<Customer> = {}) => ({ id: "c1", name: "Sadia Akhtar", phone: null, khata_no: "12", status: "active", is_walk_in: false, balance_minor: 490_000, credit_limit_minor: 500_000, orders_count: 9, last_order_at: null, ...over }) as Customer;

function save(list: Customer[]) {
  const rows = list.map(toCachedCustomer);
  useCustomerStore.setState({ list: rows, byId: new Map(rows.map((c) => [c.id, c])), loaded: true });
}
const pickKhata = () => { fireEvent.click(screen.getByRole("button", { name: /More/ })); fireEvent.click(screen.getByRole("button", { name: /Khata/ })); };
const payButton = () => screen.getByRole("button", { name: /Paid \+ Complete/ });

beforeEach(() => {
  h.settings = { "modules.customer_accounts": true };
  useSyncStore.setState({ status: "online" } as never);
  h.pay.mockReset().mockResolvedValue({ receipt: { order: { id: "o-1" }, totals: {} }, change_minor: 0, offline: true, local: { ...order, status: "paid", paid_minor: 200000 }, cart: {} });
  localStorage.removeItem("easalpha.quickpay.uses");
  save([]);
});
afterEach(() => { cleanup(); });

describe("quickPayTiles and the Customer Accounts module", () => {
  it("leaves Khata out when the module is off, and keeps it under More when it is on", () => {
    expect(quickPayTiles(h.methods, {}, false).more.map((m) => m.code)).toEqual([]);
    expect(quickPayTiles(h.methods, {}, true).more.map((m) => m.code)).toEqual(["khata"]);
  });
});

describe("QuickPay on khata", () => {
  it("does not offer Khata while customer accounts are switched off", () => {
    h.settings = {};
    render(<QuickPay order={order} onClose={() => {}} onDone={() => {}} />);
    expect(screen.queryByRole("button", { name: /More/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Khata/ })).toBeNull();
  });

  it("offline, refuses a sale that passes the customer's saved limit and says why", async () => {
    save([sadia()]); // owes Rs 4,900 against a limit of Rs 5,000; the bill is Rs 2,000
    useSyncStore.setState({ status: "offline" } as never);
    render(<QuickPay order={order} onClose={() => {}} onDone={() => {}} />);
    pickKhata();
    expect(screen.getByText(/owes Rs 4,900 · limit Rs 5,000/)).toBeInTheDocument();
    expect(screen.getByText(/passes the limit of Rs 5,000 by Rs 1,900/)).toBeInTheDocument();
    expect(screen.getByText(/With no internet the till cannot put this on account/)).toBeInTheDocument();
    expect(payButton()).toBeDisabled();
    expect(screen.getByRole("button", { name: "Mark as Paid" })).toBeDisabled();
    await act(async () => { fireEvent.keyDown(screen.getByTestId("quick-pay"), { key: "Enter" }); });
    expect(h.pay).not.toHaveBeenCalled();
  });

  it("offline, refuses khata for a customer who may not buy on account at all", () => {
    save([sadia({ balance_minor: 0, credit_limit_minor: 0 })]);
    useSyncStore.setState({ status: "offline" } as never);
    render(<QuickPay order={order} onClose={() => {}} onDone={() => {}} />);
    pickKhata();
    expect(screen.getByText(/Khata is not allowed for this customer/)).toBeInTheDocument();
    expect(payButton()).toBeDisabled();
  });

  it("offline, takes a sale inside the limit", async () => {
    save([sadia({ balance_minor: 100_000 })]);
    useSyncStore.setState({ status: "offline" } as never);
    const onDone = vi.fn();
    render(<QuickPay order={order} onClose={() => {}} onDone={onDone} />);
    pickKhata();
    expect(screen.getByText(/owes Rs 1,000 · limit Rs 5,000/)).toBeInTheDocument();
    expect(payButton()).toBeEnabled();
    await act(async () => { fireEvent.click(payButton()); });
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(h.pay.mock.calls[0][1]).toEqual([{ method_code: "khata", amount_minor: 200000, tendered_minor: undefined, reference: undefined }]);
  });

  it("online, warns and leaves the decision to the server, which has the live balance", () => {
    save([sadia()]);
    render(<QuickPay order={order} onClose={() => {}} onDone={() => {}} />);
    pickKhata();
    expect(screen.getByText(/The till will refuse it/)).toBeInTheDocument();
    expect(payButton()).toBeEnabled();
  });
});
