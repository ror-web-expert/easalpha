"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Banknote, ChevronDown, Clock3, CreditCard, Landmark, NotebookText, Percent, QrCode, Smartphone, Tag, Trash2, Users } from "lucide-react";
import type { Customer, PaymentInput, PaymentMethod } from "@/lib/types";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { billRows, cashSuggestions } from "@/lib/bill";
import { defaultPaymentMethod, payableTotals, roundsCash } from "@/lib/pos-rules";
import { lineAmount, lineExtras } from "@/lib/pricing";
import { chargeAmount, chargeDisplay, deliveryChargeFields, linkedTaxRate, resolveDeliveryCharge, resolveServiceCharge, serviceChargeDefault, serviceChargeFields, taxRateLabel, type ChargeState } from "@/lib/pos-charges";
import { settingValue, taxEnabled } from "@/lib/pricing";
import { loyaltyEnabled, type LoyaltySettings } from "@/lib/till-extras";
import type { Cart, CartCustomer } from "@/store/cart";
import { discountRows } from "@/lib/pos-discounts";
import { DiscountsPanel, type DiscountRunner } from "./discounts-panel";
import { moduleOn } from "@/lib/modules";
import { accountSummary, toCartCustomer } from "@/lib/pos-customers";
import { CustomerSearch } from "./customer-search";
import { SplitBillPanel } from "./split-bill";
import { splitToPayments, type SplitPerson, type SplitRow } from "@/lib/pos-split";
import { useCatalogStore } from "@/store/catalog";
import { useSyncStore } from "@/store/sync";
import { Button, Dialog, Field, Input, MoneyInput, Tabs } from "@/components/ui";
import { cn, titleCase } from "@/lib/utils";
import { SimpleHeader, SimplePill, typeBadgeClass, typeLabel } from "./simple-chrome";
import { useModalFocus } from "@/components/ui/modal-focus";
import { settingBool } from "@/lib/pos-rules";
import { OpenShiftStep } from "./open-shift-step";

export type TaxChoiceInput = { none: true } | { tax_rate_id: string };

interface Props {
  // onPay also gets the amount due the screen showed, so the page can check it against what the server will ask for.
  open: boolean; onClose: () => void; cart: Cart; onPay: (payments: PaymentInput[], tip_minor: number, due_minor: number) => Promise<void>; busy: boolean;
  /** SPEC Charges: the cashier changed or removed the service / delivery charge; the page saves the order and shows the new total. */
  onCharges?: (fields: Partial<Cart>) => Promise<void>;
  /** SPEC Tax: No Tax / linked rate. Online only; the page re-prices through the server. */
  onTaxChoice?: (choice: TaxChoiceInput) => Promise<void>;
  /** SPEC discounts: vouchers, loyalty points and redemption options, applied on the server. Online only. */
  onDiscount?: DiscountRunner;
  /** Simple mode phase 5 (docs/FLOWS.md/04-payment.html): the Unpaid tile places or completes the order
   *  with nothing paid, as the client's POS does, for roles the direct-unpaid setting allows. */
  onUnpaid?: () => void; unpaidLabel?: string;
  /** Khata without a customer: the cashier searches and attaches the customer here, without leaving payment. Also
   *  fills in the account figures of a customer that came with a saved order. */
  onCustomer?: (c: CartCustomer) => void;
  /** Simple mode (docs/FLOWS.md/04-payment.html): the whole screen is a page of its own, not a popup. */
  simple?: boolean;
}

/** payer: whose part this is on a split bill (a group order); a khata part goes on that person's own account. Unset: the order's customer. */
interface Split { method: PaymentMethod; amount_minor: number; tendered_minor: number; reference: string; payer?: SplitPerson | null }

/**
 * SPEC "Order payment behaviour": the screen pre-selects the store's default method (a reopened order opens on its
 * original one); the cashier may switch. The amount defaults to what is due and may be lowered for a part payment,
 * after which the order stays open with payment status Pending and the remaining due shown on the panel.
 * SPEC "Charges": service charge (and delivery charge on delivery orders) pre-fill from settings as a percent or a
 * fixed amount and can be changed or removed here. SPEC "Tax": a No Tax / rate choice appears only when the selected
 * method's finance account is linked to a tax rate.
 */
export function PaymentDialog({ open, onClose, cart, onPay, busy, onCharges, onTaxChoice, onDiscount, onCustomer, onUnpaid, unpaidLabel, simple }: Props) {
  const [changingCustomer, setChangingCustomer] = useState(false);
  // Internal methods (the canteen's company subsidy, salary deductions) are the system's, never a button on the till.
  const allMethods = useCatalogStore((s) => s.paymentMethods);
  const methods = useMemo(() => allMethods.filter((m) => !m.internal), [allMethods]);
  const catalog = useCatalogStore((s) => s.catalog);
  const shift = useCatalogStore((s) => s.shift);
  const status = useSyncStore((s) => s.status);
  const settings = catalog?.business.settings;
  const currency = catalog?.business.currency;
  const [tip, setTip] = useState(0);
  const [splits, setSplits] = useState<Split[]>([]);
  // amount and tendered are null until the cashier types them: the amount then follows what is due and the tender
  // follows the amount, so a lower total, a split or a part payment never shows change nobody handed over (QA T1, K2).
  // payer: a khata part for someone other than the order's customer (one friend of a table putting their share on their
  // own account); null means the order's customer.
  const [draft, setDraft] = useState<{ method: PaymentMethod | null; amount: number | null; tendered: number | null; reference: string; payer: SplitPerson | null }>({ method: null, amount: null, tendered: null, reference: "", payer: null });
  const [pickingPayer, setPickingPayer] = useState(false);
  // Khata only while the owner has customer accounts switched on (Settings, Modules); the API refuses it otherwise.
  const khataOn = moduleOn(useCatalogStore((s) => s.catalog?.business.settings), "customer_accounts");
  const active = useMemo(() => methods.filter((m) => m.active && (m.kind !== "khata" || khataOn)).sort((a, b) => a.sort_order - b.sort_order), [methods, khataOn]);
  const service = resolveServiceCharge(cart, settings);
  const delivery = resolveDeliveryCharge(cart, settings);
  // As the server will charge it: tips already taken plus this one; cash rounding on the first cash payment only,
  // after which the rounding stored with that payment stays in the total.
  const cash = roundsCash([...splits.map((s) => s.method.code), draft.method?.code], methods);
  const base = payableTotals(cart, { settings, tip_minor: tip, cash });
  const net = base.subtotal_minor - base.discount_minor;
  const total = base.total_minor;
  const paidBefore = cart.paid_minor ?? 0;
  const due = Math.max(0, total - paidBefore);
  const paid = splits.reduce((s, x) => s + x.amount_minor, 0);
  const remaining = Math.max(0, due - paid);
  const amountShown = draft.amount ?? remaining;
  const draftAmount = Math.min(amountShown, remaining);
  const isCash = draft.method?.kind === "cash";
  const tenderedShown = draft.tendered ?? draftAmount;
  // What the customer handed over for this part: what was typed, never less than the part; nothing typed is the part itself.
  const tenderFor = (amt: number) => (draft.tendered == null ? amt : Math.max(draft.tendered, amt));
  const change = splits.reduce((s, x) => s + (x.method.kind === "cash" ? Math.max(0, x.tendered_minor - x.amount_minor) : 0), 0) + (isCash ? Math.max(0, tenderedShown - draftAmount) : 0);
  // Read only when the dialog opens, so edits to the cart while it is open do not reset the splits.
  const latest = useRef({ settings, cart, status });
  latest.current = { settings, cart, status };
  // SPEC Tax: the choice is server-side, so it is hidden offline and when the method has no linked rate.
  const online = status !== "offline";
  const linked = online && onTaxChoice && taxEnabled(settings) ? linkedTaxRate(draft.method, catalog?.tax_rates) : null;
  const taxValue = cart.tax_choice === "none" ? "none" : linked && cart.tax_rate_id === linked.id ? "rate" : "";

  useEffect(() => {
    if (!open) return;
    setTip(0); setSplits([]); setChangingCustomer(false);
    const { settings: s, cart: c, status: st } = latest.current;
    const code = defaultPaymentMethod(s, c);
    const usable = (m: PaymentMethod) => st !== "offline" || m.works_offline;
    const pre = (code ? active.find((m) => m.code === code && usable(m)) : undefined) ?? active.find((m) => m.kind === "cash" && usable(m)) ?? active.find(usable) ?? null;
    // Nothing typed yet: opened again on the same order, the amount and tender show what is due (they were blank, QA T13).
    setDraft({ method: pre, amount: null, tendered: null, reference: "", payer: null });
    setPickingPayer(false);
  }, [open, active]);
  // A new amount due (a split taken, a coupon, a tip, the server's figure) puts the amount back on it; a typed tender stays.
  useEffect(() => { setDraft((d) => (d.amount === null ? d : { ...d, amount: null })); }, [remaining]);
  // A customer that came with a saved order (a table, a resumed or reopened order) has no account figures on the cart;
  // fetch them once Khata is picked, so the account line can say what they owe and their limit. A customer with a
  // balance but no known limit is fetched too (29 Dec 2026 review: a pick from the till's recent list carried none,
  // so the line showed no limit and gave no warning).
  const accountId = draft.method?.kind === "khata" && cart.customer && (cart.customer.balance_minor === undefined || cart.customer.credit_limit_minor === undefined) ? cart.customer.id : null;
  const onCustomerRef = useRef(onCustomer);
  onCustomerRef.current = onCustomer;
  useEffect(() => {
    if (!open || !accountId || !online || !onCustomerRef.current) return;
    let live = true;
    api<Customer>(`/customers/${accountId}`, { auth: "pos" })
      .then((c) => { if (live && latest.current.cart.customer?.id === c.id) onCustomerRef.current?.(toCartCustomer(c)); })
      .catch(() => {}); // not reachable: the line shows the name only
    return () => { live = false; };
  }, [open, accountId, online]);

  const pick = (m: PaymentMethod) => { setDraft({ method: m, amount: null, tendered: null, reference: "", payer: null }); setPickingPayer(false); };
  const offlineBlocked = status === "offline" && draft.method && !draft.method.works_offline;
  // Whose account a khata part goes on: the person picked for this part, else the order's customer.
  const payer: SplitPerson | null = draft.payer ?? cart.customer;
  const khataBlocked = draft.method?.kind === "khata" && !payer;
  const needsRef = !!draft.method?.needs_reference && !draft.reference.trim();
  // Offline the server cannot refuse a sale over the credit limit, and the replay rejects it with the order already
  // created and the sale lost (review item 4): the till refuses it here, from the saved balance and limit. Online the
  // server decides, with the live balance.
  const khataOverOffline = status === "offline" && draft.method?.kind === "khata" && !!payer && accountSummary(payer, draftAmount).over;
  const partial = remaining > 0 && amountShown > 0 && amountShown < remaining;
  const addSplit = () => {
    if (!draft.method) return;
    const amt = draftAmount;
    if (amt <= 0) return;
    setSplits([...splits, { method: draft.method, amount_minor: amt, tendered_minor: isCash ? tenderFor(amt) : 0, reference: draft.reference, payer: draft.method.kind === "khata" ? draft.payer : null }]);
    // The tender typed for this part went with it; the next part starts from its own amount, on the order's customer again.
    setDraft((d) => ({ ...d, tendered: null, payer: null }));
  };
  // The person on a part is sent only when it is someone's own share (the server takes the order's customer otherwise);
  // the name stays on the till for its own receipt (payOrder strips it).
  const toInputs = (list: Split[]): PaymentInput[] => list.map((s) => ({ method_code: s.method.code, amount_minor: s.amount_minor, tendered_minor: s.method.kind === "cash" ? s.tendered_minor : undefined, reference: s.reference || undefined,
    ...(s.payer ? { customer_id: s.payer.id, customer_name: s.payer.name } : {}) }));
  // The split-bill panel's parts, one per person, become splits; nothing is left, so Finish takes them all.
  const takeSplitRows = (rows: SplitRow[]) => {
    const parts = splitToPayments(rows, methods);
    setSplits([...splits, ...rows.map((r, i) => ({ method: methods.find((m) => m.code === r.method_code)!, amount_minor: parts[i].amount_minor, tendered_minor: parts[i].tendered_minor ?? 0, reference: r.reference.trim(), payer: r.person }))]);
    setOpenSection(null);
  };
  const payAll = async () => {
    let list = splits;
    if (remaining > 0 && draft.method && amountShown > 0) list = [...splits, { method: draft.method, amount_minor: draftAmount, tendered_minor: isCash ? tenderFor(draftAmount) : 0, reference: draft.reference, payer: draft.method.kind === "khata" ? draft.payer : null }];
    const sum = list.reduce((s, x) => s + x.amount_minor, 0);
    // No payments with nothing due: the page completes the order instead (a staff meal, or one already paid in full).
    if (sum <= 0 && !(cart.is_staff_meal && total === 0) && !settled) return;
    await onPay(toInputs(list), tip, due);
  };
  // The exact amount first, then what a customer can hand over in notes (Rs 50, 100, 500, 1,000, 5,000).
  const quick = cashSuggestions(remaining, currency ?? "PKR");
  const draftOk = !!draft.method && remaining > 0 && amountShown > 0 && !needsRef && !khataBlocked && !offlineBlocked && !khataOverOffline && (!isCash || tenderedShown >= draftAmount);
  // A reopened order whose new total is covered by what was paid has nothing left to take: Complete closes it (QA T5,
  // Pay sat disabled at Rs 0). What was paid above the total goes back first, through Refund overpaid on Orders.
  const settled = !cart.is_staff_meal && paidBefore > 0 && due === 0 && !splits.length;
  const overpaidMinor = settled ? Math.max(0, paidBefore - total) : 0;
  // A6 (22 Dec 2026): with pos.shift.required_for_cash on, cash waits until a shift is open; the box below the methods
  // opens one in place.
  const shiftRequired = settingBool(settings, "pos.shift.required_for_cash", false);
  const shiftBlocked = shiftRequired && !shift && (isCash || splits.some((x) => x.method.kind === "cash"));
  const canPay = !shiftBlocked && ((remaining === 0 && splits.length > 0) || draftOk || (cart.is_staff_meal && total === 0) || settled);
  const payLabel = settled ? "Complete order" : remaining === 0 && splits.length ? "Finish" : partial ? `Pay ${formatMoney(draftAmount, currency)} now` : `Pay ${formatMoney(remaining, currency)}`;
  // Charges cannot change once money has been taken against the order; the total they feed is already partly settled.
  const chargesLocked = !onCharges || paidBefore > 0 || splits.length > 0 || cart.is_staff_meal;
  // SPEC discounts: the same lock, and the lines by kind for the totals block.
  const discountsLocked = paidBefore > 0 || splits.length > 0 || cart.is_staff_meal;
  const discountLines = discountRows(cart.discounts, base.discount_minor, (id) => cart.lines.find((l) => l.id === id)?.name);
  // What the screen offers besides the money is the owner's choice (Settings, Point of Sale, Payment Screen; loyalty in
  // Settings, Loyalty points). The service charge shows only when one is set for this order type or is on the order.
  const allowed = (key: string) => { const v = settingValue<unknown>(settings, key, true); return v !== false && v !== "false"; };
  const serviceSet = service.value > 0 || serviceChargeDefault(settings, cart.order_type).value > 0;
  const showService = !chargesLocked && allowed("pos.payment.service_charge_editable") && serviceSet;
  const showDelivery = !chargesLocked && !!delivery;
  const showDiscounts = !!onDiscount && allowed("pos.payment.discounts");
  const showLoyalty = !!onDiscount && loyaltyEnabled(settings as unknown as LoyaltySettings);
  const showTip = allowed("pos.payment.tip");
  // Several people, one bill: offered while something is still to pay (a staff meal has nothing to split).
  const showSplit = remaining > 0 && !cart.is_staff_meal && allowed("pos.payment.split_bill");
  // One section open at a time, all closed when the screen opens: the cashier sees the methods and the money first.
  const [openSection, setOpenSection] = useState<string | null>(null);
  useEffect(() => { if (open) setOpenSection(null); }, [open]);
  const toggle = (id: string) => setOpenSection((cur) => (cur === id ? null : id));
  const loyaltyLine = (cart.discounts ?? []).find((d) => d.kind === "loyalty");
  const manualOff = base.discount_minor - (loyaltyLine?.amount_minor ?? 0);

  // The box under the methods: amount, tendered with the cash keys, reference, and the khata account lines. The same
  // box serves the classic dialog and the simple page.
  // Simple mode (owner's review of 22 Dec 2026): the method's own tile colour heads the card, the money fields are
  // tall and bold with a clear focus ring, and the cash keys and the picked one read as keys, not links.
  const tile = draft.method ? methodTileIcon(draft.method, active.findIndex((m) => m.id === draft.method?.id)) : null;
  const partHint = partial ? `Part payment: ${formatMoney(remaining - draftAmount, currency)} stays due and the order stays open as Pending.` : undefined;
  // A1 (canteen speed work, 22 Dec 2026): an order the kitchen already has (sent from a tablet, or placed unpaid) is
  // paid and completed here, not placed again. Only a brand-new or held cart "places" the order.
  const existing = cart.saved && !["draft", "held"].includes(cart.status);
  const methodBox = draft.method ? (
    <div className={cn("space-y-3", simple ? "rounded-[18px] border border-border bg-page p-4" : "rounded-lg border p-3")} data-testid="method-box">
      {simple && tile ? (
        <div className="flex items-center gap-3">
          <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", tile.tint)}>{tile.icon}</span>
          <span className="text-lg font-bold">{draft.method.name}</span>
          <SimplePill className="ml-auto bg-high px-3 py-1 text-xs text-fg-secondary ring-1 ring-border">{titleCase(draft.method.kind)}</SimplePill>
        </div>
      ) : <div className="flex items-center justify-between"><span className="font-semibold">{draft.method.name}</span><span className="text-sm text-fg-secondary">{titleCase(draft.method.kind)}</span></div>}
      {shiftBlocked ? <OpenShiftStep /> : null}
      <div className={cn("grid gap-3", draft.method.kind === "cash" && "sm:grid-cols-2")}>
        {simple ? <>
          <label className="flex flex-col gap-1.5"><span className={SIMPLE_LABEL}>Amount</span><MoneyInput large value={amountShown} onChange={(v) => setDraft({ ...draft, amount: v })} className={SIMPLE_MONEY} />{partHint ? <span className="text-xs text-fg-muted">{partHint}</span> : null}</label>
          {draft.method.kind === "cash" ? <label className="flex flex-col gap-1.5"><span className={SIMPLE_LABEL}>Tendered</span><MoneyInput large value={tenderedShown} onChange={(v) => setDraft({ ...draft, tendered: v })} className={SIMPLE_MONEY} /><span className="text-xs text-fg-muted">What the customer hands over. Change shows on the right.</span></label> : null}
        </> : <>
          <Field label="Amount" hint={partHint}><MoneyInput value={amountShown} onChange={(v) => setDraft({ ...draft, amount: v })} className="h-12 text-lg" /></Field>
          {draft.method.kind === "cash" ? <Field label="Tendered"><MoneyInput value={tenderedShown} onChange={(v) => setDraft({ ...draft, tendered: v })} className="h-12 text-lg" /></Field> : null}
        </>}
      </div>
      {draft.method.kind === "cash" ? (
        <div className="flex flex-wrap gap-2">{quick.map((v, i) => <button key={v} type="button" onClick={() => setDraft({ ...draft, tendered: v })} className={simple ? simpleKey(tenderedShown === v) : cn("min-h-11 rounded-lg border px-4 text-sm font-medium", draft.tendered === v ? "border-primary bg-primary-soft" : "bg-card hover:bg-muted")}>{simple && i === 0 && v === remaining ? <span className="mr-1.5 text-xs font-semibold opacity-70">Exact</span> : null}{formatMoney(v, currency)}</button>)}</div>
      ) : null}
      {draft.method.needs_reference || draft.method.kind === "card" || draft.method.kind === "wallet" || draft.method.kind === "bank" ? (
        <Field label={`Reference${draft.method.needs_reference ? " (required)" : ""}`}><Input value={draft.reference} onChange={(e) => setDraft({ ...draft, reference: e.target.value })} placeholder="Transaction id / last 4 digits" className={simple ? "h-12 rounded-2xl border-2 border-pos-bar/40 bg-high text-base shadow-sm hover:border-pos-bar/70 focus-visible:border-cta focus-visible:shadow-[0_0_0_3px_var(--cta-soft)]" : "h-12 text-base"} /></Field>
      ) : null}
      {draft.method.kind === "khata" && onCustomer && (khataBlocked || changingCustomer) ? (
        <div className="space-y-2 rounded-lg bg-warning-soft/50 p-3">
          <p className="text-sm font-semibold">Whose account is this for?</p>
          <CustomerSearch autoFocus onPick={(c) => { onCustomer(toCartCustomer(c)); setChangingCustomer(false); }} />
          <p className="text-xs text-fg-muted">A new customer: close this, add them with Customer (F3), then pay. Several people sharing the bill: use Split the bill below.</p>
        </div>
      ) : khataBlocked ? <p className="text-sm text-danger">Khata needs a customer on the order. Close this and pick one (F3).</p> : null}
      {draft.method.kind === "khata" && cart.customer && pickingPayer ? (
        <div className="space-y-2 rounded-lg bg-warning-soft/50 p-3" data-testid="payer-search">
          <p className="text-sm font-semibold">Whose account does this part go on?</p>
          <CustomerSearch autoFocus onPick={(c) => { setDraft((d) => ({ ...d, payer: { ...toCartCustomer(c), is_walk_in: c.is_walk_in } })); setPickingPayer(false); }} />
          <button type="button" className="text-sm font-medium text-primary hover:underline" onClick={() => setPickingPayer(false)}>Keep it on {cart.customer.name}</button>
        </div>
      ) : null}
      {draft.method.kind === "khata" && payer && !changingCustomer && !pickingPayer ? (() => {
        const acct = accountSummary(payer, draftAmount, currency);
        const known = [acct.owes, acct.limitText].filter(Boolean).join(" · ");
        const overText = acct.over && status === "offline" ? `${(acct.overText ?? "").replace(/ The till will refuse it\.$/, "")} With no internet the till cannot put this on account: take another method, or a smaller amount on khata.` : acct.overText;
        const other = !!draft.payer && draft.payer.id !== cart.customer?.id;
        return (
          <div className="space-y-1 rounded-lg border p-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate"><span className="text-fg-secondary">On account of </span><span className="font-semibold">{payer.name}</span>{other ? <span className="text-fg-secondary"> · this part only</span> : null}</span>
              <span className="flex shrink-0 gap-3">
                {other ? <button type="button" className="text-sm font-medium text-primary hover:underline" onClick={() => setDraft((d) => ({ ...d, payer: null }))}>Back to {cart.customer?.name ?? "the order's customer"}</button> : null}
                {!other && cart.customer ? <button type="button" className="text-sm font-medium text-primary hover:underline" onClick={() => setPickingPayer(true)}>Someone else&apos;s account</button> : null}
                {!other && onCustomer ? <button type="button" className="text-sm font-medium text-primary hover:underline" onClick={() => setChangingCustomer(true)}>Change</button> : null}
              </span>
            </div>
            {known || acct.afterText ? <div className="text-fg-secondary">{known}{known && acct.afterText ? " · " : ""}{acct.afterText ? <span className="font-medium text-fg">{acct.afterText}</span> : null}</div> : null}
            {overText ? <p className="text-danger">{overText}</p> : null}
          </div>
        );
      })() : null}
      {offlineBlocked ? <p className="text-sm text-danger">{draft.method.name} needs the internet. Use cash or khata while offline.</p> : null}
      {partial ? <Button variant="secondary" className="w-full" size="lg" onClick={addSplit} disabled={needsRef || khataBlocked || !!offlineBlocked || khataOverOffline || amountShown <= 0}>Add {formatMoney(draftAmount, currency)} and split the rest</Button> : null}
    </div>
  ) : null;

  if (simple) {
    if (!open) return null;
    return (
      <SimplePayPage cart={cart} currency={currency} onClose={onClose} busy={busy} status={status}
        active={active} draft={draft} pick={pick} onUnpaid={onUnpaid} unpaidLabel={unpaidLabel} methodBox={methodBox}
        linked={linked ? <Field label="Tax" hint={`${draft.method?.name} is linked to ${taxRateLabel(linked)}. The order is re-priced with your choice.`}>
          <Tabs value={taxValue} onChange={(v) => { if (busy) return; void onTaxChoice?.(v === "none" ? { none: true } : { tax_rate_id: linked.id }); }} items={[{ value: "none", label: "No Tax" }, { value: "rate", label: taxRateLabel(linked) }]} size="lg" />
        </Field> : null}
        discount={showDiscounts || showLoyalty ? { summary: manualOff > 0 ? `-${formatMoney(manualOff, currency)}` : "None",
          panel: <div className="space-y-4">
            {showDiscounts ? <DiscountsPanel part="discounts" cart={cart} currency={currency} online={online} busy={busy} locked={discountsLocked} totalDiscountMinor={base.discount_minor} onRun={onDiscount!} /> : null}
            {showLoyalty ? <div><p className="mb-1 text-sm font-semibold">Loyalty points</p><DiscountsPanel part="loyalty" cart={cart} currency={currency} online={online} busy={busy} locked={discountsLocked} totalDiscountMinor={base.discount_minor} onRun={onDiscount!} /></div> : null}
          </div> } : null}
        service={showService ? { summary: service.value > 0 ? `${chargeDisplay(service, currency)} · ${formatMoney(chargeAmount(service, net), currency)}` : "None",
          panel: <ChargeControl label="Service charge" state={service} netMinor={net} currency={currency} busy={busy} onApply={(x) => onCharges!(serviceChargeFields(x))} onRemove={() => onCharges!(serviceChargeFields({ mode: "percent", value: 0 }))} /> } : null}
        deliveryRow={showDelivery && delivery ? { summary: delivery.value > 0 ? formatMoney(chargeAmount(delivery, net), currency) : "None",
          panel: <ChargeControl label="Delivery charge" state={delivery} netMinor={net} currency={currency} busy={busy} onApply={(x) => onCharges!(deliveryChargeFields(x))} onRemove={() => onCharges!(deliveryChargeFields({ mode: "fixed", value: 0 }))} /> } : null}
        tip={showTip ? { value: tip, panel: <div className="flex flex-wrap items-end gap-2.5"><label className="flex flex-col gap-1.5"><span className={SIMPLE_LABEL}>Tip</span><MoneyInput large value={tip} onChange={setTip} className={cn(SIMPLE_MONEY, "w-44")} aria-label="Tip amount" /></label>{[0, 5000, 10000, 20000].map((v) => <button key={v} type="button" onClick={() => setTip(v)} className={cn(simpleKey(tip === v), "min-h-14")}>{v ? formatMoney(v, currency) : "No tip"}</button>)}</div> } : null}
        split={showSplit ? <SplitBillPanel simple remainingMinor={remaining} methods={active} currency={currency} offline={status === "offline"} host={cart.customer && !cart.customer.is_walk_in ? cart.customer : null} onApply={takeSplitRows} /> : null}
        splits={splits.length ? (
          <ul className="space-y-1 border-t pt-3 text-sm">
            {splits.map((x, i) => <li key={i} className="flex items-center justify-between"><span>{x.method.name}{x.payer ? ` · ${x.payer.name}` : ""}{x.reference ? ` · ${x.reference}` : ""}</span><span className="flex items-center gap-2 tabular">{formatMoney(x.amount_minor, currency)}<button onClick={() => setSplits(splits.filter((_, j) => j !== i))} aria-label="Remove"><Trash2 className="h-4 w-4 text-danger" /></button></span></li>)}
            <li className="flex justify-between font-semibold"><span>Remaining</span><span className="tabular">{formatMoney(remaining, currency)}</span></li>
          </ul>
        ) : null}
        billRows={billRows({ ...base, is_staff_meal: cart.is_staff_meal, discounts: discountLines, service_charge_label: `Service charge ${chargeDisplay(service, currency)}`.trim(), delivery_label: `Delivery ${delivery?.mode === "percent" ? chargeDisplay(delivery, currency) : ""}`.trim(), tax_label: cart.tax_choice === "none" ? "Tax (none)" : "Tax" }, currency)}
        total={total} due={due} paidBefore={paidBefore} change={change} settled={settled} overpaidMinor={overpaidMinor}
        canPay={canPay} payLabel={settled ? "Complete order" : remaining === 0 && splits.length ? "Finish" : partial ? `Pay ${formatMoney(draftAmount, currency)} now` : `${existing ? "Paid + Complete" : "Place order"} · ${formatMoney(remaining, currency)}`} payAll={payAll} />
    );
  }

  return (
    // Reviews 3.1 and 3.2: a fixed height that always fits the screen (1024 x 768 included). Only the method column
    // scrolls; the right column keeps the total and the change at the top, the itemised bill in the middle, and Pay
    // pinned at the bottom, so the primary action is never below the fold.
    <Dialog open={open} onClose={onClose} title={cart.reopened ? "Payment (F8) · reopened order" : "Payment (F8)"} description={cart.reopened ? "A reopened order is completed through the payment screen. It opens on its original method." : undefined} size="2xl" className="h-[95dvh] sm:h-[min(95dvh,900px)] sm:max-h-[95dvh]">
      <div className="grid h-full min-h-0 grid-rows-[minmax(0,1fr)_auto] gap-4 pb-2 md:grid-cols-[minmax(0,1fr)_400px] md:grid-rows-1 md:gap-5">
        <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain pr-1" data-testid="payment-methods">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {active.map((m) => (
              <button key={m.id} onClick={() => pick(m)} disabled={status === "offline" && !m.works_offline} className={cn("flex min-h-14 flex-col items-center justify-center rounded-lg border px-2 text-base font-semibold disabled:opacity-40", draft.method?.id === m.id ? "border-primary bg-primary-soft" : "bg-card hover:bg-muted")}>
                {m.name}
                {status === "offline" && !m.works_offline ? <span className="text-xs font-normal text-fg-muted">needs internet</span> : null}
              </button>
            ))}
            {onUnpaid ? (
              <button onClick={() => { onClose(); onUnpaid(); }} disabled={busy} className="flex min-h-14 flex-col items-center justify-center rounded-lg border border-amber-300 bg-amber-50 px-2 text-base font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-40" title="Place the order with nothing paid; take the money later from Orders">
                {unpaidLabel ?? "Unpaid"}<span className="text-xs font-normal">pay later</span>
              </button>
            ) : null}
            {!active.length ? <p className="col-span-full text-sm text-fg-muted">No payment methods. Add them in the admin.</p> : null}
          </div>
          {linked ? (
            <Field label="Tax" hint={`${draft.method?.name} is linked to ${taxRateLabel(linked)}. The order is re-priced with your choice.`}>
              <Tabs value={taxValue} onChange={(v) => { if (busy) return; void onTaxChoice?.(v === "none" ? { none: true } : { tax_rate_id: linked.id }); }} items={[{ value: "none", label: "No Tax" }, { value: "rate", label: taxRateLabel(linked) }]} size="lg" />
            </Field>
          ) : null}
          {methodBox}
          {showSplit || showService || showDelivery || showDiscounts || showLoyalty || showTip ? (
            <div className="divide-y rounded-lg border" data-testid="payment-extras">
              {showSplit ? (
                <Section id="split" title="Split the bill" icon={<Users className="h-4 w-4 text-fg-muted" />} summary={splits.some((s) => s.payer) ? `${new Set(splits.map((s) => s.payer?.id ?? "host")).size} people` : "Several people, one bill"} open={openSection === "split"} onToggle={toggle}>
                  <SplitBillPanel remainingMinor={remaining} methods={active} currency={currency} offline={status === "offline"} host={cart.customer && !cart.customer.is_walk_in ? cart.customer : null} onApply={takeSplitRows} />
                </Section>
              ) : null}
              {showService ? (
                <Section id="service" title="Service charge" summary={service.value > 0 ? `${chargeDisplay(service, currency)} · ${formatMoney(chargeAmount(service, net), currency)}` : "Removed"} open={openSection === "service"} onToggle={toggle}>
                  <ChargeControl label="Service charge" state={service} netMinor={net} currency={currency} busy={busy}
                    onApply={(s) => onCharges!(serviceChargeFields(s))} onRemove={() => onCharges!(serviceChargeFields({ mode: "percent", value: 0 }))} />
                </Section>
              ) : null}
              {showDelivery && delivery ? (
                <Section id="delivery" title="Delivery charge" summary={delivery.value > 0 ? formatMoney(chargeAmount(delivery, net), currency) : "None"} open={openSection === "delivery"} onToggle={toggle}>
                  <ChargeControl label="Delivery charge" state={delivery} netMinor={net} currency={currency} busy={busy}
                    onApply={(s) => onCharges!(deliveryChargeFields(s))} onRemove={() => onCharges!(deliveryChargeFields({ mode: "fixed", value: 0 }))} />
                </Section>
              ) : null}
              {showDiscounts ? (
                <Section id="discount" title="Discount" summary={manualOff > 0 ? `-${formatMoney(manualOff, currency)}` : "None"} open={openSection === "discount"} onToggle={toggle}>
                  <DiscountsPanel part="discounts" cart={cart} currency={currency} online={online} busy={busy} locked={discountsLocked} totalDiscountMinor={base.discount_minor} onRun={onDiscount!} />
                </Section>
              ) : null}
              {showLoyalty ? (
                <Section id="loyalty" title="Loyalty points" summary={loyaltyLine ? `-${formatMoney(loyaltyLine.amount_minor ?? 0, currency)}` : cart.customer ? "Not used" : "Needs a customer (F3)"} open={openSection === "loyalty"} onToggle={toggle}>
                  <DiscountsPanel part="loyalty" cart={cart} currency={currency} online={online} busy={busy} locked={discountsLocked} totalDiscountMinor={base.discount_minor} onRun={onDiscount!} />
                </Section>
              ) : null}
              {showTip ? (
                <Section id="tip" title="Tip" summary={tip ? formatMoney(tip, currency) : "None"} open={openSection === "tip"} onToggle={toggle}>
                  <div className="flex flex-wrap gap-2"><MoneyInput value={tip} onChange={setTip} className="h-12 w-40" aria-label="Tip amount" />{[0, 5000, 10000, 20000].map((v) => <button key={v} onClick={() => setTip(v)} className={cn("min-h-12 rounded-lg border px-4 text-sm", tip === v ? "border-primary bg-primary-soft" : "bg-card hover:bg-muted")}>{v ? formatMoney(v, currency) : "None"}</button>)}</div>
                </Section>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="flex min-h-0 flex-col rounded-lg bg-muted p-4">
          <div className="text-sm text-fg-secondary">{paidBefore ? "Amount due" : "Total due"}</div>
          <div className="text-4xl font-bold tabular">{formatMoney(due, currency)}</div>
          {settled ? (
            <p className={cn("mt-2 text-sm", overpaidMinor ? "text-warning-ink" : "text-fg-secondary")}>
              {overpaidMinor ? `${formatMoney(overpaidMinor, currency)} was paid above the new total. Refund it first (Orders, Refund overpaid), then complete the order.` : "Paid in full. Complete the order to close it."}
            </p>
          ) : null}
          {change > 0 ? <div className="mt-3 rounded-md bg-success-soft p-3 text-success-ink"><div className="text-sm font-medium">Change</div><div className="text-4xl font-bold tabular">{formatMoney(change, currency)}</div></div> : null}
          <div className="mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <ul className="mb-2 hidden space-y-1.5 border-b pb-2 text-sm md:block" aria-label="Items">
            {cart.lines.filter((l) => l.status !== "cancelled").map((l) => (
              <li key={l.key} className="flex justify-between gap-2">
                <span className="min-w-0">
                  <span className="font-medium">{l.quantity !== 1 ? `${l.quantity} × ` : ""}{l.name}</span>
                  {lineExtras(l).length ? <span className="block text-xs text-fg-secondary">{lineExtras(l).map((m) => m.name).join(", ")}</span> : null}
                  {l.notes ? <span className="block text-xs italic text-fg-secondary">“{l.notes}”</span> : null}
                </span>
                <span className="shrink-0 tabular">{formatMoney(lineAmount(l), currency)}</span>
              </li>
            ))}
          </ul>
          <div className="space-y-1 text-sm text-fg-secondary">
            {billRows({ ...base, is_staff_meal: cart.is_staff_meal, discounts: discountLines, service_charge_label: `Service charge ${chargeDisplay(service, currency)}`.trim(), delivery_label: `Delivery ${delivery?.mode === "percent" ? chargeDisplay(delivery, currency) : ""}`.trim(), tax_label: cart.tax_choice === "none" ? "Tax (none)" : "Tax" }, currency).map((r) => (
              <div key={r.key} className={cn("flex justify-between gap-2", r.info && "text-xs text-fg-muted")}><span className="truncate">{r.label}</span><span className="shrink-0 tabular">{r.amount_minor < 0 ? `-${formatMoney(-r.amount_minor, currency)}` : formatMoney(r.amount_minor, currency)}</span></div>
            ))}
            {paidBefore ? <div className="flex justify-between"><span>Total</span><span className="tabular">{formatMoney(total, currency)}</span></div> : null}
            {paidBefore ? <div className="flex justify-between"><span>Already paid</span><span className="tabular">-{formatMoney(paidBefore, currency)}</span></div> : null}
          </div>
          {splits.length ? (
            <ul className="mt-3 space-y-1 border-t pt-3 text-sm">
              {splits.map((s, i) => <li key={i} className="flex items-center justify-between"><span>{s.method.name}{s.payer ? ` · ${s.payer.name}` : ""}{s.reference ? ` · ${s.reference}` : ""}</span><span className="flex items-center gap-2 tabular">{formatMoney(s.amount_minor, currency)}<button onClick={() => setSplits(splits.filter((_, j) => j !== i))} aria-label="Remove"><Trash2 className="h-4 w-4 text-danger" /></button></span></li>)}
              <li className="flex justify-between font-semibold"><span>Remaining</span><span className="tabular">{formatMoney(remaining, currency)}</span></li>
            </ul>
          ) : null}
          </div>
          <div className="mt-3 shrink-0 border-t pt-3">
            <Button size="xl" className="w-full" onClick={payAll} loading={busy} disabled={!canPay}><Banknote className="h-5 w-5" /> {payLabel}</Button>
            <Button variant="ghost" className="mt-1 w-full" onClick={onClose}>Back (Esc)</Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

/**
 * SPEC Charges: one charge as an editable value with a "%" / "Rs" mode toggle. The pre-filled value is the setting
 * default (or the order's own value); Apply saves it on the order, Remove sets it to zero. Switching the mode keeps
 * the same money amount so the cashier sees what the change is worth before applying it.
 */
function ChargeControl({ label, state, netMinor, currency, busy, onApply, onRemove }: { label: string; state: ChargeState; netMinor: number; currency?: string; busy: boolean; onApply: (s: ChargeState) => Promise<void>; onRemove: () => Promise<void> }) {
  const [mode, setMode] = useState(state.mode);
  const [value, setValue] = useState(state.value);
  useEffect(() => { setMode(state.mode); setValue(state.value); }, [state.mode, state.value]);
  const dirty = mode !== state.mode || value !== state.value;
  const amount = chargeAmount({ mode, value }, netMinor);
  const switchMode = (m: typeof mode) => {
    if (m === mode) return;
    setMode(m);
    setValue(m === "fixed" ? amount : netMinor > 0 ? Number(((amount / netMinor) * 100).toFixed(2)) : 0);
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div role="group" aria-label={`${label} mode`} className="flex overflow-hidden rounded-full border border-border-strong">
        {(["percent", "fixed"] as const).map((m) => (
          <button key={m} type="button" aria-pressed={mode === m} onClick={() => switchMode(m)} className={cn("h-10 px-3 text-sm font-medium", mode === m ? "bg-sidebar-active-bg text-sidebar-active" : "text-fg hover:bg-fg/8", m === "fixed" && "border-l border-border-strong")}>{m === "percent" ? "%" : "Rs"}</button>
        ))}
      </div>
      {mode === "percent"
        ? <Input type="number" inputMode="decimal" min={0} step="0.5" value={value === 0 ? "" : value} onChange={(e) => setValue(Math.max(0, parseFloat(e.target.value || "0") || 0))} className="h-10 w-24 tabular" aria-label={`${label} percent`} />
        : <MoneyInput value={value} onChange={(v) => setValue(Math.max(0, v))} className="h-10 w-32" aria-label={`${label} amount`} />}
      <span className="text-sm text-fg-secondary tabular">= {formatMoney(amount, currency)}</span>
      <div className="ml-auto flex gap-1">
        <Button size="sm" variant="secondary" disabled={!dirty || busy} onClick={() => onApply({ mode, value })}>Apply</Button>
        <Button size="sm" variant="ghost" disabled={busy || (state.value === 0 && !dirty)} onClick={onRemove}>Remove</Button>
      </div>
    </div>
  );
}

/** One extra on the payment screen (service charge, discount, loyalty, tip): a row with its current value that opens to edit. */
function Section({ id, title, summary, open, onToggle, icon, children }: { id: string; title: string; summary: string; open: boolean; onToggle: (id: string) => void; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <button type="button" aria-expanded={open} aria-controls={`pay-${id}`} onClick={() => onToggle(id)} className="flex min-h-12 w-full items-center gap-3 px-3 text-left hover:bg-muted">
        {icon}
        <span className="flex-1 font-medium">{title}</span>
        <span className="text-sm text-fg-secondary"><span>{summary}</span></span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-fg-muted transition-transform", open && "rotate-180")} />
      </button>
      {open ? <div id={`pay-${id}`} className="px-3 pb-3 pt-1">{children}</div> : null}
    </div>
  );
}

/** The soft tile icon for a payment method, by its kind (docs/FLOWS.md/04-payment.html). */
export function methodTileIcon(m: PaymentMethod, i: number): { icon: React.ReactNode; tint: string } {
  const wallets = ["bg-teal-100 text-teal-800", "bg-rose-100 text-rose-800"];
  switch (m.kind) {
    case "cash": return { icon: <Banknote className="h-6 w-6" />, tint: "bg-green-100 text-green-800" };
    case "card": return { icon: <CreditCard className="h-6 w-6" />, tint: "bg-blue-100 text-blue-800" };
    case "wallet": return { icon: <Smartphone className="h-6 w-6" />, tint: wallets[i % wallets.length] };
    case "bank": return { icon: <Landmark className="h-6 w-6" />, tint: "bg-violet-100 text-violet-800" };
    case "khata": return { icon: <NotebookText className="h-6 w-6" />, tint: "bg-orange-100 text-orange-800" };
    default: return { icon: <QrCode className="h-6 w-6" />, tint: "bg-amber-100 text-amber-800" };
  }
}

/** Simple payment page: field label, tall money field, and a cash key or tip key (picked one in the bar's navy). */
const SIMPLE_LABEL = "text-xs font-bold uppercase tracking-wide text-fg-secondary";
const SIMPLE_MONEY = "h-14 rounded-2xl border-2 border-pos-bar/40 bg-high text-xl font-bold shadow-sm hover:border-pos-bar/70 focus-visible:border-cta focus-visible:shadow-[0_0_0_3px_var(--cta-soft)]";
const simpleKey = (on: boolean) => cn("flex min-h-12 items-center rounded-2xl border-2 px-4 text-sm font-bold tabular transition", on ? "border-pos-bar bg-pos-bar text-white shadow-sm" : "border-pos-bar/30 bg-high text-fg hover:border-pos-bar/60 hover:bg-primary-soft/40");

/** One card row of the simple payment page: Discount or Service charge, with its value and an Add button that opens it. */
function SimplePayRow({ icon, tint, title, summary, open, onToggle, children }: { icon: React.ReactNode; tint: string; title: string; summary?: string; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <div className="rounded-[18px] border border-border bg-high px-4 py-3">
      <div className="flex items-center gap-3">
        <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", tint)}>{icon}</span>
        <span className="text-base font-bold">{title}</span>
        {summary && summary !== "None" ? <span className="text-sm font-semibold text-fg-secondary">{summary}</span> : null}
        <button type="button" aria-expanded={open} onClick={onToggle} className="ml-auto min-h-11 rounded-xl border border-pos-bar bg-high px-5 text-sm font-semibold text-primary-ink hover:bg-primary-soft">{open ? "Close" : summary && summary !== "None" ? "Edit" : "Add"}</button>
      </div>
      {open ? <div className="pt-3">{children}</div> : null}
    </div>
  );
}

interface SimplePayPageProps {
  cart: Cart; currency?: string; onClose: () => void; busy: boolean; status: string;
  active: PaymentMethod[]; draft: { method: PaymentMethod | null }; pick: (m: PaymentMethod) => void;
  onUnpaid?: () => void; unpaidLabel?: string; methodBox: React.ReactNode; linked: React.ReactNode;
  discount: { summary: string; panel: React.ReactNode } | null;
  service: { summary: string; panel: React.ReactNode } | null;
  deliveryRow: { summary: string; panel: React.ReactNode } | null;
  tip: { value: number; panel: React.ReactNode } | null;
  split: React.ReactNode; splits: React.ReactNode;
  billRows: { key: string; label: string; amount_minor: number; info?: boolean }[];
  total: number; due: number; paidBefore: number; change: number; settled: boolean; overpaidMinor: number;
  canPay: boolean; payLabel: string; payAll: () => Promise<void>;
}

/** Simple mode's Complete payment page (04-payment.html): a full screen, no popup. */
function SimplePayPage(p: SimplePayPageProps) {
  const [openRow, setOpenRow] = useState<string | null>(null);
  // The page takes the keyboard when it opens and gives it back when it closes (modal-focus.ts). Left in the menu search
  // behind it, Escape did not go back to the order, and typing and Enter there could add an item behind the payment
  // page (review of 22 Dec 2026).
  const page = useRef<HTMLDivElement>(null);
  useModalFocus(true, page);
  const titleId = useId();
  const items = p.cart.lines.filter((l) => l.status !== "cancelled");
  const count = items.reduce((s, l) => s + l.quantity, 0);
  const toggleRow = (id: string) => setOpenRow((cur) => (cur === id ? null : id));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); p.onClose(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  return (
    <div ref={page} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} className="fixed inset-0 z-50 flex flex-col bg-page outline-none">
      <SimpleHeader titleId={titleId} back={p.onClose} backLabel="Back to order" title={p.cart.reopened ? "Complete payment · reopened order" : "Complete payment"} subtitle={`${count} item${count === 1 ? "" : "s"} · ${formatMoney(p.total, p.currency)}`}
        right={<SimplePill className={cn("px-4 py-2 text-sm", typeBadgeClass(p.cart.order_type))}>{typeLabel(p.cart.order_type)}</SimplePill>} />
      <div className="flex min-h-0 flex-1 flex-wrap items-start gap-4 overflow-y-auto p-4">
        <main className="flex min-w-0 flex-[999_1_560px] flex-col gap-3.5">
          {p.discount ? <SimplePayRow icon={<Tag className="h-5 w-5" />} tint="bg-rose-100 text-rose-800" title="Discount" summary={p.discount.summary} open={openRow === "discount"} onToggle={() => toggleRow("discount")}>{p.discount.panel}</SimplePayRow> : null}
          {p.service ? <SimplePayRow icon={<Percent className="h-5 w-5" />} tint="bg-blue-100 text-blue-800" title="Service charge" summary={p.service.summary} open={openRow === "service"} onToggle={() => toggleRow("service")}>{p.service.panel}</SimplePayRow> : null}
          {p.deliveryRow ? <SimplePayRow icon={<Percent className="h-5 w-5" />} tint="bg-teal-100 text-teal-800" title="Delivery charge" summary={p.deliveryRow.summary} open={openRow === "delivery"} onToggle={() => toggleRow("delivery")}>{p.deliveryRow.panel}</SimplePayRow> : null}
          {p.tip ? <SimplePayRow icon={<Banknote className="h-5 w-5" />} tint="bg-green-100 text-green-800" title="Tip" summary={p.tip.value ? formatMoney(p.tip.value, p.currency) : "None"} open={openRow === "tip"} onToggle={() => toggleRow("tip")}>{p.tip.panel}</SimplePayRow> : null}
          <section className="flex flex-col gap-3.5 rounded-xl border border-border bg-high p-3.5">
            <h2 className="text-[15px] font-bold">Payment method</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="payment-methods">
              {p.active.map((m, i) => {
                const { icon, tint } = methodTileIcon(m, i);
                const off = p.status === "offline" && !m.works_offline;
                const sel = p.draft.method?.id === m.id;
                return (
                  <button key={m.id} type="button" aria-pressed={sel} disabled={off} onClick={() => p.pick(m)}
                    className={cn("flex min-h-[76px] flex-col items-center justify-center gap-2 rounded-[10px] border-2 p-2 transition disabled:opacity-40", sel ? "border-cta bg-orange-100/60" : "border-border bg-high hover:border-cta/50")}>
                    <span className={cn("grid h-9 w-9 place-items-center rounded-[10px]", tint)}>{icon}</span>
                    <span className="text-sm font-semibold">{m.name}</span>
                    {off ? <span className="text-xs text-fg-muted">needs internet</span> : null}
                  </button>
                );
              })}
              {p.onUnpaid ? (
                <button type="button" onClick={() => { p.onClose(); p.onUnpaid?.(); }} disabled={p.busy} title="Place the order with nothing paid; take the money later from Orders"
                  className="flex min-h-[76px] flex-col items-center justify-center gap-2 rounded-[10px] border-2 border-border bg-high p-2 transition hover:border-cta/50 disabled:opacity-40">
                  <span className="grid h-9 w-9 place-items-center rounded-[10px] bg-amber-100 text-amber-800"><Clock3 className="h-6 w-6" /></span>
                  <span className="text-sm font-semibold">{p.unpaidLabel ?? "Unpaid"}, pay later</span>
                </button>
              ) : null}
              {!p.active.length ? <p className="col-span-full text-sm text-fg-muted">No payment methods. Add them in the admin.</p> : null}
            </div>
            {p.onUnpaid ? <p className="text-sm text-fg-muted">Unpaid keeps the order open. Take the payment later from Orders.</p> : null}
            {p.linked}
            {p.methodBox}
            {p.split ? (
              <div className={cn("rounded-xl border transition", openRow === "split" ? "border-violet-300 bg-violet-50/60" : "border-border bg-page")}>
                <button type="button" aria-expanded={openRow === "split"} onClick={() => toggleRow("split")} className="flex min-h-12 w-full items-center gap-3 rounded-xl px-4 text-left hover:bg-violet-50/80">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-violet-100 text-violet-800"><Users className="h-5 w-5" /></span>
                  <span className="flex min-w-0 flex-col"><span className="text-sm font-bold">Split payment</span><span className="text-xs text-fg-secondary">Several people, one bill: each pays their part their own way.</span></span>
                  <span className={cn("ml-auto flex min-h-10 shrink-0 items-center gap-1 rounded-xl px-4 text-sm font-semibold", openRow === "split" ? "bg-violet-700 text-white" : "border border-violet-300 bg-high text-violet-800")}>{openRow === "split" ? "Close" : "Split"}<ChevronDown className={cn("h-4 w-4 transition", openRow === "split" && "rotate-180")} /></span>
                </button>
                {openRow === "split" ? <div className="px-4 pb-4">{p.split}</div> : null}
              </div>
            ) : null}
          </section>
        </main>
        <aside aria-label="Order summary" className="flex max-w-[420px] flex-[1_1_360px] flex-col gap-3.5 rounded-xl border border-border bg-high p-3.5">
          <h2 className="text-[15px] font-bold">Order summary</h2>
          <table className="w-full">
            <thead><tr>
              <th className="w-1/2 border-b border-border px-1 py-1.5 text-left text-xs font-semibold text-fg-muted">Item</th>
              <th className="w-[14%] border-b border-border px-1 py-1.5 text-center text-xs font-semibold text-fg-muted">Qty</th>
              <th className="border-b border-border px-1 py-1.5 text-right text-xs font-semibold text-fg-muted">Amount</th>
            </tr></thead>
            <tbody>
              {items.map((l) => (
                <tr key={l.key}>
                  <td className="border-b border-border/60 px-1 py-2.5 text-[13px] font-semibold">{l.name}{lineExtras(l).length ? <span className="block text-xs font-normal text-fg-secondary">{lineExtras(l).map((m) => m.name).join(", ")}</span> : null}</td>
                  <td className="border-b border-border/60 px-1 py-2.5 text-center text-[15px] tabular">{l.quantity}</td>
                  <td className="border-b border-border/60 px-1 py-2.5 text-right text-[13px] font-semibold tabular">{formatMoney(lineAmount(l), p.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex flex-col gap-1 text-sm text-fg-secondary">
            {p.billRows.map((r) => (
              <div key={r.key} className={cn("flex justify-between gap-2", r.info && "text-xs text-fg-muted")}><span className="truncate">{r.label}</span><span className="shrink-0 tabular">{r.amount_minor < 0 ? `-${formatMoney(-r.amount_minor, p.currency)}` : formatMoney(r.amount_minor, p.currency)}</span></div>
            ))}
            {p.paidBefore ? <div className="flex justify-between"><span>Already paid</span><span className="tabular">-{formatMoney(p.paidBefore, p.currency)}</span></div> : null}
          </div>
          <div className="flex items-baseline justify-between"><span className="text-[15px] font-bold">{p.paidBefore ? "Due" : "Total"}</span><span className="whitespace-nowrap text-xl font-bold tabular">{formatMoney(p.due, p.currency)}</span></div>
          {p.settled ? <p className={cn("text-sm", p.overpaidMinor ? "text-warning-ink" : "text-fg-secondary")}>{p.overpaidMinor ? `${formatMoney(p.overpaidMinor, p.currency)} was paid above the new total. Refund it first (Orders, Refund overpaid), then complete the order.` : "Paid in full. Complete the order to close it."}</p> : null}
          {p.change > 0 ? <div className="rounded-[10px] bg-success-soft p-3 text-success-ink"><div className="text-sm font-medium">Change</div><div className="text-3xl font-bold tabular">{formatMoney(p.change, p.currency)}</div></div> : null}
          {p.splits}
          <div className="flex flex-col gap-1.5 rounded-[10px] bg-page px-3.5 py-3 text-sm">
            <div className="flex justify-between"><span className="text-fg-muted">Customer</span><span className="font-semibold">{p.cart.customer?.name || p.cart.guest_name || "Walk-in customer"}</span></div>
            {p.cart.waiter_name ? <div className="flex justify-between"><span className="text-fg-muted">Waiter</span><span className="font-semibold">{p.cart.waiter_name}</span></div> : null}
            {p.cart.table_code ? <div className="flex justify-between"><span className="text-fg-muted">Table</span><span className="font-semibold">{p.cart.table_code}</span></div> : null}
          </div>
          <Button size="xl" className="h-[var(--t-pay)] min-h-0 w-full rounded-[10px] text-sm" onClick={p.payAll} loading={p.busy} disabled={!p.canPay}>{p.payLabel}</Button>
        </aside>
      </div>
    </div>
  );
}
