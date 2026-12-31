import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalOrder } from "@/lib/db";
import type { Order } from "@/lib/types";

// The till's Orders screen with the stores, the API and the till actions stubbed: what matters here is what a receipt
// scan stores and opens (review R2) and how the Refresh button and the scanner behave around a refresh (review R31).
const h = vi.hoisted(() => ({
  router: { replace: () => {}, push: () => {} },
  params: new URLSearchParams(),
  scanner: { enabled: [] as boolean[], onScan: null as null | ((code: string) => void) },
  listLocal: (async () => []) as () => Promise<LocalOrder[]>,
  refreshServer: (async () => undefined) as () => Promise<void>,
  stored: [] as Order[],
  api: null as null | ((path: string, query?: Record<string, unknown>) => Promise<unknown>),
  /** Permission codes the signed-in cashier lacks. */
  lacks: [] as string[],
  /** The PIN the manager types in the approval dialog, and the labels the screen gave it. */
  pin: undefined as string | undefined,
  labels: [] as (string | undefined)[],
  findLocal: (async () => null) as (code: string) => Promise<LocalOrder | null>,
  /** A3: the full order the server gives for one the till knows from a summary row; null leaves the row as it is. */
  fetchFull: (async () => null) as (id: string) => Promise<LocalOrder | null>,
  /** The business settings the catalog serves: pos.simple_mode switches the screen to the simple till's layout. */
  settings: {} as Record<string, unknown>,
}));

vi.mock("next/navigation", () => ({ useRouter: () => h.router, useSearchParams: () => h.params }));
vi.mock("@/store/device", () => {
  const state = { branch: { day_end_time: "02:01" }, session: { permissions: [] } };
  return { useDeviceStore: Object.assign((sel: (s: typeof state) => unknown) => sel(state), { getState: () => state }), usePosCan: () => (...codes: string[]) => codes.some((c) => !h.lacks.includes(c)) };
});
vi.mock("@/store/catalog", () => {
  const state = { paymentMethods: [], catalog: { business: { currency: "PKR", get settings() { return h.settings; } } } };
  return { useCatalogStore: Object.assign((sel: (s: typeof state) => unknown) => sel(state), { getState: () => state }) };
});
vi.mock("@/lib/barcode", () => ({ scannerConfig: () => ({ enabled: true, beep: false }) }));
vi.mock("@/components/pos/scanner", () => ({
  useBarcodeScanner: (o: { enabled: boolean; onScan: (code: string) => void }) => { h.scanner.enabled.push(o.enabled); h.scanner.onScan = o.onScan; },
  playScanTone: () => {},
}));
vi.mock("@/lib/sync", () => ({ isOnline: () => true }));
vi.mock("@/lib/print", () => ({
  hasPrinter: () => false, printJob: vi.fn(), receiptLines: () => [], paymentSlipLines: () => [], toastPrintFailed: vi.fn(),
  orderSlipLines: vi.fn((_o: unknown, items: { quantity: number; name: string; instead?: string[] }[]) => items.flatMap((i) => [{ text: `${i.quantity}  ${i.name}` }, ...(i.instead ?? []).map((w) => ({ text: `Instead of: ${w}` }))])),
}));
vi.mock("@/components/pos/shell", () => ({ PosShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/pos/receipt-dialog", () => ({ ReceiptDialog: ({ receipt }: { receipt: { receipt_number?: string } | null }) => (receipt ? <div>Receipt {receipt.receipt_number}</div> : null) }));
vi.mock("@/components/pos/dialogs", () => ({ ReasonDialog: () => null }));
vi.mock("@/components/approval", () => ({ useApproval: () => ({ run: (fn: (pin?: string) => Promise<unknown>, label?: string) => { h.labels.push(label); return fn(h.pin); }, dialog: null }) }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: (path: string, opts?: { query?: Record<string, unknown> }) => h.api!(path, opts?.query) }));
vi.mock("@/lib/pos-actions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/pos-actions")>()),
  listLocalOrders: () => h.listLocal(),
  refreshOrdersFromServer: () => h.refreshServer(),
  storeServerOrder: async (o: Order) => { h.stored.push(o); return asLocal(o); },
  serverToLocal: (o: Order) => asLocal(o),
  findLocalOrder: (code: string) => h.findLocal(code),
  fetchFullOrder: (id: string) => h.fetchFull(id),
  fetchReceipt: vi.fn(), refundOrder: vi.fn(), reopenOrder: vi.fn(), resumeOrder: vi.fn(), voidOrder: vi.fn(), completeOrder: vi.fn(),
}));

/** Enough of the till's copy for the dialog: the lines come from the order's items, as serverToLocal makes them. */
function asLocal(o: Order): LocalOrder {
  return {
    id: o.id, label: o.label, status: o.status, order_type: o.order_type, payment_status: o.payment_status, total_minor: o.total_minor, paid_minor: o.paid_minor, created_at: o.created_at,
    receipt_number: o.receipt_number, till_serial: o.till_serial ?? null, business_day: o.business_day, payments: [], payment_method_summary: o.payment_method_summary ?? null,
    lines: (o.items ?? []).map((i) => ({ key: i.id, name: i.name, unit_price_minor: i.unit_price_minor, quantity: Number(i.quantity), modifiers: [], tax_rate: 0, tax_inclusive: false })),
  } as unknown as LocalOrder;
}

const summary = { id: "o-9", label: "#42", status: "paid", order_type: "takeaway", payment_status: "paid", total_minor: 250000, paid_minor: 250000, created_at: "2026-11-05T13:00:00Z", receipt_number: "261105-MAIN-42", item_count: 2 } as unknown as Order;
const full = { ...summary, items: [{ id: "i-1", name: "Chicken karahi", unit_price_minor: 200000, quantity: "1", status: "pending" }, { id: "i-2", name: "Naan", unit_price_minor: 25000, quantity: "2", status: "pending" }], discounts: [] } as unknown as Order;

import OrdersPage from "./page";
import { orderSlipLines, printJob } from "@/lib/print";
import { kindOf } from "@/lib/order-slip";
import { noteUnprinted, unprintedFor } from "@/lib/held-slips";
import { completeOrder, refundOrder, reopenOrder } from "@/lib/pos-actions";
import { businessDayFor } from "@/lib/business-day";
import { ApiError } from "@/lib/api";

const refreshButton = () => screen.getByRole("button", { name: /Refresh/ });

beforeEach(() => {
  h.scanner.enabled.length = 0;
  h.scanner.onScan = null;
  h.stored.length = 0;
  h.lacks = [];
  h.pin = undefined;
  h.labels.length = 0;
  h.findLocal = async () => null;
  h.settings = {};
  h.params = new URLSearchParams();
  vi.mocked(refundOrder).mockReset();
  vi.mocked(reopenOrder).mockReset();
  vi.mocked(completeOrder).mockReset();
  h.listLocal = async () => [];
  h.refreshServer = async () => undefined;
  h.api = async (path) => {
    if (path === "/orders") return { data: [summary] };
    if (path === "/orders/o-9") return full;
    throw new Error(`unexpected ${path}`);
  };
});

describe("a scanned receipt from another day (review R2)", () => {
  it("fetches the whole order, stores it and lists what was sold", async () => {
    render(<OrdersPage />);
    await act(async () => h.scanner.onScan!("261105-MAIN-42"));
    expect(await screen.findByText("Order #42")).toBeInTheDocument();
    expect(h.stored).toEqual([full]);
    expect(screen.getByText(/Chicken karahi/)).toBeInTheDocument();
    expect(screen.getByText("Naan")).toBeInTheDocument();
    expect(screen.getByText(/2 × Rs 250/)).toBeInTheDocument();
    expect(screen.queryByText("Line details not cached on this till.")).toBeNull();
  });

  it("still opens the order from the summary row when the whole order cannot be fetched", async () => {
    h.api = async (path) => { if (path === "/orders") return { data: [summary] }; throw new Error("timeout"); };
    render(<OrdersPage />);
    await act(async () => h.scanner.onScan!("261105-MAIN-42"));
    expect(await screen.findByText("Order #42")).toBeInTheDocument();
    expect(h.stored).toEqual([summary]);
  });
});

describe("Refresh and the scanner (review R31)", () => {
  it("stops spinning when the till's own storage cannot be read", async () => {
    h.listLocal = async () => { throw new Error("The database is not open (private window)"); };
    render(<OrdersPage />);
    await waitFor(() => expect(refreshButton()).toBeEnabled());
    await act(async () => refreshButton().click());
    await waitFor(() => expect(refreshButton()).toBeEnabled());
  });

  it("keeps taking scans while the list refreshes", async () => {
    let finish = () => {};
    h.refreshServer = () => new Promise<void>((resolve) => { finish = resolve; });
    render(<OrdersPage />);
    await waitFor(() => expect(refreshButton()).toBeDisabled()); // the first refresh is running
    expect(h.scanner.enabled.at(-1)).toBe(true);
    await act(async () => finish());
    await waitFor(() => expect(refreshButton()).toBeEnabled());
    expect(h.scanner.enabled.at(-1)).toBe(true);
  });
});

const today = businessDayFor("02:01");
const row = (over: Partial<LocalOrder> = {}): LocalOrder => ({ ...asLocal(full), business_day: today, ...over }) as LocalOrder;
async function openRow(o: LocalOrder) {
  h.listLocal = async () => [o];
  render(<OrdersPage />);
  fireEvent.click(screen.getByRole("tab", { name: /All/ }));
  fireEvent.click(await screen.findByText(o.label && o.label !== "draft" ? o.label : /^(Held|Draft) /));
}

describe("Refund and Reopen for a cashier (QA T11)", () => {
  // They were hidden from a role without orders.refund or REOPEN_ORDER, so not even a manager's PIN could do them.
  it("shows both on a paid order and sends the manager's PIN with the reopen", async () => {
    h.lacks = ["orders.refund", "shifts.any", "REOPEN_ORDER"];
    h.pin = "4321";
    vi.mocked(reopenOrder).mockResolvedValue({ label: "#42" } as never);
    await openRow(row());
    expect(screen.getByRole("button", { name: /^Refund/ })).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Reopen/ })); });
    expect(reopenOrder).toHaveBeenCalledWith("o-9", "4321");
    expect(h.labels.at(-1)).toBe("Reopen #42");
  });
});

describe("a refund pressed again after a timeout (web-till#5)", () => {
  it("sends the same refund id, so the server records it once", async () => {
    vi.mocked(refundOrder).mockRejectedValue(new ApiError("network", "Request timed out", 0));
    await openRow(row());
    fireEvent.click(screen.getByRole("button", { name: /^Refund/ }));
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Cold food" } });
    const press = () => act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Refund Rs/ })); });
    await press();
    await press();
    const ids = vi.mocked(refundOrder).mock.calls.map((c) => c[5]);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBeTruthy();
    expect(ids[1]).toBe(ids[0]);
  });
});

describe("a reopened order paid above its new total (QA T5)", () => {
  // Refunds needed a settled order and Void refused a paid one: the order stayed open, blocking the shift close.
  it("refunds the excess, then offers Complete, which closes it and shows the receipt", async () => {
    const overpaid = row({ status: "served", payment_status: "paid", total_minor: 200000, paid_minor: 250000 });
    vi.mocked(refundOrder).mockResolvedValue({ local: { ...overpaid, paid_minor: 200000 } } as never);
    vi.mocked(completeOrder).mockResolvedValue({ local: { ...overpaid, paid_minor: 200000, status: "closed" }, receipt: { receipt_number: "261105-MAIN-42" } } as never);
    await openRow(overpaid);
    // D6 of the canteen speed work: Complete stays in the row, disabled with the reason, until the excess is refunded.
    expect(screen.getByRole("button", { name: /Complete/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /Refund overpaid/ }));
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Naan taken off" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Refund Rs 500/ })); });
    // The last argument: the stock is not put back (a refund keeps it out as waste unless the manager says the order
    // was cancelled before it was made, owner's rule of 30 Dec 2026).
    expect(refundOrder).toHaveBeenCalledWith("o-9", 50000, "cash", "Naan taken off", undefined, expect.any(String), undefined, false);
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: /Complete/ })); });
    expect(completeOrder).toHaveBeenCalledWith("o-9");
    expect(await screen.findByText("Receipt 261105-MAIN-42")).toBeInTheDocument();
  });

  it("offers Complete at once when the total fell to exactly what was paid", async () => {
    await openRow(row({ status: "served", total_minor: 250000, paid_minor: 250000 }));
    expect(screen.getByRole("button", { name: /Complete/ })).toBeInTheDocument();
  });
});

describe("a receipt printed offline, scanned (QA T12)", () => {
  // Its barcode is the till serial: "Not a receipt" on Orders, an attach-this-code dialog on Sell.
  it("finds today's order by its till serial on this till", async () => {
    h.listLocal = async () => [row({ label: "#43", till_serial: "T1-007", receipt_number: "261105-MAIN-43" })];
    render(<OrdersPage />);
    await act(async () => h.scanner.onScan!("T1-007"));
    expect(await screen.findByText("Order #43")).toBeInTheDocument();
  });

  it("asks the server for it across days when the till does not have it, and opens only the exact till serial", async () => {
    const queries: unknown[] = [];
    const old = { ...summary, id: "o-8", label: "#12", till_serial: "T1-007", business_day: "2026-11-01" } as unknown as Order;
    h.api = async (path, query) => {
      if (path === "/orders") { queries.push(query); return { data: [{ ...summary, id: "o-x", till_serial: "T1-0071" }, old] }; }
      if (path === "/orders/o-8") return { ...old, items: [] };
      throw new Error(`unexpected ${path}`);
    };
    render(<OrdersPage />);
    await act(async () => h.scanner.onScan!("t1-007"));
    expect(await screen.findByText("Order #12")).toBeInTheDocument();
    expect(queries).toEqual([{ q: "t1-007", all_days: true }]);
  });

  it("opens an order that never reached the server from the till's own copy, whatever day it is from", async () => {
    h.findLocal = async () => row({ label: "T1-003", till_serial: "T1-003", business_day: "2026-11-01", local_only: true });
    render(<OrdersPage />);
    await act(async () => h.scanner.onScan!("T1-003"));
    expect(await screen.findByText("Order T1-003")).toBeInTheDocument();
  });
});

describe("a sale the server rejected (QA K10)", () => {
  it("reads Rejected with the reason, not Paid beside it, and is left out of the Paid tab", async () => {
    h.listLocal = async () => [row({ label: "T1-004", sync_status: "rejected", sync_error: "day.locked" }), row({ id: "o-2", label: "#5" })];
    render(<OrdersPage />);
    fireEvent.click(screen.getByRole("tab", { name: /All/ }));
    const card = (await screen.findByText("T1-004")).closest("button")!;
    expect(card).toHaveTextContent("Rejected");
    expect(card).toHaveTextContent("day.locked");
    expect(card).toHaveTextContent("Paid on this till only");
    expect(card.textContent).not.toMatch(/Paid(?! on this till)/);
    expect(screen.getByRole("tab", { name: /Paid/ })).toHaveTextContent(/1$/);
  });
});

describe("the order cards (roles QA, 6 Nov 2026)", () => {
  // Every order known only from the server's summary row read "? items", and two cards stretched to fill the screen.
  it("count the items the server's row reports, and keep their own height", async () => {
    h.listLocal = async () => [row({ lines: [], item_count: 3 }), row({ id: "o-2", label: "#6", item_count: 1 })];
    render(<OrdersPage />);
    fireEvent.click(screen.getByRole("tab", { name: /All/ }));
    const card = (await screen.findByText("#42")).closest("button")!;
    expect(card).toHaveTextContent("3 items");
    expect((await screen.findByText("#6")).closest("button")).toHaveTextContent("2 items"); // its own two lines
    expect(card.parentElement).toHaveClass("content-start");
  });
});

describe("held orders (QA T13)", () => {
  it("are named by state and time, not all \"draft\"", async () => {
    h.listLocal = async () => [row({ label: "draft", status: "held", created_at: "2026-11-05T13:00:00Z" })];
    render(<OrdersPage />);
    expect(await screen.findByText(/^Held \d/)).toBeInTheDocument();
    expect(screen.queryByText("draft")).toBeNull();
  });
});

// Owner's request, 22 Dec 2026: the simple Home's Preparing, Unpaid, Paid and Waiters buttons open this screen on that
// state (?show=) or waiter (?waiter=). An order kept "Unpaid, pay later" or completed unpaid is under Unpaid, never Paid.
describe("the simple till's states, opened from Home", () => {
  const row = (id: string, label: string, status: string, paid: number, total: number, waiter?: string) => ({
    id, label, status, order_type: "dine_in", payment_status: paid >= total ? "paid" : paid > 0 ? "partial" : "unpaid", total_minor: total, paid_minor: paid,
    created_at: "2026-12-22T10:00:00Z", payments: [], lines: [], waiter_id: waiter ?? null, waiter_name: waiter ? `Waiter ${waiter}` : null,
  }) as unknown as LocalOrder;
  const rows = [
    row("a", "#1", "preparing", 0, 1000, "w1"),
    row("b", "#2", "ready", 1000, 1000, "w2"),
    row("c", "#3", "closed", 0, 1500, "w1"),
    row("d", "#4", "closed", 2000, 2000, "w2"),
    row("e", "#5", "voided", 0, 500),
  ];
  /** The labels of the order cards in the list on the left. */
  const listed = () => [...screen.getByRole("navigation", { name: "Order list" }).querySelectorAll("[data-testid=order-name]")].map((s) => s.textContent);
  const open = (query: string) => {
    h.settings = { "pos.simple_mode": true };
    h.params = new URLSearchParams(query);
    h.listLocal = async () => rows;
    render(<OrdersPage />);
  };

  it("Unpaid lists every order that still owes money, open or completed", async () => {
    open("show=unpaid");
    await waitFor(() => expect(listed()).toEqual(["#1", "#3"]));
    expect(screen.getByRole("combobox", { name: "Order state" })).toHaveValue("unpaid");
  });
  it("Paid leaves out an order completed unpaid", async () => {
    open("show=paid");
    await waitFor(() => expect(listed()).toEqual(["#4"]));
  });
  it("Preparing lists what is in the kitchen", async () => {
    open("show=preparing");
    await waitFor(() => expect(listed()).toEqual(["#1"]));
  });
  it("a waiter from the Waiters screen filters every state, not only Open", async () => {
    open("show=all&waiter=w1");
    await waitFor(() => expect(listed()).toEqual(["#1", "#3"]));
    expect(screen.getByRole("combobox", { name: "Waiter" })).toHaveValue("w1");
  });
});

describe("the Token button and what saves sent with no slip (review of 22 Dec 2026)", () => {
  const line = (name: string, quantity: number, sent_at: string) => ({ key: `k-${name}`, id: `i-${name}`, product_id: `p-${name}`, name, unit_price_minor: 10000, quantity, modifiers: [], tax_rate: 0, tax_inclusive: false, sent: true, sent_at, sent_quantity: quantity, status: "sent" });
  const order = { id: "o-7", label: "#7", status: "preparing", order_type: "dine_in", payment_status: "unpaid", total_minor: 40000, paid_minor: 0, created_at: "2026-12-22T10:00:00Z", payments: [],
    lines: [line("Zinger", 1, "2026-12-22T10:00:00Z"), line("Fries", 2, "2026-12-22T10:00:30Z"), line("Naan", 1, "2026-12-22T10:05:00Z")] } as unknown as LocalOrder;

  it("prints them with the add-on rows and clears the note, so Pay does not print them again", async () => {
    localStorage.removeItem("easalpha.till.unprinted");
    noteUnprinted("o-7", { [kindOf(line("Fries", 1, ""))]: { paper: 0, sent: 2 } }); // the payment page's save sent the fries with no slip
    vi.mocked(printJob).mockReset().mockResolvedValue({ ok: true, via: "desktop" });
    h.settings = { "pos.simple_mode": true };
    h.params = new URLSearchParams("focus=o-7");
    h.listLocal = async () => [order];
    render(<OrdersPage />);
    fireEvent.click(await screen.findByRole("button", { name: /^Print (token|update)$/ }));
    await waitFor(() => expect(printJob).toHaveBeenCalledTimes(1));
    const text = vi.mocked(printJob).mock.calls[0][0].lines.map((l) => (l as { text?: string }).text).join("\n");
    expect(text).toBe("1  Naan\n2  Fries"); // the latest round, and the fries the kitchen has no paper for
    await waitFor(() => expect(unprintedFor("o-7")).toBeNull());
  });

  // Review of 22 Dec 2026 (slips-2): the slip of a size change failed; printed again from here, it said nothing of the
  // old size, and the kitchen made the new pizza as well as the old one.
  it("says what a changed line replaced, as the slip that failed would have, on an add-on slip", async () => {
    localStorage.removeItem("easalpha.till.unprinted");
    const large = { ...line("Pizza (Large)", 1, "2026-12-22T10:00:00Z"), product_id: "p-pizza", variant_id: "v-large" };
    const small = { ...line("Pizza (Small)", 1, "2026-12-22T09:50:00Z"), product_id: "p-pizza", variant_id: "v-small" };
    noteUnprinted("o-8", { [kindOf(large)]: { paper: 0, sent: 1, instead: [{ line: small.id, kind: kindOf(small), quantity: 1, name: "Pizza (Small)" }] } });
    vi.mocked(printJob).mockReset().mockResolvedValue({ ok: true, via: "desktop" });
    h.settings = { "pos.simple_mode": true };
    h.params = new URLSearchParams("focus=o-8");
    h.listLocal = async () => [{ ...order, id: "o-8", label: "#8", lines: [large] } as unknown as LocalOrder];
    render(<OrdersPage />);
    fireEvent.click(await screen.findByRole("button", { name: /^Print (token|update)$/ })); // its only line: no add-on round by time
    await waitFor(() => expect(printJob).toHaveBeenCalledTimes(1));
    const text = vi.mocked(printJob).mock.calls[0][0].lines.map((l) => (l as { text?: string }).text).join("\n");
    expect(text).toBe("1  Pizza (Large)\nInstead of: 1 Pizza (Small)");
    expect(vi.mocked(orderSlipLines).mock.calls.at(-1)?.[2]).toMatchObject({ addon: true });
    await waitFor(() => expect(unprintedFor("o-8")).toBeNull());
  });

  it("keeps the note when the slip did not print", async () => {
    localStorage.removeItem("easalpha.till.unprinted");
    noteUnprinted("o-7", { [kindOf(line("Fries", 1, ""))]: { paper: 0, sent: 2 } });
    vi.mocked(printJob).mockReset().mockResolvedValue({ ok: false, via: "desktop", error: "Paper out" });
    h.settings = { "pos.simple_mode": true };
    h.params = new URLSearchParams("focus=o-7");
    h.listLocal = async () => [order];
    render(<OrdersPage />);
    fireEvent.click(await screen.findByRole("button", { name: /^Print (token|update)$/ }));
    await waitFor(() => expect(printJob).toHaveBeenCalledTimes(1));
    expect(unprintedFor("o-7")).not.toBeNull();
  });
});

describe("an order's lines, age and day on the simple screen (A3, A4, A7 of the canteen speed work, 22 Dec 2026)", () => {
  const today = businessDayFor("02:01");
  const open = (rows: LocalOrder[]) => {
    h.settings = { "pos.simple_mode": true };
    h.params = new URLSearchParams();
    h.listLocal = async () => rows;
    render(<OrdersPage />);
  };
  const tablet = (id: string, extra: Partial<LocalOrder> = {}) => ({
    id, label: `#${id}`, status: "preparing", order_type: "dine_in", payment_status: "unpaid", total_minor: 250000, paid_minor: 0, created_at: new Date().toISOString(), business_day: today,
    payments: [], lines: [], item_count: 2, table_code: "5", waiter_name: "Bilal", ...extra,
  }) as unknown as LocalOrder;

  it("fetches and shows the lines of an order known only from a summary row, saying Loading items meanwhile", async () => {
    let give!: (o: LocalOrder) => void;
    h.fetchFull = (id) => new Promise((r) => { give = (o) => r({ ...o, id }); });
    open([tablet("t1")]);
    await screen.findByText("Loading items…");
    await act(async () => { give(asLocal({ ...full, id: "t1" })); });
    await screen.findByText("Chicken karahi");
    expect(screen.queryByText(/Line details not cached/)).toBeNull();
  });

  it("says the lines are not cached only when the fetch gives nothing", async () => {
    h.fetchFull = async () => null;
    open([tablet("t2")]);
    await screen.findByText("Line details not cached on this till.");
  });

  it("Take payment opens the Quick Pay popup once, however many times it is tapped, and More options goes to the payment page", async () => {
    const push = vi.fn();
    h.router = { replace: () => {}, push };
    h.fetchFull = async () => null;
    open([tablet("t3")]);
    const pay = await screen.findByRole("button", { name: /^Pay Rs/ });
    fireEvent.click(pay);
    fireEvent.click(pay);
    expect(await screen.findAllByTestId("quick-pay")).toHaveLength(1);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /More options/ })); });
    await waitFor(() => expect(push).toHaveBeenCalledWith("/pos?order=t3&pay=1"));
    expect(push).toHaveBeenCalledTimes(1);
    h.router = { replace: () => {}, push: () => {} };
  });

  it("tags an order still open from an earlier day as carried over and colours its age red", async () => {
    open([tablet("old", { business_day: "2026-01-01", created_at: "2026-01-01T10:00:00Z" }), tablet("fresh")]);
    const list = await screen.findByRole("navigation", { name: "Order list" });
    await waitFor(() => expect(within(list).getAllByText("From 1 Jan 2026")).toHaveLength(1));
    const ages = within(list).getAllByText(/min|just now| d /).filter((el) => el.hasAttribute("data-age"));
    expect(ages.map((el) => el.getAttribute("data-age"))).toEqual(["red", "normal"]);
  });
});
