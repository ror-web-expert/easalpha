import { forwardRef } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Product } from "@/lib/types";

// The sell screen with its heavy children stubbed: what matters here is the paused flag it hands the barcode scanner.
const h = vi.hoisted(() => ({
  paused: [] as boolean[],
  hold: (() => Promise.resolve({})) as () => Promise<unknown>,
  approvalOpen: false,
  /** The labels the screen gave the manager PIN dialog. */
  labels: [] as (string | undefined)[],
  /** Permission codes the signed-in cashier lacks. */
  lacks: [] as string[],
  /** The PIN a manager types when the approval dialog opens; null cancels it. */
  managerPin: null as string | null,
  router: { replace: () => {}, push: vi.fn() },
  params: new URLSearchParams(),
  catalog: { business: { name: "Cafe", currency: "PKR", settings: {} as Record<string, unknown> }, branch: null, products: [], modifier_groups: [], deals: [], tax_rates: [], quick_add_items: [] },
  /** The till's staff list (sync pull): the waiter picker reads the active order takers from it. */
  staff: [{ id: "w-1", name: "Usman", role: "Waiter", status: "active", staff_type: "order_taker", all_branches: true }],
  session: { user: { name: "Ayesha" }, permissions: ["orders.create", "payments.take"], membership: { id: "m-1", staff_type: "cashier" } },
  /** A printer the till reaches, and the jobs sent to it (lib/print stubbed below). */
  printer: false,
  /** The printer refuses the job (paper out). */
  printFail: false,
  jobs: [] as { role: string; lines: { text?: string }[] }[],
  /** What the simple till's confirmation page was given. */
  confirmed: null as null | { slip: { items: { quantity: number; name: string }[]; addon?: boolean; totalItems?: number } },
  /** The till scanner's match callback, to scan a code in a test. */
  onMatch: null as null | ((m: { product: Product; variant: unknown; quantity: number; labelPriceMinor: number | null }) => boolean),
}));
const product = (id: string, over: Partial<Product> = {}) => ({ id, name: id, base_price_minor: 10000, variants: [], modifier_group_ids: [], prices: [], station_id: null, active: true, archived_at: null, ...over }) as unknown as Product;
const tea = product("Tea");
const pizza = product("Pizza", { variants: [{ id: "v-1", name: "Small", price_minor: 90000 }] as Product["variants"] });

vi.mock("next/navigation", () => ({ useRouter: () => h.router, useSearchParams: () => h.params }));
vi.mock("@/store/catalog", () => {
  const state = { catalog: h.catalog, tables: [], refreshTables: () => {}, refresh: async () => {}, paymentMethods: [] };
  return { useCatalogStore: Object.assign((sel: (s: typeof state) => unknown) => sel(state), { getState: () => state }) };
});
vi.mock("@/store/staff", () => {
  const state = { staff: h.staff, recent: [], loaded: true, load: async () => {}, apply: async () => {}, refresh: async () => {}, remember: async () => {} };
  return { useStaffStore: Object.assign((sel: (s: typeof state) => unknown) => sel(state), { getState: () => state }) };
});
vi.mock("@/store/device", () => {
  const state = { session: h.session };
  return { useDeviceStore: Object.assign((sel: (s: typeof state) => unknown) => sel(state), { getState: () => state }), usePosCan: () => (...codes: string[]) => codes.some((c) => !h.lacks.includes(c)) };
});
vi.mock("@/components/pos/scanner", () => ({
  useTillScanner: (o: { paused?: boolean; onMatch: typeof h.onMatch }) => { h.paused.push(!!o.paused); h.onMatch = o.onMatch; return { lookupTyped: () => false, cameraButton: null, dialogs: null }; },
}));
vi.mock("@/components/pos/shell", () => ({ PosShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/pos/item-grid", () => ({
  ItemGrid: forwardRef<HTMLInputElement, { onProduct: (p: Product) => void }>(function ItemGrid({ onProduct }, ref) {
    return <div><input ref={ref} aria-label="Search" /><button onClick={() => onProduct(tea)}>Add tea</button><button onClick={() => onProduct(pizza)}>Add pizza</button></div>;
  }),
}));
vi.mock("@/components/pos/quick-add-bar", () => ({ QuickAddBar: () => null }));
vi.mock("@/components/pos/modifier-sheet", () => ({
  ModifierSheet: ({ product: p, onClose, editing, onAdd, openedByScan }: { product: Product | null; onClose: () => void; editing: { key: string } | null; onAdd: (l: object) => void; openedByScan?: boolean }) => {
    if (!p) return null;
    const line: Record<string, unknown> = { ...editing };
    delete line.key;
    return (
      <div data-testid="sheet" data-by-scan={String(!!openedByScan)}>
        <button onClick={onClose}>Close sheet</button>
        {editing ? <><button onClick={() => onAdd({ ...line, unit_price_minor: 99999, tax_rate: 16, tax_inclusive: true, name: "Pizza (Small) at the menu's price" })}>Tap its size again</button><button onClick={() => onAdd({ ...line, variant_id: "v-2", name: "Pizza (Large)", unit_price_minor: 150000 })}>Make it large</button><button onClick={() => onAdd({ ...line, quantity: 2, notes: "Extra hot" })}>Make it two</button><button onClick={() => onAdd({ ...line, variant_id: "v-1", name: "Pizza (Small)", unit_price_minor: 90000 })}>Make it small</button></> : null}
      </div>
    );
  },
}));
vi.mock("@/components/pos/dialogs", () => ({
  CustomerDialog: ({ open, onClose }: { open: boolean; onClose: () => void }) => (open ? <button onClick={onClose}>Close customer</button> : null),
  OpenItemDialog: () => null, PriceOverrideDialog: () => null, TablePicker: () => null, ReasonDialog: () => null,
  WaiterPicker: ({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (w: { id: string; name: string; role: string | null } | null) => void }) => (open ? <button onClick={() => { onPick({ id: "w-1", name: "Usman", role: "Waiter" }); onClose(); }}>Pick Usman</button> : null),
  StaffMealDialog: ({ open, onConfirm }: { open: boolean; onConfirm: (reason: string) => void }) => (open ? <button onClick={() => onConfirm("Rider")}>Confirm staff meal</button> : null),
}));
vi.mock("@/components/pos/payment-dialog", () => ({
  PaymentDialog: ({ open, onPay, onUnpaid, unpaidLabel, onCharges }: { open: boolean; onPay: (p: unknown[], tip: number, due: number) => Promise<void>; onUnpaid?: () => void; unpaidLabel?: string; onCharges?: (f: object) => Promise<void> }) => (open ? (
    <div>
      <button onClick={() => void onPay([{ method_code: "cash", amount_minor: 10000, tendered_minor: 10000 }], 0, 10000)}>Pay now</button>
      {onCharges ? <button onClick={() => void onCharges({ service_charge_percent: 0 })}>No service charge</button> : null}
      {onUnpaid ? <button onClick={onUnpaid}>{unpaidLabel}, pay later</button> : null}
    </div>
  ) : null),
}));
vi.mock("@/components/pos/simple-sell", () => ({
  SimpleSell: forwardRef<HTMLInputElement, { onProduct: (p: Product) => void; onPay: () => void; onPayNow: () => void; onClear: () => void; onWaiter: () => void; covered?: boolean; children: React.ReactNode }>(function SimpleSell({ onProduct, onPay, onPayNow, onClear, onWaiter, covered, children }, ref) {
    return <div><div data-testid="menu" data-covered={String(!!covered)}><input ref={ref} aria-label="Search" /><button onClick={() => onProduct(tea)}>Add tea</button><button onClick={() => void onPay()}>Place Order</button><button onClick={() => void onPayNow()}>Pay</button><button onClick={onClear}>Clear the cart</button><button onClick={onWaiter}>Waiter</button></div>{children}</div>;
  }),
}));
vi.mock("@/components/pos/simple-confirmed", () => ({
  SimpleConfirmed: ({ info }: { info: { label: string | null; payment: { label: string } } }) => { h.confirmed = info as never; return <div>Confirmed {info.label} · {info.payment.label}</div>; },
}));
vi.mock("@/lib/print", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/print")>()),
  hasPrinter: () => h.printer,
  printJob: async (job: { role: string; lines: { text?: string }[] }) => { h.jobs.push(job); return h.printFail ? { ok: false, via: "desktop", error: "Paper out" } : { ok: true, via: "desktop" }; },
}));
vi.mock("@/components/pos/receipt-dialog", () => ({ ReceiptDialog: ({ receipt }: { receipt: unknown }) => (receipt ? <div>Receipt on screen</div> : null) }));
// Like the real dialog: a refusal a PIN can lift is retried with the manager's PIN, or cancelled when none is typed.
vi.mock("@/components/approval", async () => {
  const { ApiError: Err, needsApproval } = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  const run = async (fn: (pin?: string) => Promise<unknown>, label?: string) => {
    h.labels.push(label);
    try { return await fn(); } catch (e) {
      if (!needsApproval(e)) throw e;
      if (!h.managerPin) throw new Err("approval.cancelled", "Approval cancelled", 0);
      return fn(h.managerPin);
    }
  };
  return { useApproval: () => ({ run, dialog: null, open: h.approvalOpen }) };
});
vi.mock("@/lib/pos-actions", () => ({
  holdOrder: () => h.hold(), payOrder: vi.fn(), saveOrder: vi.fn(), loadOrderForEdit: vi.fn(), completeUnpaid: vi.fn(), applyTaxChoice: vi.fn(),
  applyServerDiscount: vi.fn(), syncForPayment: vi.fn(), TotalChangedError: class extends Error {}, regularPricing: (c: unknown) => c, payStep: () => "payment",
  // The Orders panel beside the menu (canteen speed work): no running orders in these tests.
  listLocalOrders: async () => [], refreshOrdersFromServer: async () => {}, fetchFullOrder: async () => null, resumeOrder: vi.fn(),
  fetchReceipt: vi.fn(), refundOrder: vi.fn(), reopenOrder: vi.fn(), voidOrder: vi.fn(), completeOrder: vi.fn(), localToCart: (o: unknown) => o,
}));
vi.mock("@/components/pos/quick-pay", () => ({ QuickPay: ({ order }: { order: { label: string } | null }) => (order ? <div>Quick Pay {order.label}</div> : null) }));
vi.mock("@/lib/orders-live", () => ({ listenToOrders: () => () => {} }));

import PosPage from "./page";
import { useCartStore } from "@/store/cart";
import { useSyncStore } from "@/store/sync";
import { useToastStore } from "@/store/toast";
import { ApiError } from "@/lib/api";
import { toLineInput } from "@/lib/pricing";
import { completeUnpaid, payOrder, saveOrder, syncForPayment, voidOrder } from "@/lib/pos-actions";
import { noteUnprinted, unprintedFor } from "@/lib/held-slips";
import { sentBySave } from "@/lib/order-slip";

const paused = () => h.paused[h.paused.length - 1];

beforeEach(() => {
  h.paused.length = 0;
  h.approvalOpen = false;
  h.labels.length = 0;
  h.lacks = [];
  h.managerPin = null;
  h.hold = () => Promise.resolve({});
  h.router.push.mockClear();
  vi.mocked(saveOrder).mockReset();
  vi.mocked(payOrder).mockReset();
  vi.mocked(syncForPayment).mockReset();
  vi.mocked(completeUnpaid).mockReset();
  useSyncStore.setState({ status: "online" });
  useCartStore.getState().reset("takeaway");
  h.catalog.business.settings = {};
  h.printer = false;
  h.printFail = false;
  h.jobs.length = 0;
  h.confirmed = null;
  localStorage.removeItem("easalpha.till.unprinted");
});

/** A tea the kitchen already has (its order went there earlier): the line as the server's copy gives it. */
const sentTea = (quantity = 1, sent_quantity = quantity) => ({ key: "srv-1", id: "srv-1", product_id: "Tea", name: "Tea", unit_price_minor: 10000, quantity, modifiers: [], tax_rate: 0, tax_inclusive: false, sent: true, sent_quantity });
const slipText = (job: { lines: { text?: string }[] }) => job.lines.map((l) => l.text ?? "").join("\n");
const kitchenJobs = () => h.jobs.filter((j) => j.role === "kitchen");

describe("the sell screen pauses the barcode scanner", () => {
  it("while the options sheet or a dialog is open", () => {
    render(<PosPage />);
    expect(paused()).toBe(false);
    fireEvent.click(screen.getByText("Add pizza"));
    expect(paused()).toBe(true);
    fireEvent.click(screen.getByText("Close sheet"));
    expect(paused()).toBe(false);
    fireEvent.keyDown(window, { key: "F3" });
    expect(paused()).toBe(true);
    fireEvent.click(screen.getByText("Close customer"));
    expect(paused()).toBe(false);
    fireEvent.click(screen.getByTitle("Order notes"));
    expect(paused()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(paused()).toBe(false);
  });

  it("while the manager PIN dialog is open", () => {
    const { rerender } = render(<PosPage />);
    expect(paused()).toBe(false);
    h.approvalOpen = true;
    rerender(<PosPage />);
    expect(paused()).toBe(true);
  });

  it("while a save runs, so a scanned item is not dropped when the cart is cleared", async () => {
    render(<PosPage />);
    fireEvent.click(screen.getByText("Add tea"));
    let finish = () => {};
    h.hold = () => new Promise((resolve) => { finish = () => resolve({}); });
    fireEvent.click(screen.getByRole("button", { name: /Hold/ }));
    expect(paused()).toBe(true);
    await act(async () => finish());
    expect(paused()).toBe(false);
    expect(useCartStore.getState().cart.lines).toEqual([]);
  });
});

describe("F4 and F5 while a save runs", () => {
  // Review: F4 and F5 bypassed busy, so a double F5 sent twice and showed a false error.
  it("do nothing, like the disabled buttons, so a second press never holds or sends twice", async () => {
    render(<PosPage />);
    fireEvent.click(screen.getByText("Add tea"));
    let finish = () => {};
    let holds = 0;
    h.hold = () => { holds++; return new Promise((resolve) => { finish = () => resolve({}); }); };
    fireEvent.keyDown(window, { key: "F4" });
    fireEvent.keyDown(window, { key: "F4" });
    fireEvent.keyDown(window, { key: "F5" });
    expect(holds).toBe(1);
    expect(saveOrder).not.toHaveBeenCalled();
    await act(async () => finish());
  });
});

describe("a paid order and its receipt", () => {
  const paid = () => ({ receipt: { order: { label: "T1-001" } }, change_minor: 0, offline: true, local: { status: "paid", paid_minor: 10000, total_minor: 10000, label: "T1-001" }, cart: {} });
  async function payTea() {
    render(<PosPage />);
    fireEvent.click(screen.getByText("Add tea"));
    const paidId = useCartStore.getState().cart.id;
    vi.mocked(payOrder).mockResolvedValue(paid() as never);
    fireEvent.keyDown(window, { key: "F8" });
    await act(async () => { fireEvent.click(await screen.findByText("Pay now")); });
    await screen.findByText("Receipt on screen");
    return paidId;
  }

  // QA T9: the cart was cleared only when the receipt closed, so a reload or an auto-lock with the receipt on screen
  // brought the paid order back to be sold again.
  it("leaves the cart the moment it is paid, while the receipt stays on screen", async () => {
    const paidId = await payTea();
    expect(useCartStore.getState().cart.lines).toEqual([]);
    expect(useCartStore.getState().cart.id).not.toBe(paidId);
  });

  // web-till#2: F4 or F5 over the receipt of an offline sale held or sent the paid order again, unpaid.
  it("takes no F4, F5 or F8 while the receipt is open", async () => {
    let holds = 0;
    h.hold = () => { holds++; return Promise.resolve({}); };
    await payTea();
    fireEvent.keyDown(window, { key: "F4" });
    fireEvent.keyDown(window, { key: "F5" });
    fireEvent.keyDown(window, { key: "F8" });
    expect(holds).toBe(0);
    expect(saveOrder).not.toHaveBeenCalled();
    expect(h.router.push).not.toHaveBeenCalled();
    expect(payOrder).toHaveBeenCalledTimes(1);
  });

  it("starts a new order when the server answers that the order is already closed", async () => {
    render(<PosPage />);
    fireEvent.click(screen.getByText("Add tea"));
    const closedId = useCartStore.getState().cart.id;
    vi.mocked(saveOrder).mockRejectedValue(new ApiError("order.closed", "This order is already paid and closed", 409));
    await act(async () => { fireEvent.keyDown(window, { key: "F5" }); });
    expect(useCartStore.getState().cart.lines).toEqual([]);
    expect(useCartStore.getState().cart.id).not.toBe(closedId);
  });
});

describe("a waiter's Pay (roles QA, 6 Nov 2026)", () => {
  // The waiter has no payments.take: the save created the order, then the payment asked for the PIN, so a cancelled
  // PIN left an unpaid order on the server.
  async function waiterPays() {
    h.lacks = ["payments.take"];
    render(<PosPage />);
    fireEvent.click(screen.getByText("Add tea"));
    act(() => useCartStore.getState().patch({ customer: { id: "c-1", name: "Ali Raza", phone: null } }));
    vi.mocked(payOrder).mockResolvedValue({ receipt: { order: { label: "#7" } }, change_minor: 0, offline: false, local: { status: "paid", paid_minor: 10000, total_minor: 10000, label: "#7" }, cart: {} } as never);
    fireEvent.keyDown(window, { key: "F8" });
    await act(async () => { fireEvent.click(await screen.findByText("Pay now")); });
  }

  it("asks for the manager's PIN before anything is saved, and a cancelled PIN saves nothing", async () => {
    await waiterPays();
    expect(syncForPayment).not.toHaveBeenCalled(); // opening the payment screen saved the order before
    expect(payOrder).not.toHaveBeenCalled();
    expect(saveOrder).not.toHaveBeenCalled();
    expect(h.labels).toContain("Take payment");
  });

  it("takes the payment with the PIN it was given", async () => {
    h.managerPin = "4321";
    await waiterPays();
    expect(payOrder).toHaveBeenCalledTimes(1);
    expect(vi.mocked(payOrder).mock.calls[0][3]).toBe("4321");
  });
});

describe("the waiter on an order (docs/FLOWS.md)", () => {
  it("refuses to open the payment screen on a takeaway without a waiter when the setting is on, and the picker fixes it", async () => {
    h.catalog.business.settings = { "pos.order_taker.required.takeaway": true };
    render(<PosPage />);
    fireEvent.click(screen.getByText("Add tea"));
    expect(screen.getByTitle(/This order needs the waiter/)).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "F8" });
    expect(screen.queryByText("Pay now")).toBeNull();
    expect(syncForPayment).not.toHaveBeenCalled();
    // The picker opened on its own; a tap on the waiter puts the name on the order.
    await act(async () => { fireEvent.click(await screen.findByText("Pick Usman")); });
    expect(useCartStore.getState().cart.waiter_id).toBe("w-1");
    expect(screen.getByText("Usman")).toBeInTheDocument();
    expect(saveOrder).not.toHaveBeenCalled(); // not saved yet: nothing to save again
    fireEvent.keyDown(window, { key: "F8" });
    expect(await screen.findByText("Pay now")).toBeInTheDocument();
  });

  it("lets a takeaway through without a waiter when the setting is off", async () => {
    render(<PosPage />);
    fireEvent.click(screen.getByText("Add tea"));
    expect(screen.getByTitle(/Waiter who took the order/)).toHaveTextContent("Waiter");
    fireEvent.keyDown(window, { key: "F8" });
    expect(await screen.findByText("Pay now")).toBeInTheDocument();
  });

  it("F6 opens the picker, and changing the waiter on a saved order saves it again", async () => {
    render(<PosPage />);
    fireEvent.click(screen.getByText("Add tea"));
    act(() => useCartStore.getState().patch({ saved: true, id: "o-1" }));
    vi.mocked(saveOrder).mockResolvedValue({ cart: { ...useCartStore.getState().cart, waiter_id: "w-1", waiter_name: "Usman" }, local: {}, offline: false } as never);
    fireEvent.keyDown(window, { key: "F6" });
    await act(async () => { fireEvent.click(await screen.findByText("Pick Usman")); });
    expect(saveOrder).toHaveBeenCalledTimes(1);
    expect((vi.mocked(saveOrder).mock.calls[0][0] as { waiter_id?: string }).waiter_id).toBe("w-1");
    expect(h.labels).toContain("Waiter: Usman");
    expect(useCartStore.getState().cart.waiter_name).toBe("Usman");
  });
});

// Review of 22 Dec 2026 (slips-5): a waiter or charge change saved the order, and the kitchen got its new lines, while
// the till kept them as unsent: the next save noted them again, and a slip printed them again.
describe("a save that leaves the order open takes the lines as the till now holds them", () => {
  const newTea = { key: "local-2", product_id: "Tea", name: "Tea", unit_price_minor: 10000, quantity: 1, modifiers: [], tax_rate: 0, tax_inclusive: false };
  const serverLines = [sentTea(1), { ...sentTea(1), key: "srv-2", id: "srv-2" }];
  const open = () => act(() => useCartStore.getState().patch({ saved: true, id: "o-1", status: "placed", label: "#12", lines: [sentTea(1), newTea] }));

  it("after a waiter change, the server's lines online", async () => {
    render(<PosPage />);
    open();
    vi.mocked(saveOrder).mockResolvedValue({ cart: { ...useCartStore.getState().cart, waiter_id: "w-1", waiter_name: "Usman", lines: serverLines }, local: { id: "o-1", lines: serverLines }, offline: false } as never);
    fireEvent.keyDown(window, { key: "F6" });
    await act(async () => { fireEvent.click(await screen.findByText("Pick Usman")); });
    expect(useCartStore.getState().cart.lines.map((l) => [l.key, l.sent])).toEqual([["srv-1", true], ["srv-2", true]]);
  });

  it("after a waiter change offline, the till's copy, which counts them as sent", async () => {
    render(<PosPage />);
    open();
    const stored = [sentTea(1), { ...newTea, sent: true, sent_at: "2026-12-22T10:05:00Z", sent_quantity: 1 }];
    vi.mocked(saveOrder).mockResolvedValue({ cart: { ...useCartStore.getState().cart, waiter_id: "w-1", waiter_name: "Usman" }, local: { id: "o-1", lines: stored }, offline: true } as never);
    fireEvent.keyDown(window, { key: "F6" });
    await act(async () => { fireEvent.click(await screen.findByText("Pick Usman")); });
    expect(useCartStore.getState().cart.lines.map((l) => [l.key, l.sent, l.sent_quantity])).toEqual([["srv-1", true, 1], ["local-2", true, 1]]);
  });

  it("keeps each product's own discount on the lines, as the cart loads them", async () => {
    h.catalog.products = [product("Tea", { discount_value: "10", discount_type: "percent" })] as never;
    try {
      render(<PosPage />);
      open();
      vi.mocked(saveOrder).mockResolvedValue({ cart: { ...useCartStore.getState().cart, waiter_id: "w-1", waiter_name: "Usman", lines: serverLines }, local: { id: "o-1", lines: serverLines }, offline: false } as never);
      fireEvent.keyDown(window, { key: "F6" });
      await act(async () => { fireEvent.click(await screen.findByText("Pick Usman")); });
      expect(useCartStore.getState().cart.lines.map((l) => [l.key, l.discount_value])).toEqual([["srv-1", "10"], ["srv-2", "10"]]);
    } finally { h.catalog.products = []; }
  });

  it("keeps an item added while the save ran, for the next save to send", async () => {
    render(<PosPage />);
    open();
    let answer: (v: unknown) => void = () => {};
    vi.mocked(saveOrder).mockReturnValue(new Promise((r) => { answer = r; }) as never);
    fireEvent.keyDown(window, { key: "F6" });
    await act(async () => { fireEvent.click(await screen.findByText("Pick Usman")); });
    act(() => useCartStore.getState().addLine({ product_id: "Tea", name: "Tea", unit_price_minor: 10000, quantity: 1, modifiers: [], tax_rate: 0, tax_inclusive: false }));
    await act(async () => { answer({ cart: { ...useCartStore.getState().cart, waiter_id: "w-1", waiter_name: "Usman", lines: serverLines }, local: { id: "o-1", lines: serverLines }, offline: false }); });
    // The tea added during the save raised the unsent line: the till keeps its lines as they are, not the save's.
    expect(useCartStore.getState().cart.lines.map((l) => [l.key, l.quantity, !!l.sent])).toEqual([["srv-1", 1, true], ["local-2", 2, false]]);
    expect(useCartStore.getState().cart.waiter_name).toBe("Usman");
  });

  it("after a charge change on the payment page", async () => {
    render(<PosPage />);
    open();
    fireEvent.keyDown(window, { key: "F8" });
    vi.mocked(saveOrder).mockResolvedValue({ cart: { ...useCartStore.getState().cart, service_charge_percent: 0, lines: serverLines }, local: { id: "o-1", lines: serverLines }, offline: false } as never);
    await act(async () => { fireEvent.click(await screen.findByText("No service charge")); });
    expect(saveOrder).toHaveBeenCalledTimes(1);
    expect(useCartStore.getState().cart.lines.map((l) => [l.key, l.sent])).toEqual([["srv-1", true], ["srv-2", true]]);
  });
});

// Round 5 check: only a page a scanned code opened waits out the scanner's late Enter.
describe("the size page opened by a scan", () => {
  it("is marked so, and a page the cashier opens is not", () => {
    render(<PosPage />);
    act(() => { h.onMatch?.({ product: pizza, variant: null, quantity: 1, labelPriceMinor: null }); });
    expect(screen.getByTestId("sheet")).toHaveAttribute("data-by-scan", "true");
    fireEvent.click(screen.getByText("Close sheet"));
    fireEvent.click(screen.getByText("Add pizza"));
    expect(screen.getByTestId("sheet")).toHaveAttribute("data-by-scan", "false");
  });
});

describe("a staff meal offline (QA K8)", () => {
  it("is refused at once for a cashier without orders.staff_meal, and the order stays charged", async () => {
    h.lacks = ["orders.staff_meal"];
    useSyncStore.setState({ status: "offline" });
    render(<PosPage />);
    fireEvent.click(screen.getByText("Add tea"));
    fireEvent.click(screen.getByTitle(/^Staff meal: the bill/));
    await act(async () => { fireEvent.click(screen.getByText("Confirm staff meal")); });
    expect(useCartStore.getState().cart.is_staff_meal).toBe(false);
    expect(saveOrder).not.toHaveBeenCalled();
  });
});

describe("the manager PIN dialog's title (QA T6)", () => {
  // "Approve: Send to kitchen" for a Rs 250 to Rs 1 price override never said what the PIN approved.
  it("names the price override at send and at pay", async () => {
    vi.mocked(saveOrder).mockResolvedValue({ cart: { label: "#7" }, offline: false } as never);
    render(<PosPage />);
    fireEvent.click(screen.getByText("Add tea"));
    const key = useCartStore.getState().cart.lines[0].key;
    act(() => useCartStore.getState().updateLine(key, { price_override_minor: 100 }));
    await act(async () => { fireEvent.keyDown(window, { key: "F5" }); });
    expect(h.labels.at(-1)).toBe("Send to kitchen: Tea Rs 100 to Rs 1");
    fireEvent.click(screen.getByText("Add tea"));
    const k2 = useCartStore.getState().cart.lines[0].key;
    act(() => useCartStore.getState().updateLine(k2, { price_override_minor: 100 }));
    vi.mocked(payOrder).mockRejectedValue(new Error("stop"));
    fireEvent.keyDown(window, { key: "F8" });
    await act(async () => { fireEvent.click(await screen.findByText("Pay now")); });
    expect(h.labels.at(-1)).toBe("Take payment: Tea Rs 100 to Rs 1");
  });
});

describe("simple mode: Place Order, Pay and the waiter (owner's request, 30 Dec 2026)", () => {
  beforeEach(() => {
    h.catalog.business.settings = { "pos.simple_mode": true };
    vi.mocked(saveOrder).mockResolvedValue({ local: { id: "o-1", label: "#12", total_minor: 10000, paid_minor: 0 }, offline: false } as never);
    vi.mocked(voidOrder).mockReset();
    vi.mocked(voidOrder).mockResolvedValue({ offline: false });
    useToastStore.setState({ toasts: [] });
  });
  const click = (name: string) => act(async () => { fireEvent.click(screen.getByText(name)); });
  const lines = () => useCartStore.getState().cart.lines;

  it("Place Order sends it, keeps it unpaid and frees the cart", async () => {
    render(<PosPage />);
    await click("Add tea");
    await click("Place Order");
    expect(saveOrder).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ place: true }));
    expect(completeUnpaid).not.toHaveBeenCalled();
    expect(payOrder).not.toHaveBeenCalled();
    expect(lines()).toEqual([]);
    expect(screen.queryByText(/Quick Pay/)).toBeNull();
  });

  it("Pay places it and opens Quick Pay on it", async () => {
    render(<PosPage />);
    await click("Add tea");
    await click("Pay");
    expect(saveOrder).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ place: true }));
    expect(screen.getByText("Quick Pay #12")).toBeInTheDocument();
    expect(lines()).toEqual([]);
  });

  it("keeps the cart when the order could not be placed", async () => {
    vi.mocked(saveOrder).mockRejectedValue(new ApiError("server", "Something went wrong", 500));
    render(<PosPage />);
    await click("Add tea");
    await click("Pay");
    expect(lines()).toHaveLength(1);
    expect(screen.queryByText(/Quick Pay/)).toBeNull();
  });

  it("picking a waiter places the order under them, and Undo cancels it and brings the items back", async () => {
    render(<PosPage />);
    await click("Add tea");
    await click("Waiter");
    await act(async () => { fireEvent.click(screen.getByText(/Usman/)); });
    expect(saveOrder).toHaveBeenCalledTimes(1);
    expect(saveOrder).toHaveBeenCalledWith(expect.objectContaining({ waiter_id: "w-1" }), expect.objectContaining({ place: true }));
    expect(lines()).toEqual([]);
    const undo = useToastStore.getState().toasts.find((t) => t.action?.label === "Undo")!;
    await act(async () => { undo.action!.onClick(); });
    expect(voidOrder).toHaveBeenCalledWith("o-1", "Placed by mistake", undefined);
    expect(lines()).toHaveLength(1);
    expect(useCartStore.getState().cart.id).not.toBe("o-1");
  });

  it("only names the waiter while the cart is empty", async () => {
    render(<PosPage />);
    await click("Waiter");
    await act(async () => { fireEvent.click(screen.getByText(/Usman/)); });
    expect(saveOrder).not.toHaveBeenCalled();
    expect(useCartStore.getState().cart.waiter_id).toBe("w-1");
  });

  it("goes on to Quick Pay when Pay was stopped for a missing waiter", async () => {
    h.catalog.business.settings = { "pos.simple_mode": true, "pos.order_taker.required.takeaway": true };
    render(<PosPage />);
    await click("Add tea");
    await click("Pay");
    expect(saveOrder).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByText(/Usman/)); });
    expect(saveOrder).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Quick Pay #12")).toBeInTheDocument();
  });

  // 31 Dec 2026 audit: Hold stopped for a missing waiter went to the kitchen once the waiter was picked.
  it("holds, and does not place, the order when Hold was stopped for a missing waiter", async () => {
    h.catalog.business.settings = { "pos.simple_mode": true, "pos.order_taker.required.takeaway": true };
    const held = vi.fn(() => Promise.resolve({}));
    h.hold = held;
    render(<PosPage />);
    await click("Add tea");
    await act(async () => { fireEvent.keyDown(window, { key: "F4" }); });
    expect(held).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByText(/Usman/)); });
    expect(held).toHaveBeenCalledTimes(1);
    expect(saveOrder).not.toHaveBeenCalled();
    expect(lines()).toEqual([]);
  });
});

describe("the kitchen slip (review 3.1-3.4, 22 Dec 2026)", () => {
  beforeEach(() => { h.printer = true; });

  /** The payment page's save, as the real saveOrder does it: the new tea goes to the kitchen, noted for the next slip. */
  const syncSends = () => vi.mocked(syncForPayment).mockImplementation(async (c) => {
    const after = { ...c, lines: c.lines.map((l) => (l.sent ? l : { ...l, key: "srv-2", id: "srv-2", sent: true, sent_quantity: l.quantity })) };
    noteUnprinted(c.id, sentBySave(c.lines, after.lines, unprintedFor(c.id)));
    return after;
  });

  // 3.2: opening the payment page of an order with a customer saves it (the discount check); the server sent the new
  // tea to the kitchen then, and the slip at Pay found nothing new, so none printed.
  it("prints the items the payment page's save sent to the kitchen, as an add-on with the order's count", async () => {
    render(<PosPage />);
    fireEvent.click(screen.getByText("Add tea"));
    act(() => useCartStore.getState().patch({ saved: true, id: "o-1", status: "placed", label: "#12", customer: { id: "c-1", name: "Ali Raza", phone: null }, lines: [sentTea(), ...useCartStore.getState().cart.lines] }));
    syncSends();
    vi.mocked(payOrder).mockResolvedValue({ receipt: { order: { label: "#12" } }, change_minor: 0, offline: false, local: { status: "paid", paid_minor: 20000, total_minor: 20000, label: "#12" }, cart: {} } as never);
    fireEvent.keyDown(window, { key: "F8" });
    await act(async () => { fireEvent.click(await screen.findByText("Pay now")); });
    expect(kitchenJobs()).toHaveLength(1);
    const text = slipText(kitchenJobs()[0]);
    expect(text).toContain("ADD-ON SLIP");
    expect(text).toMatch(/1 {2}Tea/);
    expect(text).toContain("Added: 1. Order now has 2 items.");
  });

  // 3.4: a quantity raised on a sent line sent the kitchen nothing on paper.
  it("prints the extra on a sent line whose quantity went up", async () => {
    render(<PosPage />);
    act(() => useCartStore.getState().patch({ saved: true, id: "o-1", status: "placed", label: "#12", lines: [sentTea(3, 1)] }));
    vi.mocked(saveOrder).mockResolvedValue({ cart: { label: "#12" }, local: { id: "o-1", label: "#12" }, offline: false } as never);
    await act(async () => { fireEvent.keyDown(window, { key: "F5" }); });
    expect(saveOrder).toHaveBeenCalled();
    const text = slipText(kitchenJobs()[0]);
    expect(text).toContain("ADD-ON SLIP");
    expect(text).toMatch(/2 {2}Tea/);
    expect(text).toContain("Added: 2. Order now has 3 items.");
  });

  // 3.1: the confirmation page's Print slip again printed the whole order after an add-on.
  it("prints only the added item, as an add-on slip, when Place Order updates an order already placed", async () => {
    h.catalog.business.settings = { "pos.simple_mode": true, "pos.order_behavior.direct_unpaid_orders": true };
    h.session.membership.staff_type = "admin";
    try {
      vi.mocked(saveOrder).mockResolvedValue({ local: { id: "o-1", label: "#12", total_minor: 20000 }, offline: false } as never);
      render(<PosPage />);
      fireEvent.click(screen.getByText("Add tea"));
      act(() => useCartStore.getState().patch({ saved: true, id: "o-1", status: "preparing", label: "#12", lines: [sentTea(), ...useCartStore.getState().cart.lines] }));
      await act(async () => { fireEvent.click(screen.getByText("Place Order")); });
      expect(slipText(kitchenJobs()[0])).toContain("ADD-ON SLIP");
      expect(kitchenJobs()).toHaveLength(1);
    } finally { h.session.membership.staff_type = "cashier"; }
  });

  // Review of 22 Dec 2026: the held slip lived on the page, so a lock or Orders before Pay lost it.
  it("still prints what the payment page's save sent after the till was left and opened again", async () => {
    const first = render(<PosPage />);
    fireEvent.click(screen.getByText("Add tea"));
    act(() => useCartStore.getState().patch({ saved: true, id: "o-1", status: "placed", label: "#12", customer: { id: "c-1", name: "Ali Raza", phone: null }, lines: [sentTea(), ...useCartStore.getState().cart.lines] }));
    syncSends();
    await act(async () => { fireEvent.keyDown(window, { key: "F8" }); });
    first.unmount(); // the lock screen, or Home and back
    render(<PosPage />);
    vi.mocked(payOrder).mockResolvedValue({ receipt: { order: { label: "#12" } }, change_minor: 0, offline: false, local: { status: "paid", paid_minor: 20000, total_minor: 20000, label: "#12" }, cart: {} } as never);
    await act(async () => { fireEvent.keyDown(window, { key: "F8" }); });
    await act(async () => { fireEvent.click(await screen.findByText("Pay now")); });
    expect(kitchenJobs()).toHaveLength(1);
    expect(slipText(kitchenJobs()[0])).toMatch(/ADD-ON SLIP[\s\S]*1 {2}Tea/);
    expect(localStorage.getItem("easalpha.till.unprinted")).toBeNull(); // printed, so the note went
  });

  // Review of 22 Dec 2026: Send, Pay and Unpaid cleared the note before the print answered, so a failed slip lost
  // what the payment page's save had sent, for good.
  it("keeps what the payment page's save sent when the slip at Pay does not print", async () => {
    render(<PosPage />);
    fireEvent.click(screen.getByText("Add tea"));
    act(() => useCartStore.getState().patch({ saved: true, id: "o-1", status: "placed", label: "#12", customer: { id: "c-1", name: "Ali Raza", phone: null }, lines: [sentTea(), ...useCartStore.getState().cart.lines] }));
    syncSends();
    vi.mocked(payOrder).mockResolvedValue({ receipt: { order: { label: "#12" } }, change_minor: 0, offline: false, local: { status: "paid", paid_minor: 20000, total_minor: 20000, label: "#12" }, cart: {} } as never);
    h.printFail = true;
    fireEvent.keyDown(window, { key: "F8" });
    await act(async () => { fireEvent.click(await screen.findByText("Pay now")); });
    await act(async () => {});
    expect(kitchenJobs()).toHaveLength(1);
    expect(unprintedFor("o-1")).not.toBeNull(); // the next slip of the order prints the tea
  });

  // Review of 22 Dec 2026: an item the payment page's save sent, taken off before Pay, still printed.
  it("prints nothing for an item taken off after the payment page's save sent it", async () => {
    render(<PosPage />);
    fireEvent.click(screen.getByText("Add tea"));
    act(() => useCartStore.getState().patch({ saved: true, id: "o-1", status: "placed", label: "#12", customer: { id: "c-1", name: "Ali Raza", phone: null }, lines: [sentTea(), ...useCartStore.getState().cart.lines] }));
    syncSends();
    vi.mocked(payOrder).mockResolvedValue({ receipt: { order: { label: "#12" } }, change_minor: 0, offline: false, local: { status: "paid", paid_minor: 10000, total_minor: 10000, label: "#12" }, cart: {} } as never);
    await act(async () => { fireEvent.keyDown(window, { key: "F8" }); });
    act(() => useCartStore.getState().patch({ lines: useCartStore.getState().cart.lines.filter((l) => l.key !== "srv-2") }));
    await act(async () => { fireEvent.click(await screen.findByText("Pay now")); });
    expect(kitchenJobs()).toHaveLength(0);
  });

  it("prints a new order's whole slip once, as its order slip", async () => {
    render(<PosPage />);
    fireEvent.click(screen.getByText("Add tea"));
    fireEvent.click(screen.getByText("Add tea"));
    vi.mocked(saveOrder).mockResolvedValue({ cart: { label: "#13" }, local: { id: "o-2", label: "#13" }, offline: false } as never);
    await act(async () => { fireEvent.keyDown(window, { key: "F5" }); });
    const text = slipText(kitchenJobs()[0]);
    expect(text).toContain("ORDER SLIP");
    expect(text).toMatch(/2 {2}Tea/);
    expect(text).toContain("Items: 2");
  });
});

describe("a line given another size or extras (review of 22 Dec 2026)", () => {
  const sentPizza = { key: "srv-p", id: "srv-p", product_id: "Pizza", variant_id: "v-1", name: "Pizza (Small)", unit_price_minor: 90000, quantity: 1, modifiers: [], tax_rate: 0, tax_inclusive: false, sent: true, sent_at: "2026-12-22T10:00:00Z", sent_quantity: 1, status: "sent" };
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  it("becomes a new line, so the server takes the old item off and the kitchen gets the new one", () => {
    h.catalog.products = [pizza] as never;
    try {
      render(<PosPage />);
      act(() => useCartStore.getState().patch({ saved: true, id: "o-1", status: "placed", label: "#12", lines: [sentPizza] }));
      fireEvent.click(screen.getByText("Pizza (Small)"));
      fireEvent.click(screen.getByText("Make it large"));
      const lines = useCartStore.getState().cart.lines;
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatchObject({ variant_id: "v-2", name: "Pizza (Large)", sent: false, sent_at: null, sent_quantity: null });
      expect(lines[0].id).toBeUndefined();
      expect(lines[0].status).toBeUndefined();
      expect(lines[0].key).toMatch(UUID);
      expect(toLineInput(lines[0]).id).toBe(lines[0].key); // the till's own id: the server has no line by it
    } finally { h.catalog.products = []; }
  });

  it("comes back as the line it replaced when set back to that size, so nothing is cancelled or sent again", () => {
    h.catalog.products = [pizza] as never;
    try {
      render(<PosPage />);
      act(() => useCartStore.getState().patch({ saved: true, id: "o-1", status: "placed", label: "#12", lines: [sentPizza] }));
      fireEvent.click(screen.getByText("Pizza (Small)"));
      fireEvent.click(screen.getByText("Make it large"));
      fireEvent.click(screen.getByText("Pizza (Large)"));
      fireEvent.click(screen.getByText("Make it two")); // the replacement edited again: still replacing the small one
      fireEvent.click(screen.getByText("Pizza (Large)"));
      fireEvent.click(screen.getByText("Make it small"));
      const lines = useCartStore.getState().cart.lines;
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatchObject({ key: "srv-p", id: "srv-p", status: "sent", sent: true, sent_quantity: 1, variant_id: "v-1", quantity: 2, replaced: null });
      expect(toLineInput(lines[0]).id).toBe("srv-p");
    } finally { h.catalog.products = []; }
  });

  it("prints the new size with what it replaces under it, as an add-on and a change", async () => {
    h.catalog.products = [pizza] as never;
    h.printer = true;
    try {
      render(<PosPage />);
      act(() => useCartStore.getState().patch({ saved: true, id: "o-1", status: "placed", label: "#12", lines: [sentPizza] }));
      fireEvent.click(screen.getByText("Pizza (Small)"));
      fireEvent.click(screen.getByText("Make it large"));
      fireEvent.click(screen.getByText("Close sheet")); // the real sheet closes itself once it adds
      vi.mocked(saveOrder).mockResolvedValue({ cart: { label: "#12" }, local: { id: "o-1", label: "#12" }, offline: false } as never);
      await act(async () => { fireEvent.keyDown(window, { key: "F5" }); });
      const text = slipText(kitchenJobs()[0]);
      expect(text).toContain("ADD-ON SLIP");
      expect(text).toMatch(/1 {2}Pizza \(Large\)\n {5}Instead of: 1 Pizza \(Small\)/);
      expect(text).toContain("Changed: 1. Order now has 1 items.");
    } finally { h.catalog.products = []; }
  });

  // Review of 22 Dec 2026 (prices-1): set back after the order's type changed, the line came back at the old type's
  // price, and the server, pricing it for the new type, stopped the payment.
  it("comes back at the price of the order's type now, as the server prices it on the save", () => {
    h.catalog.products = [{ ...pizza, prices: [{ variant_id: "v-1", order_type: "takeaway", price_minor: 80000, branch_id: null }] }] as never;
    try {
      render(<PosPage />);
      act(() => useCartStore.getState().patch({ saved: true, id: "o-1", status: "placed", label: "#12", order_type: "dine_in", lines: [sentPizza] }));
      fireEvent.click(screen.getByText("Pizza (Small)"));
      fireEvent.click(screen.getByText("Make it large"));
      act(() => useCartStore.getState().patch({ order_type: "takeaway" })); // the order became a takeaway since
      fireEvent.click(screen.getByText("Pizza (Large)"));
      fireEvent.click(screen.getByText("Make it small"));
      expect(useCartStore.getState().cart.lines[0]).toMatchObject({ key: "srv-p", id: "srv-p", variant_id: "v-1", name: "Pizza (Small)", unit_price_minor: 80000, sent: true });
    } finally { h.catalog.products = []; }
  });

  it("keeps the price and tax the order has when the size is tapped again: the server changes neither", () => {
    h.catalog.products = [pizza] as never;
    try {
      render(<PosPage />);
      act(() => useCartStore.getState().patch({ saved: true, id: "o-1", status: "placed", label: "#12", lines: [sentPizza] }));
      fireEvent.click(screen.getByText("Pizza (Small)"));
      fireEvent.click(screen.getByText("Tap its size again"));
      expect(useCartStore.getState().cart.lines[0]).toMatchObject({ key: "srv-p", id: "srv-p", name: "Pizza (Small)", unit_price_minor: 90000, tax_rate: 0, tax_inclusive: false });
    } finally { h.catalog.products = []; }
  });

  it("keeps its id for a new quantity or notes, which the server changes in place", () => {
    h.catalog.products = [pizza] as never;
    try {
      render(<PosPage />);
      act(() => useCartStore.getState().patch({ saved: true, id: "o-1", status: "placed", label: "#12", lines: [sentPizza] }));
      fireEvent.click(screen.getByText("Pizza (Small)"));
      fireEvent.click(screen.getByText("Make it two"));
      expect(useCartStore.getState().cart.lines[0]).toMatchObject({ key: "srv-p", id: "srv-p", quantity: 2, notes: "Extra hot", sent: true, sent_quantity: 1 });
    } finally { h.catalog.products = []; }
  });
});
