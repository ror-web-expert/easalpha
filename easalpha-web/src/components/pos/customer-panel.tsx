"use client";
// One customer on the till (EASALPHA_POS_SPEC 1.11): what they ordered and owe, their balance on WhatsApp and their
// ledger on the receipt printer.
import { useEffect, useState } from "react";
import { Banknote, MessageCircle, Printer } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { businessDayFor } from "@/lib/business-day";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { ledgerSlipLines, printJob, toastPrintFailed } from "@/lib/print";
import type { Customer, Ledger } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useCatalogStore } from "@/store/catalog";
import { useDeviceStore, usePosCan } from "@/store/device";
import { toast } from "@/store/toast";
import { Sheet } from "@/components/ui";
import { ActionButton } from "./action-button";
import { avatarTint, initials } from "./simple-chrome";

type C = Customer & { address?: string | null };

export function CustomerPanel({ customer, group, khata, onClose, onReceive }: { customer: C | null; group?: string; khata: boolean; onClose: () => void; onReceive: (c: C) => void }) {
  const can = usePosCan();
  const branch = useDeviceStore((s) => s.branch);
  const settings = useCatalogStore((s) => s.catalog?.business.settings);
  const business = useCatalogStore((s) => s.catalog?.business.name);
  const currency = useCatalogStore((s) => s.catalog?.business.currency);
  // The server's copy, read as the panel opens: the row it came from may be older than the last sale.
  const [fresh, setFresh] = useState<C | null>(null);
  const id = customer?.id;
  useEffect(() => {
    setFresh(null);
    if (!id) return;
    let gone = false;
    api<C>(`/customers/${id}`, { auth: "pos" }).then((c) => { if (!gone) setFresh(c); }).catch(() => {});
    return () => { gone = true; };
  }, [id]);
  const c = customer ? { ...customer, ...(fresh ?? {}), address: customer.address ?? fresh?.address ?? null } : null;
  if (!c) return null;
  const m = (v: number) => formatMoney(v, currency);
  const send = async () => {
    try {
      const r = await api<{ status: string | null; to: string | null }>(`/customers/${c.id}/send_statement`, { method: "POST", auth: "pos" });
      if (r.status && r.status !== "failed" && r.status !== "logged") toast.success("Balance sent on WhatsApp", r.to ?? undefined);
      else toast.error("The balance was not sent", "WhatsApp is not connected. Connect it in the admin panel, Settings, WhatsApp.");
    } catch (e) { toast.error("Could not send the balance", errorMessage(e)); }
  };
  const print = async () => {
    try {
      const to = businessDayFor(branch?.day_end_time);
      const ledger = await api<Ledger>(`/customers/${c.id}/ledger`, { auth: "pos", query: { from: `${to.slice(0, 8)}01`, to } });
      const r = await printJob({ role: "receipt", lines: ledgerSlipLines(ledger, { settings, business, currency }) }, { settings });
      if (r.ok) toast.success("Ledger printed", c.name); else toastPrintFailed("Could not print the ledger", r);
    } catch (e) { toast.error("Could not print the ledger", errorMessage(e)); }
  };
  const stats: [string, string, string?][] = [
    ["Orders", String(c.orders_count)], ["Net spent", m(c.net_spent_minor), "text-green-800 dark:text-green-300"], ["Avg order", m(c.orders_count ? Math.round(c.net_spent_minor / c.orders_count) : 0)],
    ...(khata ? [[c.balance_minor < 0 ? "In advance" : "Balance due", m(Math.abs(c.balance_minor)), c.balance_minor > 0 ? "text-red-700 dark:text-red-300" : ""] as [string, string, string]] : []),
  ];
  const btn = "min-h-11 flex-[1_1_150px] rounded-[10px] px-3 text-sm font-bold";
  return (
    <Sheet open onClose={onClose} title={c.name}>
      <div className="flex flex-col gap-3 p-5">
        <div className="flex items-center gap-2.5">
          <span className={cn("grid h-12 w-12 shrink-0 place-items-center rounded-full text-lg font-extrabold", avatarTint(c.id))}>{initials(c.name)}</span>
          <p className="min-w-0 flex-1 text-sm font-semibold text-fg-secondary">{[c.khata_no ? `Khata #${c.khata_no}` : null, c.phone].filter(Boolean).join(" · ")}</p>
        </div>
        <dl className="grid grid-cols-2 gap-2.5">
          {stats.map(([label, value, tone]) => <div key={label} className="rounded-[10px] border border-border p-2.5"><dt className="text-[11px] font-bold uppercase text-fg-secondary">{label}</dt><dd className={cn("text-lg font-extrabold tabular", tone)}>{value}</dd></div>)}
        </dl>
        <p className="text-[13px] text-fg-secondary">Group: {group ?? "None"} · Address: {c.address ?? "Not set"} · Last order: {c.last_order_at ? formatDate(c.last_order_at) : "None"}</p>
        <div className="flex flex-wrap gap-2">
          {khata && c.balance_minor > 0 ? <ActionButton onClick={() => onReceive(c)} className={cn(btn, "bg-teal-100 text-teal-900")}><Banknote className="h-4 w-4" />Receive payment</ActionButton> : null}
          {khata && can("SEND_ACCOUNT_BILL", "CUSTOMER_ACCOUNT", "customers.manage") ? <ActionButton onClick={send} disabled={!c.phone} hint="This customer has no phone number" className={cn(btn, "bg-teal-700 text-white")}><MessageCircle className="h-4 w-4" />Send balance on WhatsApp</ActionButton> : null}
          {khata ? <ActionButton onClick={print} title="This month's entries, on the receipt printer" className={cn(btn, "bg-[#0b1f3a] text-white dark:ring-1 dark:ring-slate-500")}><Printer className="h-4 w-4" />Print ledger</ActionButton> : null}
        </div>
      </div>
    </Sheet>
  );
}
