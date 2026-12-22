"use client";
import { useEffect, useMemo, useState } from "react";
import { Loader2, Trash2, UserPlus } from "lucide-react";
import type { Customer, PaymentMethod } from "@/lib/types";
import { api, errorMessage } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { applyEqualSplit, checkSplit, type SplitPerson, type SplitRow } from "@/lib/pos-split";
import { accountSummary, newCustomerPrefill, toCartCustomer } from "@/lib/pos-customers";
import { CustomerSearch } from "./customer-search";
import { Button, Input, MoneyInput, Tabs } from "@/components/ui";
import { cn } from "@/lib/utils";

interface Props {
  /** What is left to pay: the parts must add up to it. */
  remainingMinor: number;
  methods: PaymentMethod[];
  currency?: string;
  offline: boolean;
  /** The order's customer, offered as the first person (the host). */
  host: SplitPerson | null;
  onApply: (rows: SplitRow[]) => void;
  /** The simple till's payment page: rounder cards, navy picked chips, taller money fields. */
  simple?: boolean;
}

let keyNo = 0;
const newRow = (person: SplitPerson | null, method_code: string): SplitRow => ({ key: `s${++keyNo}`, person, amount_minor: 0, method_code, reference: "" });

/**
 * One bill, several people (a table of students, colleagues): the cashier lists who is paying, picks Equal shares or
 * types each part, and gives each person their own method. A khata part goes on that person's own account, with that
 * person's limit; cash parts just say who paid. Taking the parts puts them on the payment screen as splits, one per
 * person, so the receipt prints each name.
 */
export function SplitBillPanel({ remainingMinor, methods, currency, offline, host, onApply, simple }: Props) {
  const money = (minor: number) => formatMoney(minor, currency);
  const usable = useMemo(() => methods.filter((m) => !offline || m.works_offline), [methods, offline]);
  const defaultCode = usable.find((m) => m.kind === "cash")?.code ?? usable[0]?.code ?? "cash";
  const khataCode = usable.find((m) => m.kind === "khata")?.code;
  const [mode, setMode] = useState<"equal" | "custom">("equal");
  const [rows, setRows] = useState<SplitRow[]>(() => [newRow(host, defaultCode), newRow(null, khataCode ?? defaultCode)]);
  const [adding, setAdding] = useState<{ name: string; phone: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Equal shares follow the people and the amount due; a typed split is left alone.
  useEffect(() => { if (mode === "equal") setRows((rs) => applyEqualSplit(rs, remainingMinor)); }, [mode, remainingMinor, rows.length]);
  const check = checkSplit(rows, remainingMinor, usable, { offline, money });
  const update = (key: string, patch: Partial<SplitRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const remove = (key: string) => setRows((rs) => rs.filter((r) => r.key !== key));
  const addPerson = (c: Customer | SplitPerson) => {
    const person: SplitPerson = "khata_no" in c ? { ...toCartCustomer(c as Customer), is_walk_in: (c as Customer).is_walk_in } : c;
    setRows((rs) => {
      const empty = rs.find((r) => !r.person);
      return empty ? rs.map((r) => (r.key === empty.key ? { ...r, person } : r)) : [...rs, newRow(person, khataCode ?? defaultCode)];
    });
    setAdding(null);
  };
  const create = async () => {
    if (!adding?.name.trim()) return;
    setBusy(true); setError(null);
    try {
      const phone = adding.phone.replace(/\s/g, "");
      const c = await api<Customer>("/customers", { method: "POST", auth: "pos", body: { name: adding.name.trim(), phone: phone && phone !== "+92" ? phone : null, source: "in_store" } });
      addPerson(c);
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  };
  const picking = rows.some((r) => !r.person);
  return (
    <div className="space-y-3" data-testid="split-bill">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-fg-secondary">{money(remainingMinor)} between {rows.length} people.</p>
        <Tabs value={mode} onChange={(v) => setMode(v as "equal" | "custom")} items={[{ value: "equal", label: "Equal shares" }, { value: "custom", label: "Type each part" }]} />
      </div>
      <ul className="space-y-2">
        {rows.map((r, i) => {
          const method = usable.find((m) => m.code === r.method_code);
          const acct = method?.kind === "khata" && r.person ? accountSummary(r.person, r.amount_minor, currency) : null;
          return (
            <li key={r.key} className={simple ? "space-y-2.5 rounded-2xl border border-border bg-high p-3" : "space-y-2 rounded-lg border p-2.5"}>
              <div className="flex items-center gap-2">
                <span className={cn("grid shrink-0 place-items-center rounded-full text-sm font-bold uppercase", simple ? "h-9 w-9 bg-pos-bar text-white" : "h-8 w-8 bg-primary-soft text-primary-ink")}>{r.person?.name.trim().charAt(0) || i + 1}</span>
                <span className={cn("min-w-0 flex-1 truncate font-medium", simple && "text-base font-semibold")}>{r.person ? r.person.name : <span className="text-fg-muted">Person {i + 1}: pick below</span>}{r.person && host && r.person.id === host.id ? <span className="text-xs font-normal text-fg-secondary"> · order&apos;s customer</span> : null}</span>
                <MoneyInput large={simple} value={r.amount_minor} onChange={(v) => { setMode("custom"); update(r.key, { amount_minor: v }); }} className={simple ? "h-12 w-36 rounded-2xl border-2 border-pos-bar/40 bg-high text-right text-lg font-bold shadow-sm hover:border-pos-bar/70 focus-visible:border-cta focus-visible:shadow-[0_0_0_3px_var(--cta-soft)]" : "h-10 w-32 text-right"} aria-label={`Part for ${r.person?.name ?? `person ${i + 1}`}`} />
                {rows.length > 2 ? <button type="button" onClick={() => remove(r.key)} aria-label={`Remove ${r.person?.name ?? `person ${i + 1}`}`}><Trash2 className="h-4 w-4 text-danger" /></button> : null}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {usable.map((m) => (
                  <button key={m.code} type="button" onClick={() => update(r.key, { method_code: m.code })} aria-pressed={r.method_code === m.code}
                    className={simple ? cn("min-h-10 rounded-full border-2 px-3.5 text-sm font-semibold transition", r.method_code === m.code ? "border-pos-bar bg-pos-bar text-white" : "border-pos-bar/30 bg-high hover:border-pos-bar/60 hover:bg-primary-soft/40") : cn("min-h-9 rounded-full border px-3 text-sm font-medium", r.method_code === m.code ? "border-primary bg-primary-soft" : "bg-card hover:bg-muted")}>{m.name}</button>
                ))}
                {method?.needs_reference ? <Input value={r.reference} onChange={(e) => update(r.key, { reference: e.target.value })} placeholder="Reference" aria-label={`Reference for ${r.person?.name ?? `person ${i + 1}`}`} className="h-9 w-36 text-sm" /> : null}
              </div>
              {acct ? <p className={cn("text-xs", acct.over ? "text-danger" : "text-fg-secondary")}>{[acct.owes, acct.limitText, acct.afterText].filter(Boolean).join(" · ")}{acct.over && !offline ? " · the server checks the limit" : ""}</p> : null}
            </li>
          );
        })}
      </ul>
      {adding ? (
        <form onSubmit={(e) => { e.preventDefault(); void create(); }} className="space-y-2 rounded-lg border p-3">
          <div className="text-sm font-semibold">New customer</div>
          <div className="grid grid-cols-2 gap-2">
            <Input placeholder="Name" value={adding.name} onChange={(e) => setAdding({ ...adding, name: e.target.value })} className="h-11" autoFocus={!adding.name} aria-label="New customer name" />
            <Input type="tel" placeholder="Phone" value={adding.phone} onChange={(e) => setAdding({ ...adding, phone: e.target.value })} className="h-11" aria-label="New customer phone" />
          </div>
          {offline ? <p className="text-xs text-danger">Adding a customer needs the internet. Pick someone the till already knows, or take their part in cash.</p> : null}
          {error ? <p className="text-xs text-danger">{error}</p> : null}
          <div className="flex gap-2"><Button type="submit" size="sm" loading={busy} disabled={offline || !adding.name.trim()}><UserPlus className="h-4 w-4" /> Add</Button><Button type="button" size="sm" variant="ghost" onClick={() => setAdding(null)}>Cancel</Button></div>
        </form>
      ) : picking ? (
        <div className={simple ? "rounded-2xl border border-primary-soft bg-primary-soft/40 p-3" : "rounded-lg bg-muted/60 p-2"}>
          <p className={cn("mb-2 font-semibold", simple ? "text-base" : "text-sm")}>Who is person {rows.findIndex((r) => !r.person) + 1}?</p>
          <CustomerSearch onPick={addPerson} onAddNew={(q) => setAdding(newCustomerPrefill(q))} />
        </div>
      ) : (
        <Button type="button" variant="secondary" size="sm" onClick={() => setRows((rs) => [...rs, newRow(null, khataCode ?? defaultCode)])}><UserPlus className="h-4 w-4" /> Add a person</Button>
      )}
      {check.problems.length ? <ul className={cn("space-y-0.5 text-sm text-danger", simple && "rounded-xl bg-danger-soft/60 px-3 py-2 text-danger-ink")}>{check.problems.slice(0, 3).map((p) => <li key={p}>{p}</li>)}</ul> : null}
      <Button type="button" className={cn("w-full", simple && "min-h-14 rounded-2xl text-base")} size="lg" disabled={check.problems.length > 0 || busy} onClick={() => onApply(rows)}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Take {rows.length} parts · {money(check.assigned_minor)}
      </Button>
    </div>
  );
}
