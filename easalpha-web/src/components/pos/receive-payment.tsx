"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Banknote } from "lucide-react";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { Customer } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { accountPaymentReceipt, receiveCustomerPayment, type AccountCustomer, type ReceiveResult } from "@/lib/customer-payments";
import { overpayWarning } from "@/lib/khata-overpay";
import { referenceNeeded, referenceUsed } from "@/lib/khata-reference";
import { uuid } from "@/lib/utils";
import { paymentReceiptLines, printJob, toastPrintFailed } from "@/lib/print";
import { useApproval } from "@/components/approval";
import { useCatalogStore } from "@/store/catalog";
import { useSyncStore } from "@/store/sync";
import { Button, ConfirmDialog, Dialog, Field, Input, MoneyInput, Select } from "@/components/ui";
import { toast } from "@/store/toast";

/**
 * Money received against a customer's account at the till (review, debit side, items 1 to 3): the amount, a cash, card,
 * wallet or bank method and a reference; recorded on the server, or queued as a customer_payment while offline, then
 * the ACCOUNT PAYMENT receipt is printed. A cashier without khata.collect is asked for a manager's PIN the usual way.
 */
export function ReceivePaymentDialog({ open, onClose, customer, onReceived }: { open: boolean; onClose: () => void; customer: AccountCustomer; onReceived?: (newBalanceMinor: number | null) => void }) {
  const allMethods = useCatalogStore((s) => s.paymentMethods);
  const settings = useCatalogStore((s) => s.catalog?.business.settings);
  const currency = useCatalogStore((s) => s.catalog?.business.currency);
  const status = useSyncStore((s) => s.status);
  const offline = status === "offline";
  // Khata cannot settle khata, and internal methods (the canteen subsidy, salary deductions) are the system's.
  const methods = useMemo(() => allMethods.filter((m) => m.active && !m.internal && m.kind !== "khata" && (!offline || m.works_offline)).sort((a, b) => a.sort_order - b.sort_order), [allMethods, offline]);
  const { run, dialog } = useApproval();
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState("");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  // The balance as the server has it when the form opens (khata audit of 30 Dec 2026, finding 02): the row this was
  // opened from may be older than the last payment. Offline, or if it does not answer, the till's own figure is used.
  const [fresh, setFresh] = useState<{ id: string; balance_minor: number } | null>(null);
  const [reading, setReading] = useState(false);
  const [usedReference, setUsedReference] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setFresh(null); setUsedReference(null);
    if (offline) { setReading(false); return; }
    let gone = false;
    setReading(true);
    api<Customer>(`/customers/${customer.id}`, { auth: "pos", timeoutMs: 6000 }).then((c) => { if (!gone && typeof c?.balance_minor === "number") setFresh({ id: customer.id, balance_minor: c.balance_minor }); }).catch(() => {}).finally(() => { if (!gone) setReading(false); });
    return () => { gone = true; };
  }, [open, offline, customer.id]);
  // One payment id per opening of the dialog: pressing Receive again after an error re-sends the same payment, which the
  // server answers with the one it already recorded (QA 6 Nov 2026: a second press took the money twice).
  const paymentId = useRef(uuid());
  const methodsNow = useRef(methods);
  methodsNow.current = methods;
  // The form starts empty when the dialog opens, and only then (web-till#8: every refresh of the method list, which
  // comes as a new array, or the till going offline cleared the amount and the reference and put the method back to
  // cash, so a bank transfer typed again in a hurry was recorded as cash).
  useEffect(() => {
    if (!open) return;
    paymentId.current = uuid(); setAmount(0); setReference("");
    setMethod(methodsNow.current.find((m) => m.kind === "cash")?.code ?? methodsNow.current[0]?.code ?? "");
  }, [open]);
  // A method that leaves the list while the form is open (one that needs the internet, when the till goes offline) falls
  // back to cash; the amount and the reference stay.
  useEffect(() => {
    if (open) setMethod((cur) => (methods.some((m) => m.code === cur) ? cur : methods.find((m) => m.kind === "cash")?.code ?? methods[0]?.code ?? ""));
  }, [open, methods]);
  const chosen = methods.find((m) => m.code === method);
  const refRequired = referenceNeeded(chosen);
  const needsRef = refRequired && !reference.trim();
  const ok = amount > 0 && !!chosen && !needsRef && !busy && !reading;
  const balance = fresh?.id === customer.id ? fresh.balance_minor : customer.balance_minor;
  const over = overpayWarning(amount, balance, currency);
  const [askOver, setAskOver] = useState(false);
  const owes = balance == null ? null : balance > 0 ? `Owes ${formatMoney(balance, currency)}.` : balance < 0 ? `${formatMoney(-balance, currency)} in credit.` : "Owes nothing.";

  /** The receipt goes out after the dialog has closed: a printer problem never makes a recorded payment look failed. */
  const printReceipt = async (r: ReceiveResult) => {
    try {
      const printed = await printJob({ role: "receipt", lines: paymentReceiptLines(accountPaymentReceipt(r), { settings }) }, { settings });
      if (!printed.ok) toastPrintFailed("Payment recorded, but the receipt did not print", printed);
    } catch (e) { toast.error("Payment recorded, but the receipt did not print", errorMessage(e)); }
  };

  const submit = async (sure = false, sameReference = false) => {
    if (!ok || !chosen) return;
    if (over && !sure) { setAskOver(true); return; }
    setAskOver(false);
    setBusy(true);
    let r: ReceiveResult;
    try {
      r = await run((pin) => receiveCustomerPayment(customer, { amount_minor: amount, method_code: chosen.code, reference }, pin, paymentId.current, sameReference), `Receive ${formatMoney(amount, currency)} from ${customer.name}`);
    } catch (e) {
      const used = referenceUsed(e);
      if (used) setUsedReference(used);
      else if (!(e instanceof ApiError && e.code === "approval.cancelled")) toast.error("Could not receive the payment", errorMessage(e));
      setBusy(false);
      return;
    }
    const now = r.new_balance_minor === null ? "" : ` Balance now ${r.new_balance_minor < 0 ? `${formatMoney(-r.new_balance_minor, currency)} in credit` : formatMoney(r.new_balance_minor, currency)}.`;
    toast.success(`${formatMoney(amount, currency)} received from ${customer.name}`, `${r.offline ? "Kept on this till; it reaches the account when the till is back online." : "Recorded on the account."}${now}`);
    setBusy(false);
    onReceived?.(r.new_balance_minor);
    onClose();
    void printReceipt(r);
  };

  return (
    <Dialog open={open} onClose={onClose} title={`Receive payment · ${customer.name}`} description="Money paid against the account. A receipt prints; the balance updates at once." size="sm"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => void submit()} disabled={!ok} loading={busy}><Banknote className="h-4 w-4" /> Receive {formatMoney(amount, currency)}</Button></>}>
      <div className="space-y-3">
        {reading ? <p className="text-sm text-fg-secondary">Reading the balance…</p> : owes ? <p className="text-sm text-fg-secondary">{owes}{customer.khata_no ? ` Khata ${customer.khata_no}.` : ""}</p> : null}
        <Field label="Amount"><MoneyInput value={amount} onChange={setAmount} className="h-12 text-lg" autoFocus /></Field>
        {over ? <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm font-semibold text-danger-ink">{over.text}</p> : null}
        <Field label="Method">
          <Select value={method} onChange={(e) => setMethod(e.target.value)} className="h-12" aria-label="Method">{methods.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}</Select>
        </Field>
        {!methods.length ? <p className="text-sm text-danger">{offline ? "No payment method works offline. Mark cash as working offline in Settings, Payments." : "No cash, card, wallet or bank method is set up."}</p> : null}
        <Field label={`Reference${refRequired ? " (required)" : ""}`}><Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Transaction id / slip no." className="h-12 text-base" /></Field>
        {offline ? <p className="text-sm text-warning-ink">No internet: the payment is kept on this till and reaches the account when it is back online.</p> : null}
      </div>
      {dialog}
      <ConfirmDialog open={!!usedReference} onClose={() => setUsedReference(null)} onConfirm={() => { setUsedReference(null); void submit(true, true); }} destructive title="This reference is already used" description={usedReference ?? undefined} confirmLabel="It is other money, receive it" />
      <ConfirmDialog open={askOver} onClose={() => setAskOver(false)} onConfirm={() => void submit(true)} destructive title={over?.title ?? ""} description={over?.text} confirmLabel={`Receive ${formatMoney(amount, currency)} anyway`} />
    </Dialog>
  );
}
