import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalOrder } from "@/lib/db";
import type { PaymentMethod } from "@/lib/types";

// The Quick Pay popup (C of the canteen speed work, 22 Dec 2026): exact cash on Enter, change live, one charge however
// many taps, and the queued payment offline.
const h = vi.hoisted(() => ({
  pay: vi.fn(), complete: vi.fn(),
  lacks: [] as string[],
  methods: [] as PaymentMethod[],
}));
const methods: PaymentMethod[] = h.methods;
h.methods.push(
  { id: "m-cash", code: "cash", name: "Cash", kind: "cash", payment_account_id: null, active: true, works_offline: true, needs_reference: false, sort_order: 1 },
  { id: "m-card", code: "card", name: "Card", kind: "card", payment_account_id: null, active: true, works_offline: false, needs_reference: false, sort_order: 2 },
  { id: "m-ep", code: "easypaisa", name: "EasyPaisa", kind: "wallet", payment_account_id: null, active: true, works_offline: false, needs_reference: true, sort_order: 3 },
  { id: "m-jc", code: "jazzcash", name: "JazzCash", kind: "wallet", payment_account_id: null, active: true, works_offline: false, needs_reference: true, sort_order: 4 },
  { id: "m-bank", code: "bank", name: "Bank transfer", kind: "bank", payment_account_id: null, active: true, works_offline: false, needs_reference: true, sort_order: 5 },
  { id: "m-khata", code: "khata", name: "Khata", kind: "khata", payment_account_id: null, active: true, works_offline: true, needs_reference: false, sort_order: 6 },
);
vi.mock("@/store/catalog", () => {
  const state = { paymentMethods: h.methods, shift: { id: "s1" }, catalog: { business: { currency: "PKR", settings: {} }, products: [{ id: "p-z", discount_value: "10", discount_type: "percent" }], categories: [], deals: [] } };
  return { useCatalogStore: Object.assign((sel: (s: typeof state) => unknown) => sel(state), { getState: () => state }) };
});
vi.mock("@/store/device", () => {
  const state = { device: { id: "d1" }, session: { permissions: [] } };
  return { useDeviceStore: Object.assign((sel: (s: typeof state) => unknown) => sel(state), { getState: () => state }), usePosCan: () => (...codes: string[]) => codes.some((c) => !h.lacks.includes(c)) };
});
vi.mock("@/components/approval", () => ({ useApproval: () => ({ run: (fn: (pin?: string) => Promise<unknown>) => fn(undefined), dialog: null }) }));
vi.mock("@/lib/pos-actions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/pos-actions")>()),
  payOrder: (...a: unknown[]) => h.pay(...a),
  fetchFullOrder: async () => null,
  completeOrder: (...a: unknown[]) => h.complete(...a),
}));
import { QuickPay, quickPayTiles } from "./quick-pay";
import { useSyncStore } from "@/store/sync";

const order = {
  id: "o-1", label: "#42", status: "preparing", order_type: "dine_in", payment_status: "unpaid", total_minor: 143000, paid_minor: 0, created_at: "2026-12-22T10:00:00Z", business_day: "2026-12-22", payments: [], table_code: "5",
  lines: [{ key: "a", id: "i-a", name: "Chicken karahi", quantity: 1, unit_price_minor: 118000, modifiers: [], tax_rate: 0, tax_inclusive: false, status: "sent", sent: true }, { key: "b", id: "i-b", name: "Naan", quantity: 1, unit_price_minor: 25000, modifiers: [], tax_rate: 0, tax_inclusive: false, status: "sent", sent: true }],
} as unknown as LocalOrder;
const receipt = { order: { id: "o-1", label: "#42" }, totals: { total_minor: 143000 } };

beforeEach(() => {
  useSyncStore.setState({ status: "online" } as never); h.lacks = [];
  h.pay.mockReset().mockImplementation(async (_c, payments: { tendered_minor?: number; amount_minor: number }[]) => ({ receipt, change_minor: Math.max(0, (payments[0].tendered_minor ?? payments[0].amount_minor) - 143000), offline: false, local: { ...order, status: "paid", paid_minor: 143000 }, cart: {} }));
  h.complete.mockReset().mockResolvedValue({ local: { ...order, status: "closed", paid_minor: 143000 } });
  localStorage.removeItem("easalpha.quickpay.uses");
});

describe("quickPayTiles", () => {
  it("puts Cash first, then Card, EasyPaisa and JazzCash by use, and the rest under More", () => {
    const { tiles, more } = quickPayTiles(methods, { jazzcash: 5, card: 1 });
    expect(tiles.map((m) => m.code)).toEqual(["cash", "jazzcash", "card", "easypaisa"]);
    expect(more.map((m) => m.code)).toEqual(["bank", "khata"]);
  });
});

describe("QuickPay", () => {
  it("shows the amount due, the item lines, Cash preselected and the smart quick amounts", async () => {
    render(<QuickPay order={order} onClose={() => {}} onDone={() => {}} />);
    expect(screen.getByTestId("quick-pay-due")).toHaveTextContent("Rs 1,430");
    expect(screen.getByText(/Chicken karahi/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Cash/, pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Card/, pressed: false })).toBeInTheDocument();
    const amounts = screen.getByTestId("quick-pay-amounts");
    expect(amounts).toHaveTextContent("Exact");
    for (const t of ["1,440", "1,450", "1,500", "2,000"]) expect(amounts).toHaveTextContent(t);
  });

  // 31 Dec 2026: an order read back from the server has no product discounts on its lines, and Quick Pay asked for the
  // price before the discount.
  it("asks for the discounted amount of an order whose product has a discount", () => {
    const line = { key: "z", id: "i-z", product_id: "p-z", name: "Zinger", quantity: 1, unit_price_minor: 45000, modifiers: [], tax_rate: 16, tax_inclusive: false, status: "sent", sent: true };
    const discounted = { ...order, lines: [line], order_discounts: [], discount_minor: 4500, total_minor: 47000 } as unknown as LocalOrder;
    render(<QuickPay order={discounted} onClose={() => {}} onDone={() => {}} />);
    expect(screen.getByTestId("quick-pay-due")).toHaveTextContent("Rs 470"); // 450 less 10%, plus 16%, to the rupee
  });

  it("shows the change live as a quick amount is picked", async () => {
    render(<QuickPay order={order} onClose={() => {}} onDone={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /2,000/ }));
    expect(screen.getByTestId("quick-pay-change")).toHaveTextContent("Rs 570");
  });

  it("Enter with an empty cash box pays exact cash and completes the order, once however many times", async () => {
    const onDone = vi.fn();
    render(<QuickPay order={order} onClose={() => {}} onDone={onDone} />);
    const box = screen.getByTestId("quick-pay");
    await act(async () => { fireEvent.keyDown(box, { key: "Enter" }); fireEvent.keyDown(box, { key: "Enter" }); });
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(h.pay).toHaveBeenCalledTimes(1);
    expect(h.pay.mock.calls[0][1]).toEqual([{ method_code: "cash", amount_minor: 143000, tendered_minor: 143000, reference: undefined }]);
    expect(h.complete).not.toHaveBeenCalled(); // the payment already settled it
    expect(onDone.mock.calls[0][0]).toMatchObject({ change_minor: 0, completed: true, offline: false });
  });

  it("'Mark as Paid' pays without asking the server to close the order; a full payment settles it anyway", async () => {
    const onDone = vi.fn();
    render(<QuickPay order={order} onClose={() => {}} onDone={onDone} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Mark as Paid" })); });
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(h.complete).not.toHaveBeenCalled();
    expect(onDone.mock.calls[0][0]).toMatchObject({ completed: true });
  });

  it("'Paid + Complete' closes an order the payment left open", async () => {
    h.pay.mockResolvedValue({ receipt, change_minor: 0, offline: false, local: { ...order, status: "preparing", paid_minor: 143000 }, cart: {} });
    const onDone = vi.fn();
    render(<QuickPay order={order} onClose={() => {}} onDone={onDone} />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Paid \+ Complete/ })); });
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(h.complete).toHaveBeenCalledWith("o-1");
    expect(onDone.mock.calls[0][0]).toMatchObject({ completed: true });
  });

  it("blocks a second tap while the first payment is in flight", async () => {
    let finish!: () => void;
    h.pay.mockImplementation(() => new Promise((r) => { finish = () => r({ receipt, change_minor: 0, offline: false, local: { ...order, status: "paid", paid_minor: 143000 }, cart: {} }); }));
    const onDone = vi.fn();
    render(<QuickPay order={order} onClose={() => {}} onDone={onDone} />);
    const btn = screen.getByRole("button", { name: /Paid \+ Complete/ });
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(btn).toBeDisabled();
    await act(async () => { finish(); });
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(h.pay).toHaveBeenCalledTimes(1);
  });

  it("offline, the cash payment is queued on the till and the order is not completed here; card is not offered", async () => {
    useSyncStore.setState({ status: "offline" } as never);
    h.pay.mockResolvedValue({ receipt, change_minor: 0, offline: true, local: { ...order, status: "preparing", paid_minor: 143000, local_only: false }, cart: {} });
    const onDone = vi.fn();
    render(<QuickPay order={order} onClose={() => {}} onDone={onDone} />);
    expect(screen.getByRole("button", { name: /Card/ })).toBeDisabled();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Paid \+ Complete/ })); });
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(h.complete).not.toHaveBeenCalled();
    expect(onDone.mock.calls[0][0]).toMatchObject({ offline: true, completed: false });
  });

  it("charges the row's total when the till holds no lines for the order", async () => {
    render(<QuickPay order={{ ...order, lines: [], item_count: 2 } as LocalOrder} onClose={() => {}} onDone={() => {}} />);
    expect(screen.getByTestId("quick-pay-due")).toHaveTextContent("Rs 1,430");
    expect(screen.getByRole("button", { name: /Paid \+ Complete/ })).toBeEnabled();
  });

  it("refuses a cash amount below the bill, and says so", async () => {
    render(<QuickPay order={order} onClose={() => {}} onDone={() => {}} />);
    fireEvent.change(screen.getByLabelText(/Cash received/), { target: { value: "1000" } });
    expect(screen.getByRole("button", { name: /Paid \+ Complete/ })).toBeDisabled();
    expect(screen.getByText(/Less than the amount due/)).toBeInTheDocument();
  });
});
