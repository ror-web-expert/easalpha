"use client";
// Record khata payment, one form for the customer's page and Customer Payments (khata audit of 30 Dec 2026: the two
// copies had drifted, and Customer Payments kept the balance of when the customer was picked, so a second payment was
// checked against a debt already paid).
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { Customer, PaymentMethod } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { overpayWarning } from "@/lib/khata-overpay";
import { referenceNeeded, referenceUsed } from "@/lib/khata-reference";
import { uuid } from "@/lib/utils";
import { toast } from "@/store/toast";
import { useCan } from "@/store/auth";
import { useApproval } from "@/components/approval";
import { useBusinessToday } from "@/components/admin/page";
import { CustomerPicker } from "@/components/admin/customers-picker";
import { collectionMethods, defaultCollectionMethod, isFutureDay, recordPaymentBody } from "@/components/admin/customer-accounts-helpers";
import { Button, ConfirmDialog, Dialog, Field, Input, MoneyInput, Select } from "@/components/ui";

export type PayDirection = "received" | "paid";
const REFRESH = ["customer_payments", "customers", "customer", "ledger", "ledger_summary", "customer_bills", "customer_bill", "customer_search", "aging", "record_payment_customer"];

/** pick: the form chooses the customer itself (Customer Payments); without it the customer is fixed (their own page). */
export function RecordPaymentDialog({ open, onClose, customer, pick = false, direction: startDirection = "received", methods, onRecorded }: {
  open: boolean; onClose: () => void; customer: Customer | null; pick?: boolean; direction?: PayDirection; methods: PaymentMethod[] | undefined; onRecorded?: () => void;
}) {
  const qc = useQueryClient();
  const { run, dialog } = useApproval();
  const canDate = useCan()("khata.adjust"); // money of an earlier day needs khata.adjust; the API checks it too
  const today = useBusinessToday();
  const [chosen, setChosen] = useState<Customer | null>(null);
  const [amount, setAmount] = useState<number | null>(null); // null: nothing typed yet, so the debt is offered
  const [method, setMethod] = useState("");
  const [reference, setReference] = useState("");
  const [direction, setDirection] = useState<PayDirection>("received");
  const [receivedOn, setReceivedOn] = useState("");
  const [busy, setBusy] = useState(false);
  const [askOver, setAskOver] = useState(false);
  const [usedReference, setUsedReference] = useState<string | null>(null);
  const paymentId = useRef(uuid()); // the same press again is the same payment
  const given = useRef(customer);
  given.current = customer;
  useEffect(() => {
    if (!open) return;
    paymentId.current = uuid();
    setChosen(given.current); setAmount(null); setMethod(""); setReference(""); setDirection(startDirection); setReceivedOn(""); setAskOver(false); setUsedReference(null);
  }, [open, startDirection]);
  // The balance as it is now, read each time the form opens or the customer changes, never one kept from before.
  const live = useQuery({ queryKey: ["record_payment_customer", chosen?.id], queryFn: () => api<Customer>(`/customers/${chosen!.id}`), enabled: open && !!chosen, staleTime: 0, gcTime: 0 });
  const balance = live.data && !live.isFetching ? live.data.balance_minor : null;
  const amountNow = amount ?? (direction === "received" ? Math.max(0, balance ?? 0) : 0);
  const code = method || defaultCollectionMethod(methods);
  const methodRow = methods?.find((m) => m.code === code);
  const received = direction === "received";
  const needsRef = received && referenceNeeded(methodRow);
  const over = received ? overpayWarning(amountNow, balance) : null;
  const futureDay = canDate && isFutureDay(receivedOn, today);
  const ready = !!chosen && balance !== null && amountNow > 0 && !!code && !futureDay && !(needsRef && !reference.trim());

  const save = async (sameReference = false) => {
    if (!chosen || busy) return;
    setBusy(true);
    try {
      const body = { ...recordPaymentBody({ amount_minor: amountNow, method_code: code, reference: reference.trim(), direction, received_on: receivedOn }, { canDate, today }), payment_id: paymentId.current };
      await run((pin) => api(`/customers/${chosen.id}/payments`, { method: "POST", body: { ...body, ...(sameReference ? { same_reference: true } : {}), approver_pin: pin } }), `${received ? "Receive" : "Pay"} ${formatMoney(amountNow)}`);
      REFRESH.forEach((k) => void qc.invalidateQueries({ queryKey: [k] }));
      toast.success("Payment recorded");
      onRecorded?.();
      onClose();
    } catch (e) {
      const used = referenceUsed(e);
      if (used) setUsedReference(used);
      else if (!(e instanceof ApiError && e.code === "approval.cancelled")) toast.error("Could not save the payment", errorMessage(e));
    } finally { setBusy(false); }
  };

  const balanceText = !chosen ? "Pick the customer first" : live.isError ? `${chosen.name}: the balance could not be read. Close this and try again.` : balance === null ? `${chosen.name}: reading the balance…` : `${chosen.name}: balance ${formatMoney(balance)}`;
  return (
    <>
      <Dialog open={open} onClose={onClose} title={pick ? "Record payment" : "Khata payment"} description={balanceText} size="sm"
        footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!ready} onClick={() => { if (over) setAskOver(true); else void save(); }}>Record {received ? "payment" : "payout"}</Button></>}>
        <div className="space-y-3">
          {pick ? <Field label="Customer"><CustomerPicker value={chosen} onChange={(c) => { setChosen(c); setAmount(null); }} autoFocus={!chosen} /></Field> : null}
          <Field label="Direction"><Select value={direction} onChange={(e) => setDirection(e.target.value as PayDirection)}><option value="received">Received from customer</option><option value="paid">Paid out to customer</option></Select></Field>
          <Field label="Amount"><MoneyInput value={amountNow} onChange={setAmount} autoFocus={!pick} /></Field>
          {over ? <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm font-semibold text-danger-ink">{over.text}</p> : null}
          <Field label="Method"><Select value={code} onChange={(e) => setMethod(e.target.value)}>{collectionMethods(methods).map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}</Select></Field>
          <Field label={needsRef ? "Reference (required)" : "Reference"}><Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Transaction id, cheque no" /></Field>
          {canDate ? (
            <Field label="Received on" hint="The day the money came, when it is not today: a bank transfer seen later." error={futureDay ? "The date cannot be in the future" : undefined}>
              <Input type="date" value={receivedOn || today} max={today} onChange={(e) => setReceivedOn(e.target.value)} />
            </Field>
          ) : null}
        </div>
      </Dialog>
      <ConfirmDialog open={askOver && !!over} onClose={() => setAskOver(false)} onConfirm={() => { setAskOver(false); void save(); }} destructive title={over?.title ?? ""} description={over?.text} confirmLabel="Record it anyway" />
      <ConfirmDialog open={!!usedReference} onClose={() => setUsedReference(null)} onConfirm={() => { setUsedReference(null); void save(true); }} destructive title="This reference is already used" description={usedReference ?? undefined} confirmLabel="It is other money, record it" />
      {dialog}
    </>
  );
}
