import { forwardRef } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  useTillScanner: (o: { paused?: boolean }) => { h.paused.push(!!o.paused); return { lookupTyped: () => false, cameraButton: null, dialogs: null }; },
}));
vi.mock("@/components/pos/shell", () => ({ PosShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/pos/item-grid", () => ({
  ItemGrid: forwardRef<HTMLInputElement, { onProduct: (p: Product) => void }>(function ItemGrid({ onProduct }, ref) {
    return <div><input ref={ref} aria-label="Search" /><button onClick={() => onProduct(tea)}>Add tea</button><button onClick={() => onProduct(pizza)}>Add pizza</button></div>;
  }),
}));
vi.mock("@/components/pos/quick-add-bar", () => ({ QuickAddBar: () => null }));
vi.mock("@/components/pos/modifier-sheet", () => ({ ModifierSheet: ({ product: p, onClose }: { product: Product | null; onClose: () => void }) => (p ? <button onClick={onClose}>Close sheet</button> : null) }));
vi.mock("@/components/pos/dialogs", () => ({
  CustomerDialog: ({ open, onClose }: { open: boolean; onClose: () => void }) => (open ? <button onClick={onClose}>Close customer</button> : null),
  OpenItemDialog: () => null, PriceOverrideDialog: () => null, TablePicker: () => null,
  WaiterPicker: ({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (w: { id: string; name: string; role: string | null } | null) => void }) => (open ? <button onClick={() => { onPick({ id: "w-1", name: "Usman", role: "Waiter" }); onClose(); }}>Pick Usman</button> : null),
  StaffMealDialog: ({ open, onConfirm }: { open: boolean; onConfirm: (reason: string) => void }) => (open ? <button onClick={() => onConfirm("Rider")}>Confirm staff meal</button> : null),
}));
vi.mock("@/components/pos/payment-dialog", () => ({
  PaymentDialog: ({ open, onPay, onUnpaid, unpaidLabel }: { open: boolean; onPay: (p: unknown[], tip: number, due: number) => Promise<void>; onUnpaid?: () => void; unpaidLabel?: string }) => (open ? (
    <div>
      <button onClick={() => void onPay([{ method_code: "cash", amount_minor: 10000, tendered_minor: 10000 }], 0, 10000)}>Pay now</button>
      {onUnpaid ? <button onClick={onUnpaid}>{unpaidLabel}, pay later</button> : null}
    </div>
  ) : null),
}));
vi.mock("@/components/pos/simple-sell", () => ({
  SimpleSell: forwardRef<HTMLInputElement, { onProduct: (p: Product) => void; onPay: () => void; children: React.ReactNode }>(function SimpleSell({ onProduct, onPay, children }, ref) {
    return <div><input ref={ref} aria-label="Search" /><button onClick={() => onProduct(tea)}>Add tea</button><button onClick={() => void onPay()}>Order and pay</button>{children}</div>;
  }),
}));
vi.mock("@/components/pos/simple-confirmed", () => ({
  SimpleConfirmed: ({ info }: { info: { label: string | null; payment: { label: string } } }) => <div>Confirmed {info.label} · {info.payment.label}</div>,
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
}));

import PosPage from "./page";
import { useCartStore } from "@/store/cart";
import { useSyncStore } from "@/store/sync";
import { ApiError } from "@/lib/api";
import { completeUnpaid, payOrder, saveOrder, syncForPayment } from "@/lib/pos-actions";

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
});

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

describe("the waiter on an order (docs/WAITER-ORDERS-PLAN-2026-12.md)", () => {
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

describe("simple mode: Unpaid, pay later keeps the order open (22 Dec 2026)", () => {
  // The client placed an order unpaid, added an item to it later and chose Unpaid again: the till completed the
  // order on the server, and the Orders screen read Paid with no money taken.
  beforeEach(() => {
    h.catalog.business.settings = { "pos.simple_mode": true, "pos.order_behavior.direct_unpaid_orders": true };
    h.session.membership.staff_type = "admin";
  });
  afterEach(() => { h.session.membership.staff_type = "cashier"; });

  async function chooseUnpaid() {
    await act(async () => { fireEvent.click(screen.getByText("Order and pay")); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Unpaid, pay later" })); });
  }

  it("places a fresh order and keeps it open", async () => {
    vi.mocked(saveOrder).mockResolvedValue({ local: { id: "o-1", label: "#12", total_minor: 10000 }, offline: false } as never);
    render(<PosPage />);
    fireEvent.click(screen.getByText("Add tea"));
    await chooseUnpaid();
    expect(saveOrder).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ place: true }));
    expect(completeUnpaid).not.toHaveBeenCalled();
    expect(screen.getByText("Confirmed #12 · Unpaid, pay later")).toBeInTheDocument();
  });

  it("sends the items added to an order already placed and keeps it open, never completing it", async () => {
    vi.mocked(saveOrder).mockResolvedValue({ local: { id: "o-1", label: "#12", total_minor: 20000 }, offline: false } as never);
    render(<PosPage />);
    fireEvent.click(screen.getByText("Add tea"));
    act(() => useCartStore.getState().patch({ saved: true, id: "o-1", status: "preparing", label: "#12" }));
    await chooseUnpaid();
    expect(saveOrder).toHaveBeenCalledWith(expect.objectContaining({ id: "o-1" }), expect.objectContaining({ place: true }));
    expect(completeUnpaid).not.toHaveBeenCalled();
    expect(screen.getByText("Confirmed #12 · Unpaid, pay later")).toBeInTheDocument();
  });
});
