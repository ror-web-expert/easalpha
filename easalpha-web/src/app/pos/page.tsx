"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { keyName, tillKey, useKeyName } from "@/lib/till-keys";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useCartStore, type Cart, type CartCustomer } from "@/store/cart";
import { useCatalogStore } from "@/store/catalog";
import { useDeviceStore, usePosCan } from "@/store/device";
import { ApiError, errorMessage } from "@/lib/api";
import type { Deal, DiningTable, Order, PaymentInput, Product, QuickAddItem, Receipt, Variant } from "@/lib/types";
import type { BarcodeMatch } from "@/lib/barcode";
import { attachDiscounts, displaySettings, menuPriced, priceFor, productDiscountFields, repriceLines, sameServerItem, taxFor, withLabel, withTaxChoice, type CartLine, lineExtras } from "@/lib/pricing";
import { holdOrder, payOrder, payStep, saveOrder, loadOrderForEdit, completeUnpaid, applyTaxChoice, applyServerDiscount, syncForPayment, TotalChangedError, regularPricing, fetchFullOrder, resumeOrder, voidOrder } from "@/lib/pos-actions";
import type { LocalOrder } from "@/lib/db";
import { businessDayFor } from "@/lib/business-day";
import { dealChoicesFromParts } from "@/lib/deal-choices";
import { ageThresholds, inView, type OrderView, waiterCounts } from "@/lib/order-views";
import { useOrdersFeed, useSelectedOrder } from "@/lib/orders-feed";
import { OrdersList, orderName, PanelFilters } from "@/components/pos/orders-list";
import { OrderDetail, readPalette, type Palette } from "@/components/pos/order-detail";
import { QuickPay, type QuickPayResult } from "@/components/pos/quick-pay";
import { useOrderActions } from "@/components/pos/use-order-actions";
import { useTillReadyAlert } from "@/components/pos/ready-alert";
import { useSyncStore } from "@/store/sync";
import { useCustomerStore } from "@/store/customers";
import { settingBool, allowedOrderTypes, confirmationPopup, customerRequired, directUnpaidAllowed, ORDER_TYPE_LABELS, orderTakerOptions, orderTakerRequired, payableTotals, roundsCash, startingOrderType, printsFor, tableRequired } from "@/lib/pos-rules";
import { useStaffStore } from "@/store/staff";
import { hasPrinter, orderSlipLines, paymentSlipLines, printJob, receiptLines, type SlipItem, type SlipOrder, toastPrintFailed } from "@/lib/print";
import { slipState, type SlipState } from "@/lib/order-slip";
import { dropUnprinted, moveUnprinted, unprintedFor } from "@/lib/held-slips";
import { formatMoney } from "@/lib/money";
import { titleCase, uuid } from "@/lib/utils";
import { customerDetails, rememberRecentCustomer, toCartCustomer } from "@/lib/pos-customers";
import { totalsWithCharges } from "@/lib/pos-charges";
import { approvalWhat } from "@/lib/pos-approval";
import { useApproval } from "@/components/approval";
import { PosShell } from "@/components/pos/shell";
import { ItemGrid } from "@/components/pos/item-grid";
import { QuickAddBar } from "@/components/pos/quick-add-bar";
import { ModifierSheet } from "@/components/pos/modifier-sheet";
import { useTillScanner } from "@/components/pos/scanner";
import { OrderPanel, OrderTypeSwitch } from "@/components/pos/order-panel";
import { SimpleSell } from "@/components/pos/simple-sell";
import { SimpleConfirmed, type ConfirmedInfo } from "@/components/pos/simple-confirmed";
import { PaymentDialog, type TaxChoiceInput } from "@/components/pos/payment-dialog";
import { ReceiptDialog } from "@/components/pos/receipt-dialog";
import { applyManualDiscount, removeDiscount, savedLineId } from "@/lib/pos-discounts";
import { areaCatalog, saveOrderOf, setFavourite } from "@/lib/till-menu";
import { CustomerDialog, OpenItemDialog, PriceOverrideDialog, StaffMealDialog, TablePicker, WaiterPicker } from "@/components/pos/dialogs";
import { useDeliveryAddress } from "@/components/pos/delivery-address";
import { afterCustomerChange, typedAddress } from "@/lib/delivery-address";
import { Button, Dialog, EmptyState, Field, PinDialog, Textarea } from "@/components/ui";
import { toast } from "@/store/toast";
import { BillPreviewDialog } from "@/components/pos/bill-preview";
import { Package } from "lucide-react";

type PinOpts = { pin?: string; approver_pin?: string };
/** What picking a waiter carries on with, when a missing waiter stopped it. */
type AfterWaiter = "place" | "pay" | "hold" | null;

/** The till's keys (E2), as the "?" button lists them. */
const KEYS: [string, string][] = [["F1", "New order (clears the cart)"], ["F2", "Search the menu"], ["F3", "Customer"], ["F4", "Hold order"], ["F6", "Waiter"], ["F7", "Orders panel"], ["F8", "Place Order, or pay the order picked in the Orders panel"], ["F9", "Print bill"], ["F10", "Pay"], ["Enter", "In the Orders search: open the first match"], ["Esc", "Back to the menu"], ["?", "This list"]];

/** localStorage: whether the left column of the New order screen shows the menu or the running orders. */
const LEFT_PANE_KEY = "easalpha.pos.leftPane";
/** localStorage: the selling area picked on this till ("all" for every area). */
const AREA_KEY = "easalpha.pos.area";

function SellScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const catalog = useCatalogStore((s) => s.catalog);
  const tables = useCatalogStore((s) => s.tables);
  const refreshTables = useCatalogStore((s) => s.refreshTables);
  const refreshCatalog = useCatalogStore((s) => s.refresh);
  const session = useDeviceStore((s) => s.session);
  const can = usePosCan();
  const { cart, reset, load, patch, addLine: addCartLine, updateLine, removeLine, restoreLine, setQty } = useCartStore();
  // Every new line follows the order's tax choice (No Tax, or a linked account's rate), as the server prices it: an
  // item added after the choice showed its own rate on the till (29 Dec 2026 review).
  const addLine = (line: Omit<CartLine, "key">) => addCartLine(withTaxChoice(line, cart, catalog));
  // The cart as it will be charged. Offline the till takes a regular customer's discount off itself (pos-regular), so
  // the panel, the bill and the payment screen show the figure the server will ask for once the order syncs.
  const syncStatus = useSyncStore((s) => s.status);
  const savedCustomers = useCustomerStore((s) => s.byId);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- regularPricing reads the sync status, catalog and saved customers from their stores
  const shownCart = useMemo(() => regularPricing(cart), [cart, catalog, syncStatus, savedCustomers]);
  const { run, dialog: pinDialog, open: approvalOpen } = useApproval();
  const searchRef = useRef<HTMLInputElement>(null);
  const [product, setProduct] = useState<Product | null>(null);
  const [deal, setDeal] = useState<Deal | null>(null);
  /** Variant a Quick Add item named, pre-selected when its product still needs the modifier sheet. */
  const [quickVariant, setQuickVariant] = useState<string | null>(null);
  // A scanned pack (6 cans) or a scale label's weight opens the options sheet on that quantity instead of 1.
  const [quickQty, setQuickQty] = useState<number | null>(null);
  // A scanned price label that still needs a size or an option: the line it makes charges this price (withLabel).
  const [quickLabel, setQuickLabel] = useState<number | null>(null);
  // A scanned code opened the size page: the scanner's late Enter, just after, is not the cashier's choice.
  const [scanOpened, setScanOpened] = useState(false);
  const [editing, setEditing] = useState<CartLine | null>(null);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);
  /** Settings, Order rules, "Ask the order type": the new cart that has been answered. */
  const [typeFor, setTypeFor] = useState<string | null>(null);
  const nameKey = useKeyName();
  const [waiterOpen, setWaiterOpen] = useState(false);
  const [openItem, setOpenItem] = useState(false);
  const [override, setOverride] = useState<CartLine | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [staffOpen, setStaffOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [billOpen, setBillOpen] = useState(false);
  const [receipt, setReceipt] = useState<{ receipt: Receipt; change: number; offline: boolean } | null>(null);
  // Simple mode phase 5: the full-screen ORDER CONFIRMED page (05-order-confirmed.html) in place of the receipt popup.
  const [confirmed, setConfirmed] = useState<ConfirmedInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState("");
  // SPEC REQUIRE_PIN_FOR_ORDER_UPDATE: the user's own PIN, asked once per reopened order and reused for the payment save.
  const [orderPin, setOrderPin] = useState<string | undefined>();
  const [pinAsk, setPinAsk] = useState<{ resolve: (pin: string | null) => void } | null>(null);
  // The server's amount due from the last "Total updated" stop: the cashier has seen it, so the next press pays it.
  const seenDue = useRef<{ id: string; due: number } | null>(null);
  // B, C, D of the canteen speed work (22 Dec 2026): the running orders beside the menu, the order detail in the menu's
  // place and the Quick Pay popup, so a waiter's order is found, printed, paid and completed with no page change.
  const branch = useDeviceStore((s) => s.branch);
  const paymentMethods = useCatalogStore((s) => s.paymentMethods);
  const today = businessDayFor(branch?.day_end_time);
  const feed = useOrdersFeed(today);
  useTillReadyAlert(feed.rows);
  const { sel: selOrder, setSel: setSelOrder, loadingLines } = useSelectedOrder(feed.rows);
  const [leftPane, setLeftPaneState] = useState<"menu" | "orders">("menu");
  // The choice is the till's, kept between orders and restarts (B1).
  useEffect(() => { try { if (localStorage.getItem(LEFT_PANE_KEY) === "orders") setLeftPaneState("orders"); } catch {} }, []);
  const setLeftPane = useCallback((p: "menu" | "orders") => { setLeftPaneState(p); try { localStorage.setItem(LEFT_PANE_KEY, p); } catch {} }, []);
  const [ordersQ, setOrdersQ] = useState("");
  const [ordersType, setOrdersType] = useState("all");
  const [ordersView, setOrdersView] = useState<OrderView>("open");
  const [ordersWaiter, setOrdersWaiter] = useState<string | null>(null);
  const ordersSearchRef = useRef<HTMLInputElement>(null);
  const [quickPay, setQuickPay] = useState<LocalOrder | null>(null);
  /** What the waiter picker interrupted: picking one carries on with it. */
  const afterWaiter = useRef<AfterWaiter>(null);
  const [keysOpen, setKeysOpen] = useState(false);
  const [palette, setPalette] = useState<Palette>("arfa");
  useEffect(() => { setPalette(readPalette()); }, []);
  const [viewReceipt, setViewReceipt] = useState<Receipt | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  const settings = catalog?.business.settings;
  const currency = catalog?.business.currency;
  const display = displaySettings(settings);
  // T3/F3: where a delivery goes, with its zone's charge.
  const deliveryAddress = useDeliveryAddress({ onChooseCustomer: () => setCustomerOpen(true), currency });
  const perms = session?.permissions;
  const staffType = session?.membership?.staff_type;
  // Settings, Point of Sale, Order Taker (docs/FLOWS.md): one till, many waiters. The till picks
  // the waiter who took the order; a type the owner marked goes nowhere without one. The picker lists the branch's
  // active order takers from the till's own staff list, so it works offline.
  const staff = useStaffStore((s) => s.staff);
  const recentWaiters = useStaffStore((s) => s.recent);
  const refreshStaff = useStaffStore((s) => s.refresh);
  const waiterRequired = orderTakerRequired(settings, cart.order_type);
  const waiterOptions = useMemo(() => orderTakerOptions(staff, { branchId: catalog?.branch?.id, recent: recentWaiters, me: session?.membership && session.user ? { id: session.membership.id, name: session.user.name, staff_type: staffType, role: session.membership.role?.name } : null }), [staff, recentWaiters, catalog?.branch?.id, session, staffType]);
  // The Orders panel's filters (owner's request, 31 Dec 2026): Open is the running orders; Unpaid, Paid and All reach the day's others.
  const panelRows = useMemo(() => (ordersView === "open" ? feed.open : feed.rows.filter((o) => inView(o, ordersView))), [feed.open, feed.rows, ordersView]);
  const panelWaiters = useMemo(() => waiterCounts(panelRows, waiterOptions), [panelRows, waiterOptions]);
  const panelOrders = useMemo(() => (ordersWaiter ? panelRows.filter((o) => o.waiter_id === ordersWaiter) : panelRows), [panelRows, ordersWaiter]);
  // SPEC "Take Orders": SALES_WALKIN / SALES_TAKEAWAY / SALES_DELIVERY gate the type switch.
  const allowedTypes = useMemo(() => allowedOrderTypes(perms), [perms]);
  // SPEC reopen flow: which edit controls this user may use on a reopened order.
  const reopened = !!cart.reopened;
  const canRemove = !reopened || can("DELETE_ORDER_ITEM");
  // Review 3.8: a removed line can be put back for five seconds (the bin button, or stepping the quantity to zero).
  const removeWithUndo = (key: string) => {
    const index = cart.lines.findIndex((l) => l.key === key);
    const line = cart.lines[index];
    if (!line) return;
    const orderId = cart.id;
    removeLine(key);
    toast.undo(`${line.quantity > 1 ? `${line.quantity} × ` : ""}${line.name} removed`, () => { if (useCartStore.getState().cart.id === orderId) restoreLine(line, index); });
  };
  const qtyWithUndo = (key: string, qty: number) => (qty <= 0 ? removeWithUndo(key) : setQty(key, qty));
  // Review 3.9: discounts and charges show only to roles allowed to give them; the server checks the same codes.
  const canDiscount = can("discounts.apply");
  const canCharge = can("prices.override");
  const canDecrease = !reopened || can("MODIFY_REOPEN_DECREASE_QTY");
  const needsPin = reopened && can("REQUIRE_PIN_FOR_ORDER_UPDATE");
  // SPEC "Direct Unpaid Orders": never for a reopened order.
  const unpaidOk = directUnpaidAllowed(settings, perms, staffType) && !reopened;
  // Lines loaded from the server or an older cache carry no product discount; copy it from the catalog so totals match.
  const loadCart = useCallback((c: Parameters<typeof load>[0]) => load({ ...c, lines: attachDiscounts(c.lines, useCatalogStore.getState().catalog) }), [load]);

  // ?order=<id> opens an existing order (from the orders tab / table picker / reopen)
  useEffect(() => {
    const id = params.get("order");
    if (!id) return;
    // &pay=1: the simple Orders screen's "Take payment" goes straight to the payment page once the order is loaded.
    const wantPay = !!params.get("pay");
    loadOrderForEdit(id).then((c) => { setOrderPin(undefined); loadCart(c); router.replace("/pos"); if (wantPay) setPayOpen(true); }).catch((e) => toast.error("Could not open order", errorMessage(e)));
  }, [params, loadCart, router]);
  // ?tables=1: the dashboard's More, Tables: the table screen opens over the order.
  useEffect(() => { if (params.get("tables")) { setTableOpen(true); router.replace("/pos"); } }, [params, router]);
  useEffect(() => { if (settings?.default_order_type) useCartStore.setState({ defaultType: startingOrderType(settings.default_order_type) }); }, [settings?.default_order_type]);
  // A waiter on a tablet is the waiter: a fresh, empty order starts under their own name (they can change it).
  useEffect(() => {
    if (staffType !== "order_taker" || cart.saved || cart.waiter_id || cart.lines.length || !session?.membership?.id) return;
    patch({ waiter_id: session.membership.id, waiter_name: session.user?.name ?? null });
  }, [staffType, cart.saved, cart.waiter_id, cart.lines.length, cart.id, session, patch]);
  // A new cart never sits on a type the user may not take.
  useEffect(() => {
    if (cart.saved || !allowedTypes.length || allowedTypes.includes(cart.order_type)) return;
    patch({ order_type: allowedTypes[0], lines: repriceLines(cart.lines, allowedTypes[0], catalog, catalog?.branch?.id), table_id: null, table_code: null });
  }, [allowedTypes, cart.saved, cart.order_type, cart.lines, patch, catalog]);

  const newOrder = useCallback(() => { reset(); setReceipt(null); setPayOpen(false); setOrderPin(undefined); seenDue.current = null; }, [reset]);
  /** Simple mode phase 4: one tap on New cleared the whole cart with no way back; the clear can now be undone for
   *  five seconds. (A saved order is not lost either way: it stays on the server or in the queue.) */
  const newOrderWithUndo = useCallback(() => {
    const prev = cart;
    const items = prev.lines.reduce((s2, l) => s2 + l.quantity, 0);
    newOrder();
    if (items > 0) toast.undo("Order cleared", () => load(prev), prev.saved && prev.status === "draft" ? "It was saved for its discount, so it stays in Orders as a draft: open it there, or cancel it." : `${items} item${items === 1 ? "" : "s"} set aside. Undo brings them back.`);
  }, [cart, newOrder, load]);
  /**
   * 409 order.closed: the order on the cart was already paid and closed (before a reload, or on another screen), so
   * nothing can be added to it or taken for it again. The till starts a new order instead of losing the next sale
   * against the closed one (QA T9). True when it handled the error.
   */
  const startOverIfClosed = (e: unknown): boolean => {
    if (!(e instanceof ApiError && e.code === "order.closed")) return false;
    toast.info("That order is already closed", `${cart.label && cart.label !== "draft" ? cart.label : "It"} was paid and closed. A new order is started: add the items again.`);
    newOrder();
    return true;
  };
  // The PIN dialog's title names what needs the manager on this cart (a price override, an open item), not only the action (QA T6).
  const what = (action: string) => approvalWhat(action, cart.lines, currency);

  const addProduct = (p: Product) => {
    const needsSheet = (p.variants?.length ?? 0) > 0 || (p.modifier_group_ids?.length ?? 0) > 0;
    if (needsSheet) { setEditing(null); setProduct(p); return; }
    const tax = taxFor(p, catalog);
    const branchId = catalog?.branch?.id;
    const price = (p.prices ?? []).find((x) => !x.variant_id && x.order_type === cart.order_type && (x.branch_id === branchId || !x.branch_id))?.price_minor ?? p.base_price_minor;
    addLine({ product_id: p.id, variant_id: null, name: p.name, unit_price_minor: price, quantity: 1, modifiers: [], tax_rate: tax.rate, tax_inclusive: tax.inclusive, station_id: p.station_id, ...productDiscountFields(p) });
  };
  /** Adds a product (and size) straight to the cart; only a required modifier group opens the sheet first. */
  const addPicked = (p: Product, variant: Variant | null, quantity = 1, labelPriceMinor: number | null = null, fromScan = false) => {
    if (!catalog) return;
    const needsChoice = (p.modifier_group_ids ?? []).some((id) => { const g = catalog.modifier_groups.find((x) => x.id === id); return !!g && (g.required || g.min_select > 0); });
    if (needsChoice) { setEditing(null); setQuickVariant(variant?.id ?? null); setQuickQty(quantity !== 1 ? quantity : null); setQuickLabel(labelPriceMinor); setScanOpened(fromScan); setProduct(p); return; }
    const tax = taxFor(p, catalog);
    const line = { product_id: p.id, variant_id: variant?.id ?? null, name: variant ? `${p.name} (${variant.name})` : p.name, unit_price_minor: priceFor(p, cart.order_type, variant, catalog.branch?.id), quantity, modifiers: [], tax_rate: tax.rate, tax_inclusive: tax.inclusive, station_id: p.station_id, ...productDiscountFields(p) };
    addLine(labelPriceMinor ? withLabel(line, labelPriceMinor) : line);
  };
  // SPEC "Quick Add Menu": one tap adds the pinned product/variant with quantity 1. Only a required modifier group opens the sheet.
  const quickAdd = (item: QuickAddItem) => {
    if (!catalog) return;
    const p = catalog.products.find((x) => x.id === item.product_id);
    if (!p || !p.active || p.archived_at) { toast.error("Not on the menu", `${item.name} is no longer available.`); return; }
    addPicked(p, item.variant_id ? p.variants?.find((v) => v.id === item.variant_id) ?? null : null);
  };
  /** A scanned barcode: its size and pack quantity (or a scale label's weight). A code for "any size" opens the sheet to pick one. */
  const addScanned = (m: BarcodeMatch): boolean => {
    const p = m.product;
    if (!p.active || p.archived_at) { toast.error("Not on sale", `${p.name} is switched off on the menu.`); return false; }
    if (!m.variant && p.variants?.length) { setEditing(null); setQuickVariant(null); setQuickQty(m.quantity !== 1 ? m.quantity : null); setQuickLabel(m.labelPriceMinor); setScanOpened(true); setProduct(p); return true; }
    addPicked(p, m.variant, m.quantity, m.labelPriceMinor, true);
    return true;
  };
  const editLine = (l: CartLine) => {
    const p = l.product_id ? catalog?.products.find((x) => x.id === l.product_id) : null;
    if (p && ((p.variants?.length ?? 0) > 0 || (p.modifier_group_ids?.length ?? 0) > 0)) { setEditing(l); setProduct(p); }
    else if (l.deal_id) { setEditing(l); setDeal(catalog?.deals.find((d) => d.id === l.deal_id) ?? null); }
    else { setNotes(l.notes ?? ""); setEditing(l); setNotesOpen(true); }
  };
  const onSheetAdd = (line: Omit<CartLine, "key">) => {
    // A line given another size, deal or extras is a new line: the server changes only the quantity, notes and price of
    // a line it has, so it kept the old size and charged it while the slip printed the new one. As a new line the old
    // one is taken off the order (with the edit-after-send check) and the new one goes to the kitchen, priced from the
    // menu as the server prices it; its slip says what it replaces. Set back to the item it replaced, the old line comes
    // back as the order has it, at the price of the order's type now (the server prices it so on the save), and nothing
    // is cancelled or sent again. A line that stays the same item keeps its name, price, tax and extras as the order has
    // them: the server changes none of them (review of 22 Dec 2026).
    if (editing) {
      const origin = editing.replaced ?? null;
      const others = cart.lines.filter((l) => l.key !== editing.key);
      if (origin && sameServerItem(origin, line)) {
        const back: CartLine = repriceLines([{ ...origin, quantity: line.quantity, notes: line.notes, replaced: null }], cart.order_type, catalog, catalog?.branch?.id)[0];
        moveUnprinted(cart.id, [...others, origin], origin, back);
        updateLine(editing.key, back);
      } else if (sameServerItem(editing, line)) {
        const same = { ...line, name: editing.name, unit_price_minor: editing.unit_price_minor, tax_rate: editing.tax_rate, tax_inclusive: editing.tax_inclusive, modifiers: editing.modifiers };
        moveUnprinted(cart.id, cart.lines, editing, { ...editing, ...same });
        updateLine(editing.key, same);
      } else {
        const was: CartLine = { ...editing };
        delete was.replaced;
        updateLine(editing.key, { ...withTaxChoice(menuPriced(line, catalog, cart.order_type), cart, catalog), key: uuid(), id: undefined, status: undefined, sent: false, sent_at: null, sent_quantity: null, replaced: origin ?? was });
      }
      setEditing(null);
    } else addLine(quickLabel && line.product_id ? withLabel(line, quickLabel) : line); // a scanned label's price on the size picked
  };
  /** A line's notes, edited from its Notes button: what a save sent of it with no slip moves to it under its new notes. */
  const saveLineNotes = (line: CartLine, notes: string | null) => {
    const cur = cart.lines.find((l) => l.key === line.key) ?? line;
    moveUnprinted(cart.id, cart.lines, cur, { ...cur, notes });
    updateLine(line.key, { notes });
  };
  /** One line's own discount (spec 1.9), by the payment page's rules: the role's limit, a manager's PIN above it. */
  const lineDiscount = async (l: CartLine, d: { kind: "percent" | "fixed"; value: number } | null): Promise<boolean> => {
    if (syncStatus === "offline") { toast.error("Discounts need the internet", "Take the order now, or try again when the till is back online."); return false; }
    try {
      // The one it has goes first, in the same step: a line never carries two.
      const old = l.id ? (cart.discounts ?? []).find((x) => x.order_item_id === l.id) : undefined;
      if (!d && !old) return true;
      const ok = await runDiscount(async (id, ctx) => {
        const removed = old ? await removeDiscount(id, old.id) : null;
        if (!d) return removed!;
        const lineId = savedLineId(cart.lines, l.key, ctx.saved);
        if (!lineId) throw new Error(`${l.name} is not on the order the server has. Try again.`);
        return applyManualDiscount(id, { kind: d.kind, value: d.value, reason: "Item discount", order_item_id: lineId }, ctx.approver_pin);
      }, d ? `Discount on ${l.name}` : `Remove the discount on ${l.name}`);
      if (ok) toast.success(d ? "Discount applied" : "Discount removed", l.name);
      return ok;
    } catch (e) { if (!(e instanceof ApiError && e.code === "approval.cancelled")) toast.error("Could not change the discount", errorMessage(e)); return false; }
  };
  /** The menu's order and stars are the whole business's: only a menu editor changes them, and only online. */
  const editsMenu = can("menu.edit");
  const favourite = (p: Product) => void setFavourite(p.id, !p.is_favourite).catch((e) => toast.error("Could not change the favourite", errorMessage(e)));
  const arrange = async (ids: string[]) => { try { await saveOrderOf(ids); return true; } catch (e) { toast.error("Could not save the order of the items", errorMessage(e)); return false; } };
  // The counter this till sells from: the admin's choice for it when it is held to one, else the one picked here.
  const [pickedArea, setPickedArea] = useState<string | null>(null);
  useEffect(() => { try { setPickedArea(localStorage.getItem(AREA_KEY)); } catch {} }, []);
  const areas = catalog?.selling_areas ?? null;
  const areaId = areas?.held ? areas.own_id : areas?.areas.some((a) => a.id === pickedArea) ? pickedArea : pickedArea === "all" ? null : areas?.own_id ?? null;
  const pickArea = (id: string | null) => { setPickedArea(id ?? "all"); try { localStorage.setItem(AREA_KEY, id ?? "all"); } catch {} };
  const menuCatalog = useMemo(() => (catalog ? areaCatalog(catalog, areaId) : null), [catalog, areaId]);
  // A new type takes the charge defaults of that type again (SPEC Charges: the service charge is per order type).
  const changeType = (t: typeof cart.order_type) => {
    patch({ order_type: t, lines: repriceLines(cart.lines, t, catalog, catalog?.branch?.id), table_id: t === "dine_in" ? cart.table_id : null, table_code: t === "dine_in" ? cart.table_code : null, service_charge_percent: undefined, service_charge_fixed_minor: undefined, delivery_charge_percent: undefined, delivery_charge_minor: t === "delivery" ? cart.delivery_charge_minor : undefined });
    if (t === "delivery" && cart.customer && !cart.address_id) void deliveryAddress.forCustomer(cart.customer);
  };
  // A different customer takes the previous one's saved address off; on a delivery their usual address goes on
  // (T3/F3). The address a website guest typed stays: it is where this order goes, whoever it is put on.
  const pickCustomer = (c: CartCustomer, addressId?: string) => {
    const same = cart.customer?.id === c.id;
    patch({ customer: c, ...afterCustomerChange(cart, c.id) });
    if (cart.order_type === "delivery" && (addressId || (!typedAddress(cart) && (!same || !cart.address_id)))) void deliveryAddress.forCustomer(c, addressId ?? (same ? cart.address_id : null));
  };
  // Simple mode (docs/FLOWS.md): the whole till swaps to the screen designs - the menu page, the
  // choose-size page, the payment page and the confirmation page are full screens of their own, never popups.
  const simple = settingBool(settings ?? {}, "pos.simple_mode", false);
  // Simple mode's tile reads "Unpaid, pay later" (04-payment.html) and always keeps the order open.
  const unpaidLabel = simple ? "Unpaid" : cart.saved && !["draft", "held"].includes(cart.status) ? "Complete unpaid" : "Place unpaid";
  const repeatOrder = (o: Order) => {
    const lines: CartLine[] = (o.items ?? []).filter((i) => i.status !== "cancelled").map((i) => {
      const p = catalog?.products.find((x) => x.id === i.product_id) ?? null;
      const tax = taxFor(p, catalog);
      return { key: crypto.randomUUID(), product_id: i.product_id ?? undefined, variant_id: i.variant_id, deal_id: i.deal_id ?? undefined, deal_choices: i.deal_id ? dealChoicesFromParts(i.deal_components) : undefined, name: i.name, unit_price_minor: p ? (i.variant_id ? p.variants?.find((v) => v.id === i.variant_id)?.price_minor ?? p.base_price_minor : p.base_price_minor) : i.unit_price_minor, quantity: Number(i.quantity), notes: i.notes, modifiers: (i.modifiers ?? []).filter((m) => m.modifier_id).map((m) => ({ modifier_id: m.modifier_id!, name: m.name, price_minor: m.price_minor, quantity: Number(m.quantity) })), tax_rate: tax.rate, tax_inclusive: tax.inclusive, open_item: i.open_item ? { name: i.name, price_minor: i.unit_price_minor } : undefined, ...productDiscountFields(p) };
    });
    patch({ lines: repriceLines(lines, cart.order_type, catalog, catalog?.branch?.id).map((l) => withTaxChoice(l, cart, catalog)), order_type: o.order_type });
    toast.success("Last order repeated");
  };
  const pickTable = async (t: DiningTable | null) => {
    if (t?.current_order_id && t.current_order_id !== cart.id) {
      if (cartInUse()) return; // its running order would take the place of items not placed yet
      setSelOrder(null);
      try { setOrderPin(undefined); loadCart(await loadOrderForEdit(t.current_order_id)); toast.info(`Opened the running order on ${t.code}`); } catch (e) { toast.error("Could not open table order", errorMessage(e)); }
      return;
    }
    // The left bar's Tables button works on any order type: a table makes it a dine-in, unless its type is fixed.
    if (t && cart.order_type !== "dine_in") {
      if (cart.reopened || !allowedTypes.includes("dine_in")) { toast.error("Not a dine-in order", "This order cannot take a table. Start a dine-in order first."); return; }
      changeType("dine_in");
    }
    if (!t && !cart.table_id) return;
    patch({ table_id: t?.id ?? null, table_code: t?.code ?? null });
  };

  // SPEC "Customer Required": enforced at order placement, per order type; the picker opens so the cashier can carry on.
  /** The waiter who took the order, when the type needs one: the picker opens so the next tap fixes it. */
  const ensureOrderTaker = (then: AfterWaiter = null): boolean => {
    if (!waiterRequired || cart.waiter_id) return true;
    afterWaiter.current = then;
    toast.error("Waiter required", `${ORDER_TYPE_LABELS[cart.order_type]} orders need the waiter who took them. Pick one (${keyName("F6")}) to continue.`);
    setWaiterOpen(true);
    return false;
  };
  const ensureCustomer = (): boolean => {
    // Not where the branch has no tables: the sale could never be finished.
    if (tableRequired(settings, cart.order_type) && !cart.table_id && tables.length) {
      toast.error("Table required", "Dine-in orders need a table. Pick one to continue.");
      setTableOpen(true);
      return false;
    }
    if (!customerRequired(settings, cart.order_type) || cart.customer) return true;
    toast.error("Customer required", `${titleCase(cart.order_type)} orders need a customer before they are placed. Pick one (${keyName("F3")}) to continue.`);
    setCustomerOpen(true);
    return false;
  };
  const askOwnPin = () => new Promise<string | null>((resolve) => setPinAsk({ resolve }));
  /**
   * Runs a save on a reopened order the way SPEC REQUIRE_PIN_FOR_ORDER_UPDATE wants it: the user's own PIN first
   * (asked once with the PinPad), then a manager with REOPEN_ORDER through the usual approval dialog if the server
   * still answers pin.required. Permission refusals (permission.denied) go through the same approval dialog.
   * Returns null when the user cancels the PIN.
   */
  const withOrderPin = async <T,>(fn: (opts: PinOpts) => Promise<T>, label: string): Promise<T | null> => {
    let pin = orderPin;
    if (needsPin && !pin) { pin = (await askOwnPin()) ?? undefined; if (!pin) return null; }
    try {
      const v = await run((approver) => fn({ pin, approver_pin: approver }), label);
      if (pin) setOrderPin(pin);
      return v;
    } catch (e) {
      if (!(e instanceof ApiError && e.code === "pin.required")) throw e;
      setOrderPin(undefined);
      toast.error("PIN not accepted", "A manager with REOPEN_ORDER can approve instead.");
      // e.details names REOPEN_ORDER, so the dialog shows it and the manager's PIN approves that (R6).
      return run((approver) => (approver ? fn({ approver_pin: approver }) : Promise.reject(new ApiError("approval.required", e.message, 403, e.details))), label);
    }
  };

  const hold = async (order: Cart = cart) => {
    if (reopened || !(order.waiter_id || ensureOrderTaker("hold"))) return;
    setBusy(true);
    try { await run((pin) => (pin ? saveOrder(order, { approver_pin: pin }).then(() => holdOrder(order)) : holdOrder(order)), what("Hold order")); toast.success("Order held. Recall it from Orders."); reset(); }
    catch (e) { if (!startOverIfClosed(e)) toast.error("Could not hold", errorMessage(e)); }
    finally { setBusy(false); }
  };
  /** SPEC reopen flow: saving a reopened order (PIN as required) leads straight to the payment screen. */
  const saveReopened = async (): Promise<Cart | null> => {
    setBusy(true);
    try {
      const r = await withOrderPin((o) => saveOrder(cart, o), what(`Save changes to ${cart.label ?? "the reopened order"}`));
      if (!r) return null;
      loadCart(r.cart);
      return r.cart;
    } catch (e) { if (!startOverIfClosed(e)) toast.error("Could not save", errorMessage(e)); return null; }
    finally { setBusy(false); }
  };
  /**
   * Places the order: the kitchen gets it, its slip prints, and it stays unpaid in the Orders panel with the cart free
   * for the next one. Null when it was not placed. `order` is the cart with the waiter just picked on it.
   */
  const place = async (order: Cart, action: string): Promise<LocalOrder | null> => {
    setBusy(true);
    try {
      const slip = slipNow();
      const r = await run((pin) => saveOrder(order, { place: true, approver_pin: pin }), what(action));
      printOrderSlip(order.id, r.local.label, slip.fresh, slip.addon, slip.totalItems);
      if (order.table_id) refreshTables();
      newOrder();
      void feed.reload();
      return r.local;
    } catch (e) {
      if (!startOverIfClosed(e) && !(e instanceof ApiError && e.code === "approval.cancelled")) toast.error("Could not place the order", errorMessage(e));
      return null;
    } finally { setBusy(false); }
  };
  /** Place Order (F8). */
  const placeOrder = async (order: Cart = cart) => {
    if (!order.lines.length || !ensureCustomer() || !(order.waiter_id || ensureOrderTaker("place"))) return;
    const o = await place(order, "Place Order");
    if (o) toast.success(`${orderName(o)} placed`, syncStatus === "offline" ? "Unpaid. Saved on this till; it syncs when online." : "Sent to the kitchen. Unpaid, in Orders.");
  };
  /** Pay (F10): places the order, then the Quick Pay window takes its money. Closed unpaid, the order waits in Orders. */
  const payNow = async (order: Cart = cart) => {
    if (!order.lines.length || !ensureCustomer() || !(order.waiter_id || ensureOrderTaker("pay"))) return;
    // A staff meal, or an order with nothing to pay, completes on the full payment page; Quick Pay takes money only.
    const due = totalsWithCharges(order.lines, order, { settings: settings as Record<string, unknown> | undefined, staffMeal: order.is_staff_meal, discount_minor: order.discount_minor, rounding_minor: order.rounding_minor, tip_minor: order.tip_minor }).total_minor - (order.paid_minor ?? 0);
    if (reopened || order.is_staff_meal || due <= 0) { await openPay(); return; }
    const o = await place(order, "Pay");
    if (o) setQuickPay(o);
  };
  /**
   * A waiter picked on the simple till places a new order at once (owner's request, 30 Dec 2026), or carries on with
   * the Pay the picker interrupted. An order already placed, an empty cart and a delivery with no address only take the
   * waiter's name. Undo cancels the order and puts its items back in the cart.
   */
  const pickWaiter = async (w: { id: string; name: string } | null) => {
    const then = afterWaiter.current;
    afterWaiter.current = null;
    // The picker Hold opened: the order is held under the waiter. It used to be placed, so the kitchen cooked an order
    // the cashier had put on hold (31 Dec 2026 audit).
    if (then === "hold" && w && cart.lines.length > 0 && !reopened) {
      patch({ waiter_id: w.id, waiter_name: w.name });
      void useStaffStore.getState().remember(w.id);
      await hold({ ...cart, waiter_id: w.id, waiter_name: w.name });
      return;
    }
    const fresh = simple && w && cart.lines.length > 0 && !cart.saved && !reopened;
    if (!fresh || (cart.order_type === "delivery" && !cart.address_id && !cart.address_text)) { await setWaiter(w); return; }
    const order: Cart = { ...cart, waiter_id: w.id, waiter_name: w.name };
    patch({ waiter_id: w.id, waiter_name: w.name });
    void useStaffStore.getState().remember(w.id);
    if (then === "pay") { await payNow(order); return; }
    if (!ensureCustomer()) return;
    const o = await place(order, "Place Order");
    if (o) toast.undo(`${orderName(o)} placed for ${w.name}`, () => void undoPlaced(o, order), "Sent to the kitchen. Unpaid, in Orders.");
  };
  const undoPlaced = async (o: LocalOrder, order: Cart) => {
    try {
      await run((pin) => voidOrder(o.id, "Placed by mistake", pin), `Cancel ${orderName(o)}`);
      void feed.reload();
      if (order.table_id) refreshTables();
      // A new order may have been started since: its items are not thrown away.
      if (useCartStore.getState().cart.lines.length) { toast.success(`${orderName(o)} cancelled`); return; }
      load({ ...order, id: uuid(), waiter_id: null, waiter_name: null });
      toast.success(`${orderName(o)} cancelled`, "Its items are back in the cart.");
    } catch (e) { if (!(e instanceof ApiError && e.code === "approval.cancelled")) toast.error(`Could not cancel ${orderName(o)}`, errorMessage(e)); }
  };
  const send = async () => {
    if (!ensureCustomer() || !ensureOrderTaker()) return;
    if (reopened) {
      const c = await saveReopened();
      if (c) { toast.success("Changes saved", "Take payment of the amount due to complete the order."); setPayOpen(true); }
      return;
    }
    setBusy(true);
    try {
      const slip = slipNow();
      const r = await run((pin) => saveOrder(cart, { place: true, approver_pin: pin }), what("Send to kitchen"));
      printOrderSlip(cart.id, r.cart.label, slip.fresh, slip.addon, slip.totalItems);
      toast.success(r.offline ? `Saved on till as ${r.cart.label}; sends when online` : `${r.cart.label} sent to kitchen`);
      if (cart.order_type === "dine_in" && cart.table_id) { refreshTables(); reset(); } else reset();
    } catch (e) { if (!startOverIfClosed(e)) toast.error("Could not send", errorMessage(e)); }
    finally { setBusy(false); }
  };
  const openPay = async () => {
    if (!cart.lines.length || !ensureCustomer() || !ensureOrderTaker()) return;
    if (reopened) { const c = await saveReopened(); if (!c) return; }
    else if (cart.customer && can("payments.take")) {
      // SPEC regular discounts: the server applies the best recency tier for this customer; sync once so the payment
      // page shows it before money is taken. Offline (or on a failure) the page opens with the local total. Not for a
      // role that pays with a manager's PIN: nothing is saved before that PIN, and Pay stops once if the total moved.
      setBusy(true);
      try { const c = await withOrderPin((o) => syncForPayment(cart, o), what("Take payment")); if (c) loadCart(c); }
      catch (e) { if (startOverIfClosed(e)) return; toast.error("Could not check discounts", errorMessage(e)); }
      finally { setBusy(false); }
    }
    setPayOpen(true);
  };
  /** SPEC discounts: a voucher, loyalty points or a redemption option (or removing one), re-priced by the server. Online only. */
  const runDiscount = async (fn: (orderId: string, ctx: { saved: Cart; approver_pin?: string }) => Promise<Order>, label: string): Promise<boolean> => {
    setBusy(true);
    try {
      const r = await withOrderPin((o) => applyServerDiscount(cart, fn, o), label);
      if (!r) return false;
      loadCart(r);
      return true;
    } catch (e) { if (startOverIfClosed(e)) return false; throw e; }
    finally { setBusy(false); }
  };
  /**
   * Staff meal on or off. The cart changes at once; an order that already exists (on the server or in the offline queue)
   * is saved straight away, so the server agrees with the till and a manager PIN, when the role needs one, is asked for
   * here rather than at payment. A cancelled PIN or a refusal puts the cart back as it was. An unsaved cart with lines is
   * saved too (as a draft) for the same reason; an empty cart just keeps the flag for the first save.
   */
  const setStaffMeal = async (on: boolean, reason = "") => {
    // Without orders.staff_meal a manager's PIN approves it, and offline no PIN can be checked: the sync refused such a
    // staff meal after the till had printed it as paid (QA K8). saveOrder refuses it too; this says so before the cart changes.
    if (on && syncStatus === "offline" && !can("orders.staff_meal")) {
      toast.error("A staff meal needs a manager", "With no internet a manager's PIN cannot be checked. Charge this order normally, or mark it as a staff meal when the till is back online.");
      return;
    }
    const before = { is_staff_meal: cart.is_staff_meal, staff_meal_reason: cart.staff_meal_reason };
    const next: Cart = { ...cart, is_staff_meal: on, staff_meal_reason: on ? reason : "" };
    patch({ is_staff_meal: on, staff_meal_reason: on ? reason : "" });
    if (!cart.saved && !cart.lines.length) return;
    setBusy(true);
    try {
      const r = await withOrderPin((o) => saveOrder(next, o), on ? "Mark as staff meal" : "Charge this order normally");
      if (!r) { patch(before); return; }
      loadCart({ ...r.cart, customer: cart.customer ?? r.cart.customer, address_text: cart.address_text, zone_name: cart.zone_name });
      if (r.cart.is_staff_meal !== on) toast.error("Staff meal not changed", "The server kept the order as it was.");
    } catch (e) {
      patch(before);
      if (startOverIfClosed(e)) return;
      if (!(e instanceof ApiError && e.code === "approval.cancelled")) toast.error(on ? "Could not mark as staff meal" : "Could not change the staff meal", errorMessage(e));
    } finally { setBusy(false); }
  };
  /**
   * The waiter who took the order (F6). An order already saved (sent to the kitchen, held, or queued) is saved again at
   * once, so the kitchen, the Orders screen and the report agree with the till; a cancelled PIN or a refusal puts the
   * cart back as it was.
   */
  /**
   * The cart's lines after a save that leaves the order open on the till (a waiter, a charge): as the till holds them
   * now, so the lines the save sent to the kitchen count as sent. Left as they were, the next save noted them as sent
   * again, and once a slip from Orders had printed them, the till's next slip printed them again (review of 22 Dec 2026).
   */
  const linesAfterSave = (r: Awaited<ReturnType<typeof saveOrder>>, saved: Cart): Pick<Cart, "lines"> | null => {
    // Items added or edited while the save ran stay as they are (the next save sends them); another order is left alone.
    const now = useCartStore.getState().cart;
    if (now.id !== saved.id || now.lines !== saved.lines) return null;
    return { lines: attachDiscounts(r.offline ? r.local.lines.filter((l) => l.status !== "cancelled") : r.cart.lines, catalog) };
  };
  const setWaiter = async (w: { id: string; name: string } | null) => {
    const before = { waiter_id: cart.waiter_id ?? null, waiter_name: cart.waiter_name ?? null };
    const next: Cart = { ...cart, waiter_id: w?.id ?? null, waiter_name: w?.name ?? null };
    patch({ waiter_id: next.waiter_id, waiter_name: next.waiter_name });
    if (w) void useStaffStore.getState().remember(w.id);
    if (!cart.saved) return;
    setBusy(true);
    try {
      const r = await withOrderPin((o) => saveOrder(next, o), w ? `Waiter: ${w.name}` : "No waiter on this order");
      if (!r) { patch(before); return; }
      if (useCartStore.getState().cart.id !== next.id) return;
      patch({ waiter_id: r.cart.waiter_id ?? null, waiter_name: r.cart.waiter_name ?? null, ...linesAfterSave(r, next) });
    } catch (e) {
      patch(before);
      if (startOverIfClosed(e)) return;
      if (!(e instanceof ApiError && e.code === "approval.cancelled")) toast.error("Could not change the waiter", errorMessage(e));
    } finally { setBusy(false); }
  };
  const printReceipt = async (r: Receipt) => {
    const res = await printJob({ role: "receipt", lines: receiptLines(r, { settings }) }, { settings });
    if (!res.ok) toastPrintFailed("Could not print", res);
  };
  /**
   * Simple mode phase 3 (docs/FLOWS.md): the waiter's order slip prints by itself when an order is placed, and an
   * add-on slip, with only the new items and the same token, when items are added to a running order. Gated by the
   * kitchen_ticket_print setting and a reachable printer, like the receipt; a failed print never blocks the order.
   */
  const printOrderSlip = (orderId: string, label: string | null, items: SlipItem[], addon: boolean, totalItems?: number): boolean => {
    // What saves sent with no slip (held-slips) is on this slip: its note goes once the slip has printed, or now when
    // there is nothing to print or no printer for slips. A failed print keeps it for the order's next slip (review of
    // 22 Dec 2026: cleared before the print's answer, a failed slip lost those items for good).
    const printed = unprintedFor(orderId);
    if (!items.length || !settingBool(settings ?? {}, "kitchen_ticket_print", true) || !printsFor(settings, "token", cart.order_type) || !hasPrinter(settings)) { dropUnprinted(orderId, printed); return false; }
    const o = { label, order_type: cart.order_type, table_code: cart.table_code, waiter_name: cart.waiter_name, guest_name: cart.guest_name || null, customer_name: cart.customer?.name ?? null, cashier_name: session?.user?.name ?? null };
    void printJob({ role: "kitchen", lines: orderSlipLines(o, items, { settings, businessName: catalog?.business.name, addon, totalItems }) }, { settings })
      .then((res) => {
        if (res.ok) { dropUnprinted(orderId, printed); return; }
        toastPrintFailed("Could not print the order slip", res);
        // The confirmation page on screen for this order says the slip did not print, not "sent to the printer".
        setConfirmed((c) => (c && c.label === label ? { ...c, slipFailed: true } : c));
      });
    return true;
  };
  /** Everything the confirmation page's "Print slip again" needs: the whole order as slip items. */
  const wholeSlip = (label: string | null): { o: SlipOrder; items: SlipItem[] } => ({
    o: { label, order_type: cart.order_type, table_code: cart.table_code, waiter_name: cart.waiter_name, guest_name: cart.guest_name || null, customer_name: cart.customer?.name ?? null, cashier_name: session?.user?.name ?? null },
    items: cart.lines.filter((l) => l.status !== "cancelled").map((l) => ({ quantity: l.quantity, name: l.name, notes: l.notes, modifiers: lineExtras(l) })),
  });
  /**
   * The next kitchen slip of the order on the till (lib/order-slip): each line never sent, the extra on a sent line whose
   * quantity went up, and what a save sent to the kitchen with no slip yet (lib/held-slips) as the order has it now; an
   * ADD-ON SLIP once the order has gone to the kitchen, with the order's whole item count.
   */
  const slipNow = (): SlipState => slipState(cart.lines, unprintedFor(cart.id));
  /** "Print slip again" on the confirmation page prints what was printed: the add-on slip for items added, else the whole order. */
  const againSlip = (whole: { o: SlipOrder; items: SlipItem[] }, slip: SlipState): ConfirmedInfo["slip"] =>
    (slip.addon ? { o: whole.o, items: slip.fresh, addon: true, totalItems: slip.totalItems } : whole);
  /**
   * SPEC Charges: the cashier changed or removed the service / delivery charge on the payment page. The cart takes the
   * values at once (the total updates locally); a saved order is PATCHed too, or queued while offline.
   */
  const updateCharges = async (fields: Partial<Cart>) => {
    const next = { ...cart, ...fields };
    patch(fields);
    if (!cart.saved) return;
    setBusy(true);
    try {
      const r = await withOrderPin((o) => saveOrder(next, o), "Update charges");
      if (r && useCartStore.getState().cart.id === next.id) patch({ service_charge_percent: r.cart.service_charge_percent, service_charge_fixed_minor: r.cart.service_charge_fixed_minor, delivery_charge_percent: r.cart.delivery_charge_percent, delivery_charge_minor: r.cart.delivery_charge_minor, label: r.cart.label, ...linesAfterSave(r, next) });
    } catch (e) { if (!startOverIfClosed(e)) toast.error("Could not update the charge", errorMessage(e)); }
    finally { setBusy(false); }
  };
  /** SPEC Tax: No Tax / linked rate, re-priced by the server. Shown only while online. */
  const chooseTax = async (choice: TaxChoiceInput) => {
    setBusy(true);
    try {
      const r = await withOrderPin((o) => applyTaxChoice(cart, choice, o), "Tax choice");
      if (r) loadCart(r);
    } catch (e) { if (!startOverIfClosed(e)) toast.error("Could not set the tax choice", errorMessage(e)); }
    finally { setBusy(false); }
  };
  const pay = async (payments: PaymentInput[], tip: number, shownDue: number) => {
    setBusy(true);
    const slip = slipNow(); // the items not yet sent: a quick walk-in sale still prints its order slip
    try {
      const seen = seenDue.current?.id === cart.id ? seenDue.current.due : undefined;
      // A role without payments.take (a waiter) pays with a manager's PIN, asked before anything is saved: the dialog
      // opened only once the save had created the order, so a cancelled PIN left it unpaid on the server (roles QA,
      // 6 Nov 2026). The PIN then goes with the save and the payment.
      const managerPays = payments.length > 0 && !can("payments.take");
      const r = await withOrderPin((o) => (managerPays && !o.approver_pin
        ? Promise.reject(new ApiError("approval.required", "A manager's PIN approves taking this payment", 403, { permissions: ["payments.take"], labels: { "payments.take": "Take payment" } }))
        : payOrder(cart, payments, tip, o.approver_pin, { pin: o.pin, shownDue, seenDue: seen })), what(payments.length ? "Take payment" : "Complete the order"));
      if (!r) return;
      seenDue.current = null;
      setPayOpen(false);
      printOrderSlip(cart.id, r.local.label, slip.fresh, slip.addon, slip.totalItems);
      const slipPrinted = slip.fresh.length > 0 && settingBool(settings ?? {}, "kitchen_ticket_print", true) && printsFor(settings, "token", cart.order_type) && hasPrinter(settings);
      const fullyPaid = ["paid", "closed"].includes(r.local.status) || r.local.paid_minor >= r.local.total_minor;
      if (!fullyPaid) {
        // SPEC part payment: the order stays open as Pending with the remaining due on the panel. The panel takes the
        // order as payOrder left it (the server's lines, discounts, rounding, tip and paid; the reopen state kept),
        // so the due it shows is the one still owed.
        loadCart(r.cart);
        toast.info("Part payment taken", `${formatMoney(r.local.total_minor - r.local.paid_minor, currency)} still due on ${r.local.label}. The order stays open until it is paid.`);
        return;
      }
      if (cart.table_id) refreshTables();
      // Simple mode phase 5: the payment slip prints by itself on completion (07-slips.html, slip 3), and the full
      // ORDER CONFIRMED screen takes the receipt popup's place.
      const info: ConfirmedInfo | null = !simple ? null : {
        orderId: r.receipt.order.id, label: r.receipt.order.label, totalMinor: r.receipt.totals.total_minor, orderType: r.receipt.order.order_type,
        waiterName: r.receipt.order.waiter, payment: { label: "Paid", className: "bg-green-100 text-green-800" },
        changeMinor: r.change_minor, offline: r.offline, receipt: r.receipt,
        slip: againSlip({ o: { label: r.receipt.order.label, order_type: r.receipt.order.order_type, table_code: r.receipt.order.table, waiter_name: r.receipt.order.waiter, cashier_name: r.receipt.order.cashier, guest_name: r.receipt.order.guest_name, customer_name: r.receipt.order.customer?.name ?? null }, items: r.receipt.lines.map((l) => ({ quantity: Number(l.quantity) || 0, name: l.name, notes: l.notes, modifiers: l.modifiers })) }, slip),
        slipPrinted,
      };
      // The paid order leaves the cart now, not when the receipt closes: a reload or an auto-lock with the receipt on
      // screen brought it back to be sold again (QA T9). The receipt dialog keeps its own copy.
      newOrder();
      if (info) {
        if (hasPrinter(settings) && printsFor(settings, "receipt", r.receipt.order.order_type)) void printJob({ role: "receipt", lines: paymentSlipLines(r.receipt, { settings }) }, { settings }).then((res) => { if (!res.ok) toastPrintFailed("Could not print the payment slip", res); });
        setConfirmed(info);
      }
      // SPEC "Order confirmation popup": on shows the receipt; off goes straight to a new order (and prints when a printer is reachable).
      else if (confirmationPopup(settings)) setReceipt({ receipt: r.receipt, change: r.change_minor, offline: r.offline });
      else {
        if (hasPrinter(settings) && printsFor(settings, "receipt", r.receipt.order.order_type)) void printReceipt(r.receipt);
        toast.success(`${r.receipt.order.label} paid${r.change_minor ? ` · change ${formatMoney(r.change_minor, currency)}` : ""}`);
      }
    } catch (e) {
      if (startOverIfClosed(e) || (e instanceof ApiError && e.code === "approval.cancelled")) return;
      if (e instanceof TotalChangedError) {
        // Nothing was paid: show the order as the server prices it and leave the payment screen open on the new total.
        seenDue.current = { id: e.cart.id, due: e.toMinor };
        loadCart(e.cart);
        toast.info("Total updated", `The amount due is now ${formatMoney(e.toMinor, currency)} (it was ${formatMoney(e.fromMinor, currency)}). Nothing was charged. Check it and press Pay again.`);
      } else if (payStep(e) === "complete") {
        // order.overpaid: the excess goes back through Refund overpaid on Orders, which then offers Complete (QA T5).
        const overpaid = e instanceof ApiError && e.code === "order.overpaid";
        toast.error(cart.is_staff_meal ? "Could not complete the staff meal" : "Could not complete the order", `${errorMessage(e)}${overpaid ? " Refund overpaid is on the Orders screen." : ""}`);
      } else toast.error(payStep(e) === "save" ? "Could not save the order" : "Payment failed", errorMessage(e));
    }
    finally { setBusy(false); }
  };
  /** SPEC "Direct Unpaid Orders": place (or complete) without the payment screen. */
  const placeUnpaid = async () => {
    if (!ensureCustomer() || !ensureOrderTaker()) return;
    setBusy(true);
    try {
      const slip = slipNow();
      // Simple mode: unpaid PLACES the order and keeps it open, a fresh order and items added to one already placed
      // alike ("Unpaid keeps the order open", 04-payment.html); Take payment and Complete live on the Orders screen.
      // Completing an order with nothing paid is the classic till's SPEC "Direct Unpaid Orders" only.
      if (simple) {
        const r2 = await run((pin) => saveOrder(cart, { place: true, approver_pin: pin }), what("Place unpaid"));
        const slipPrinted2 = printOrderSlip(cart.id, r2.local.label, slip.fresh, slip.addon, slip.totalItems);
        if (cart.table_id) refreshTables();
        const info2: ConfirmedInfo = {
          orderId: r2.local.id, label: r2.local.label, totalMinor: r2.local.total_minor, orderType: cart.order_type, waiterName: cart.waiter_name,
          payment: { label: "Unpaid, pay later", className: "bg-amber-100 text-amber-800" }, offline: r2.offline,
          slip: againSlip(wholeSlip(r2.local.label), slip), slipPrinted: slipPrinted2,
        };
        newOrder();
        setConfirmed(info2);
        return;
      }
      const r = await run((pin) => completeUnpaid(cart, pin), what(unpaidLabel));
      // Simple mode phase 3: the order slip prints on an unpaid order too - it was placed, the kitchen makes it.
      const slipPrinted = printOrderSlip(cart.id, r.order.label, slip.fresh, slip.addon, slip.totalItems);
      if (cart.table_id) refreshTables();
      const info: ConfirmedInfo | null = !simple ? null : {
        orderId: r.order.id, label: r.order.label, totalMinor: r.local.total_minor, orderType: cart.order_type, waiterName: cart.waiter_name,
        payment: { label: "Unpaid, pay later", className: "bg-amber-100 text-amber-800" }, offline: false,
        slip: againSlip(wholeSlip(r.order.label), slip), slipPrinted,
      };
      newOrder();
      if (info) setConfirmed(info);
      else toast.success(`${r.order.label} ${cart.saved ? "completed" : "placed"} unpaid`, "Payment is still due; it shows as Unpaid in Orders.");
    } catch (e) { if (!startOverIfClosed(e)) toast.error(e instanceof ApiError && e.code === "order.unpaid" ? "Payment needed" : "Could not place", errorMessage(e)); }
    finally { setBusy(false); }
  };

  const thresholds = useMemo(() => ageThresholds(settings), [settings]);
  const cartBusy = cart.lines.length > 0;
  /** The cart holds an order being taken: loading another into it would throw that one away (never, A5). */
  const cartInUse = (): boolean => {
    if (!cartBusy) return false;
    toast.error("Finish this order first", `Hold it (${keyName("F4")}), place it or take its payment before opening another order in the cart.`);
    return true;
  };
  const orderActions = useOrderActions({
    simple, onChanged: () => void feed.reload(), onCleared: () => setSelOrder(null), onUpdated: setSelOrder, onReceipt: setViewReceipt,
    onReopened: (c) => { if (cartInUse()) return; setOrderPin(undefined); loadCart(c); setSelOrder(null); },
    withLines: async (o) => (await fetchFullOrder(o.id)) ?? o,
  });
  /** "Add items" (D3): the order goes into the cart on the right; the cashier adds to it and sends the update to the kitchen. */
  const addItemsTo = async (o: LocalOrder) => {
    if (cartInUse()) return;
    try {
      setOrderPin(undefined);
      loadCart(o.status === "held" ? await resumeOrder(o.id) : await loadOrderForEdit(o.id));
      setSelOrder(null);
      toast.info(`${orderName(o)} is in the cart`, simple ? "Add items, then Place Order or Pay." : "Add items, then Send or Pay.");
    } catch (e) { toast.error("Could not open order", errorMessage(e)); }
  };
  /** Quick Pay took the money (C7): the slip prints, the order leaves the list, the search is ready for the next customer. */
  const quickPaid = (r: QuickPayResult) => {
    setQuickPay(null);
    if (!printsFor(settings, "receipt", r.receipt.order.order_type)) { /* Settings, Auto-print: off for this type. */ }
    else if (hasPrinter(settings)) void printJob({ role: "receipt", lines: simple ? paymentSlipLines(r.receipt, { settings }) : receiptLines(r.receipt, { settings }) }, { settings }).then((res) => { if (!res.ok) toastPrintFailed("Could not print the receipt", res); });
    else if (!simple) setViewReceipt(r.receipt);
    toast.success(`${orderName(r.local)} ${r.completed ? "paid and completed" : "paid"}${r.change_minor ? ` · change ${formatMoney(r.change_minor, currency)}` : ""}${r.offline ? " (on the till; syncs later)" : ""}`);
    if (r.local.table_id) refreshTables();
    setSelOrder(null);
    void feed.reload();
    setTimeout(() => { ordersSearchRef.current?.focus(); ordersSearchRef.current?.select(); }, 0);
  };
  /** "More options" (C6): the order goes into the cart and the full payment page opens over it, with discount, tip and split. */
  const quickPayMore = async (o: LocalOrder) => {
    if (cartInUse()) return;
    setQuickPay(null);
    try { setOrderPin(undefined); loadCart(await loadOrderForEdit(o.id)); setSelOrder(null); setPayOpen(true); }
    catch (e) { toast.error("Could not open order", errorMessage(e)); }
  };
  const openQuickPay = (o: LocalOrder) => { if (o.status === "draft") return; if (o.paid_minor >= o.total_minor && !o.is_staff_meal) { void orderActions.complete(o); return; } setQuickPay(o); };
  /** The classic till's F10: the order is placed, paid with exact cash and printed in one tap. */
  const exactCash = async () => {
    if (!cart.lines.length || busy || !ensureCustomer() || !ensureOrderTaker()) return;
    const cash = paymentMethods.find((m) => m.kind === "cash" && m.active && !m.internal);
    if (!cash) { toast.error("No cash method", "Add a Cash payment method in Settings, Payments, to use Exact cash."); return; }
    if (settingBool(settings as never, "pos.shift.required_for_cash", false) && !useCatalogStore.getState().shift) { toast.error("Open a shift first", "Cash can be taken once a shift is open on this till."); await openPay(); return; }
    if (reopened) { const c = await saveReopened(); if (!c) return; }
    const totals = payableTotals(shownCart, { settings, cash: roundsCash([cash.code], paymentMethods) });
    const due = Math.max(0, totals.total_minor - (cart.paid_minor ?? 0));
    await pay([{ method_code: cash.code, amount_minor: due, tendered_minor: due }], 0, due);
  };
  /** F9: the bill of the order on screen, else a preview of the cart's bill. */
  const printBill = () => { if (selOrder) void orderActions.printBill(selOrder); else if (cart.lines.length) setBillOpen(true); };
  const toggleOrders = () => {
    const next = leftPane === "orders" ? "menu" : "orders";
    setLeftPane(next);
    if (next === "orders") setTimeout(() => { ordersSearchRef.current?.focus(); ordersSearchRef.current?.select(); }, 0);
    else setSelOrder(null);
  };
  const askType = settingBool(settings ?? {}, "pos.order_behavior.ask_order_type", false) && allowedTypes.length > 1 && !cart.saved && !cart.lines.length && typeFor !== cart.id && leftPane === "menu" && !tableOpen && !confirmed && !receipt && !quickPay && !payOpen;
  const sheetOrDialog = askType || !!product || !!deal || customerOpen || tableOpen || waiterOpen || openItem || notesOpen || staffOpen || !!override || payOpen || billOpen || !!receipt || !!confirmed || !!pinAsk || approvalOpen || deliveryAddress.open || !!quickPay || keysOpen || !!viewReceipt;
  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = tillKey(e);
      if (key === "F1") { e.preventDefault(); newOrderWithUndo(); }
      if (key === "F2") { e.preventDefault(); searchRef.current?.focus(); searchRef.current?.select(); }
      if (key === "F3") { e.preventDefault(); setCustomerOpen(true); }
      if (key === "F6") { e.preventDefault(); if (busy || sheetOrDialog) return; afterWaiter.current = null; setWaiterOpen(true); }
      // F4, F5 and F8 act like the panel's buttons, which are disabled while a save or payment runs: a second press
      // during one must not send twice or open a dialog over it. Nor do they act behind a dialog or sheet: pressed over
      // the receipt of an offline sale they held or sent the paid order again, unpaid (web-till#2).
      if (key === "F4") { e.preventDefault(); if (busy || sheetOrDialog) return; if (cart.lines.length) hold(); else router.push("/pos/orders?held=1"); }
      if (key === "F5") { e.preventDefault(); if (simple || busy || sheetOrDialog || !cart.lines.length) return; send(); }
      // F8 pays the cart when it holds an order, else the order picked in the Orders panel (C1).
      if (key === "F8") { e.preventDefault(); if (busy || sheetOrDialog) return; if (cart.lines.length) { if (simple && !reopened) void placeOrder(); else void openPay(); } else if (selOrder && selOrder.paid_minor < selOrder.total_minor) openQuickPay(selOrder); }
      if (key === "F7") { e.preventDefault(); if (sheetOrDialog) return; toggleOrders(); }
      if (key === "F9") { e.preventDefault(); if (busy || sheetOrDialog) return; printBill(); }
      if (key === "F10") { e.preventDefault(); if (busy || sheetOrDialog) return; if (!simple) void exactCash(); else if (cart.lines.length) void payNow(); else if (selOrder && selOrder.paid_minor < selOrder.total_minor) openQuickPay(selOrder); }
      if (e.key === "Escape" && selOrder && !sheetOrDialog) { e.preventDefault(); setSelOrder(null); }
      if (e.key === "?" && !sheetOrDialog && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) { e.preventDefault(); setKeysOpen(true); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart, newOrder, busy, sheetOrDialog, selOrder, leftPane]);
  // Barcode scanning (pos.barcode_scanning.*): scanner, camera and unknown-code dialogs. Paused while money is being
  // taken, while a save runs (it sends the cart it started with, then clears it; a manager PIN waits inside it) and
  // while any dialog or sheet is open (sheetOrDialog), so a scan never lands behind one or resets a half-built line.
  const scanner = useTillScanner({
    catalog, orderType: cart.order_type, paused: busy || sheetOrDialog, onMatch: addScanned,
    onReceipt: (code) => router.push(`/pos/orders?receipt=${encodeURIComponent(code)}`),
    // A student's ID card: the account goes on the order, as picking them in the Customer dialog would.
    onCustomer: (c) => { pickCustomer(toCartCustomer(c)); rememberRecentCustomer(c); toast.success(`${c.name} on the order`, customerDetails(c) || undefined); },
  });

  if (!catalog) {
    return (
      <PosShell simple={{ title: "New order" }}>
        <EmptyState icon={Package} title="No catalog on this till yet" hint="Connect to the internet once to download the menu." action={<Button onClick={() => refreshCatalog().catch((e) => toast.error("Could not load catalog", errorMessage(e)))}>Download catalog</Button>} className="m-6" />
      </PosShell>
    );
  }
  // Every dialog both layouts share: the sheets are full pages of their own in simple mode (simple / cart above).
  const overlays = (
    <>
      <ModifierSheet product={product} deal={deal} catalog={catalog} orderType={cart.order_type} editing={editing} initialVariantId={quickVariant} initialQuantity={quickQty} onClose={() => { setProduct(null); setDeal(null); setEditing(null); setQuickVariant(null); setQuickQty(null); setQuickLabel(null); setScanOpened(false); }} onAdd={onSheetAdd} simple={simple} cart={shownCart} openedByScan={scanOpened} />
      <CustomerDialog open={customerOpen} onClose={() => setCustomerOpen(false)} onPick={pickCustomer} onRepeat={repeatOrder} orderType={cart.order_type} />
      {deliveryAddress.dialog}
      <Dialog open={askType} onClose={() => setTypeFor(cart.id)} title="What kind of order?" size="sm">
        <div className="grid gap-2 pb-4">
          {allowedTypes.map((t) => <Button key={t} size="lg" variant="secondary" onClick={() => { setTypeFor(cart.id); if (t !== cart.order_type) changeType(t); }}>{ORDER_TYPE_LABELS[t]}</Button>)}
        </div>
      </Dialog>
      <TablePicker open={tableOpen} onClose={() => setTableOpen(false)} tables={tables} current={cart.table_id} onPick={pickTable} onRefresh={refreshTables} />
      <WaiterPicker open={waiterOpen} onClose={() => setWaiterOpen(false)} options={waiterOptions} current={cart.waiter_id ?? null} allowNone={!waiterRequired} onPick={(w) => void pickWaiter(w)} onRefresh={refreshStaff} />
      <OpenItemDialog open={openItem} onClose={() => setOpenItem(false)} onAdd={(name, price) => { const tax = taxFor(null, catalog); addLine({ name, unit_price_minor: price, quantity: 1, modifiers: [], open_item: { name, price_minor: price }, tax_rate: tax.rate, tax_inclusive: tax.inclusive }); }} />
      <PriceOverrideDialog open={!!override} onClose={() => setOverride(null)} current={override?.price_override_minor ?? override?.unit_price_minor ?? 0} onSet={(p) => override && updateLine(override.key, { price_override_minor: p })} />
      <StaffMealDialog open={staffOpen} onClose={() => setStaffOpen(false)} onConfirm={(reason) => void setStaffMeal(true, reason)} />
      <Dialog open={notesOpen} onClose={() => setNotesOpen(false)} title={editing ? `Notes for ${editing.name}` : "Order notes"} size="sm" footer={<><Button variant="secondary" onClick={() => setNotesOpen(false)}>Cancel</Button><Button onClick={() => { if (editing) saveLineNotes(editing, notes || null); else patch({ notes }); setNotesOpen(false); setEditing(null); }}>Save</Button></>}>
        <Field label="Notes"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} className="text-base" autoFocus /></Field>
      </Dialog>
      <BillPreviewDialog open={billOpen} onClose={() => setBillOpen(false)} cart={shownCart} />
      <PaymentDialog open={payOpen} onClose={() => setPayOpen(false)} cart={shownCart} onPay={pay} busy={busy} onCharges={canCharge ? updateCharges : undefined} onTaxChoice={chooseTax} onDiscount={canDiscount ? runDiscount : undefined} onCustomer={(c) => patch({ customer: c, ...afterCustomerChange(cart, c.id) })} onUnpaid={simple && unpaidOk ? placeUnpaid : undefined} unpaidLabel={unpaidLabel} simple={simple} />
      {simple ? null : <ReceiptDialog receipt={receipt?.receipt ?? null} change={receipt?.change} offline={receipt?.offline} onClose={() => { setReceipt(null); reset(); }} onNew={newOrder} />}
      {/* SPEC REQUIRE_PIN_FOR_ORDER_UPDATE: the user's own 4-digit PIN before a reopened order is saved. */}
      <PinDialog open={!!pinAsk} title="Your PIN" what={`Save changes to ${cart.label ?? "the reopened order"}`} onClose={() => { pinAsk?.resolve(null); setPinAsk(null); }} onSubmit={(pin) => { pinAsk?.resolve(pin); setPinAsk(null); }} />
      {scanner.dialogs}
      {pinDialog}
      <QuickPay order={quickPay} onClose={() => setQuickPay(null)} onDone={quickPaid} onMoreOptions={(o) => void quickPayMore(o)} />
      {orderActions.dialogs}
      <ReceiptDialog receipt={viewReceipt} onClose={() => setViewReceipt(null)} />
      <Dialog open={keysOpen} onClose={() => setKeysOpen(false)} title="Keyboard shortcuts" size="sm">
        <ul className="divide-y divide-border text-sm" data-testid="key-list">
          {KEYS.map(([key, what]) => { const k = nameKey(key); return <li key={k} className="flex items-center justify-between gap-3 py-2"><span className="text-fg-secondary">{what}</span><kbd className="rounded-md border border-border bg-muted px-2 py-0.5 font-mono text-xs font-bold text-fg">{k}</kbd></li>; })}
        </ul>
      </Dialog>
    </>
  );
  // The running orders list (B2, B3) and the order detail (D), shared with the Orders screen.
  const ordersPanel = (
    <OrdersList ref={ordersSearchRef} rows={panelOrders} selectedId={selOrder?.id} onSelect={setSelOrder} onQuickPay={openQuickPay}
      onRefresh={() => void feed.refresh()} refreshing={feed.refreshing} offline={syncStatus === "offline"} day={today} thresholds={thresholds} now={now} currency={currency}
      type={ordersType} onType={setOrdersType} q={ordersQ} onQ={setOrdersQ} onEnter={(first) => { if (first) setSelOrder(first); }} compact dense={simple} label="Orders panel" quickPayStyle={palette === "arfa" ? "solid" : "outline"} className="min-h-0 flex-1"
      emptyText={ordersWaiter ? "No orders of this waiter here" : ordersView === "open" ? "No running orders" : ordersView === "unpaid" ? "No unpaid orders" : ordersView === "paid" ? "No paid orders" : "No orders today"}
      extraFilters={<PanelFilters dense={simple} view={ordersView} onView={(v) => { setOrdersView(v); setSelOrder(null); }} waiter={ordersWaiter} onWaiter={(id) => { setOrdersWaiter(id); setSelOrder(null); }} waiters={panelWaiters} />} />
  );
  const detailPane = selOrder ? (
    <OrderDetail order={selOrder} onAnswered={(x) => { setSelOrder(x); void feed.refresh(); }} actions={orderActions} onBack={() => setSelOrder(null)} onAddItems={(o) => void addItemsTo(o)} onTakePayment={openQuickPay} can={can} currency={currency} day={today} thresholds={thresholds} now={now} loadingLines={loadingLines} palette={palette} dense={simple} />
  ) : null;
  // Simple mode (docs/FLOWS.md/02..05): the New-order page with the big photo menu, and over it the
  // choose-size page, the payment page and the ORDER CONFIRMED page - full screens, never popups.
  if (simple) {
    return (
      <>
        <SimpleSell ref={searchRef} catalog={menuCatalog ?? catalog} settings={settings} currency={currency} showPrices={display.showPrices}
          cart={shownCart} allowedTypes={allowedTypes} onChangeType={changeType}
          onProduct={addProduct} onDeal={(d) => { setEditing(null); setDeal(d); }} onOpenItem={() => setOpenItem(true)}
          onCode={scanner.lookupTyped} searchAction={scanner.cameraButton}
          onQty={qtyWithUndo} onEditLine={editLine}
          onPickCustomer={(c) => pickCustomer(c)} onClearCustomer={() => patch({ customer: null })} onAddCustomer={() => setCustomerOpen(true)}
          onNotes={() => { setEditing(null); setNotes(cart.notes); setNotesOpen(true); }}
          onWaiter={() => { afterWaiter.current = null; setWaiterOpen(true); }} waiterRequired={waiterRequired}
          onTable={() => setTableOpen(true)} onAddress={deliveryAddress.show}
          onPay={() => void (reopened ? openPay() : placeOrder())} onHold={() => void hold()} busy={busy} covered={!!product || !!deal || payOpen || !!confirmed}
          onClearWaiter={() => patch({ waiter_id: null, waiter_name: null })} onLineNote={saveLineNotes}
          onLineDiscount={canDiscount && settingBool(settings ?? {}, "pos.payment.discounts", true) && !cart.paid_minor && !cart.is_staff_meal ? lineDiscount : undefined}
          onFavourite={editsMenu ? favourite : undefined} onArrange={editsMenu ? arrange : undefined} areaId={areaId} onArea={areas?.held ? undefined : pickArea}
          onPayNow={() => void payNow()} onClear={newOrderWithUndo} onKeys={() => setKeysOpen(true)}
          leftPane={leftPane} onLeftPane={(p) => { setLeftPane(p); if (p === "menu") setSelOrder(null); }} openCount={feed.openCount} unpaidMinor={feed.unpaidMinor} ordersPanel={ordersPanel} middle={detailPane}>
          {overlays}
        </SimpleSell>
        {confirmed ? <SimpleConfirmed info={confirmed} onNew={() => setConfirmed(null)} /> : null}
      </>
    );
  }
  return (
    <PosShell title={<span className="hidden md:inline">{session?.user?.name}</span>}>
      {/* minmax(0,1fr): a bare 1fr can't shrink below its content, so a long switch or search row would push the
          order panel past the right edge of the screen. */}
      <div className="grid h-full grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="flex min-h-0 min-w-0 flex-col">
          <div className="flex flex-wrap items-center gap-2 border-b bg-pos-panel p-2">
            <OrderTypeSwitch value={cart.order_type} onChange={changeType} allowed={allowedTypes} />
            <div role="tablist" aria-label="Left column" className="ml-auto flex gap-1 rounded-lg bg-muted p-1">
              {(["menu", "orders"] as const).map((pane) => <button key={pane} type="button" role="tab" aria-selected={leftPane === pane} onClick={() => { setLeftPane(pane); if (pane === "menu") setSelOrder(null); }} className={`flex h-10 items-center gap-1.5 rounded-md px-3 text-sm font-semibold ${leftPane === pane ? "bg-card text-fg shadow-sm" : "text-fg-secondary hover:text-fg"}`}>{pane === "menu" ? "Menu" : "Orders"}{pane === "orders" && feed.openCount ? <span data-testid="orders-badge" className="grid h-5 min-w-5 place-items-center rounded-full bg-danger px-1 text-[11px] font-bold text-white">{feed.openCount}</span> : null}{pane === "orders" ? <span className="text-[10px] text-fg-muted">F7</span> : null}</button>)}
            </div>
            <button type="button" onClick={() => setKeysOpen(true)} aria-label="Keyboard shortcuts" className="grid h-10 w-10 place-items-center rounded-lg bg-muted text-base font-bold text-fg-secondary hover:text-fg">?</button>
          </div>
          {leftPane === "orders" ? (
            <div className="flex min-h-0 flex-1">
              <div className="flex w-[320px] shrink-0 flex-col border-r bg-card p-2">{ordersPanel}</div>
              <div className="min-h-0 flex-1 overflow-y-auto bg-card p-3">{detailPane ?? <div className="py-24 text-center text-fg-muted">Pick an order on the left, or search a token or table and press Enter.</div>}</div>
            </div>
          ) : (
          <div className="min-h-0 flex-1"><ItemGrid ref={searchRef} catalog={catalog} orderType={cart.order_type} settings={settings} onProduct={addProduct} onDeal={(d) => { setEditing(null); setDeal(d); }} onOpenItem={() => setOpenItem(true)} canOpenItem={true} onCode={scanner.lookupTyped} searchAction={scanner.cameraButton} onQuickAdd={(p) => addPicked(p, p.variants?.[0] ?? null)} /></div>
          )}
        </div>
        <div className="flex min-h-0 flex-col border-l">
          <QuickAddBar items={catalog.quick_add_items} currency={currency} showPrices={display.showPrices} onPick={quickAdd} />
          <div className="min-h-0 flex-1">
            <OrderPanel cart={shownCart} currency={currency} settings={settings} onQty={qtyWithUndo} onEditLine={editLine} onOverride={setOverride} onRemove={removeWithUndo}
              onCustomer={() => setCustomerOpen(true)} onTable={() => setTableOpen(true)} onWaiter={() => setWaiterOpen(true)} waiterRequired={waiterRequired} onNotes={() => { setEditing(null); setNotes(cart.notes); setNotesOpen(true); }} onStaffMeal={() => (cart.is_staff_meal ? void setStaffMeal(false) : setStaffOpen(true))}
              onHold={() => void hold()} onSend={send} onPay={openPay} onNew={newOrderWithUndo} busy={busy} canOverride={true} overrideNeedsPin={!can("prices.override")} onPreview={() => setBillOpen(true)}
              canRemove={canRemove} canDecrease={canDecrease} onPlaceUnpaid={unpaidOk ? placeUnpaid : undefined} unpaidLabel={unpaidLabel} onAddress={deliveryAddress.show} />
          </div>
        </div>
      </div>
      {overlays}
    </PosShell>
  );
}

export default function PosPage() {
  return <Suspense fallback={null}><SellScreen /></Suspense>;
}
