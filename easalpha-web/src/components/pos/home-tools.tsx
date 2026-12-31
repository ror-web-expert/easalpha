"use client";
// The dashboard's calculator, and Daily sales for a cashier who may see only their own day (31 Dec 2026).
// Everyone with the reports permission gets the whole business: daily-sales.tsx.
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { dayLines, printJob, toastPrintFailed } from "@/lib/print";
import { CALC_START, calcPress, dayRows, dayText } from "@/lib/till-tools";
import { formatDate } from "@/lib/dates";
import type { MyTill } from "@/lib/types";
import { useCatalogStore } from "@/store/catalog";
import { useDeviceStore } from "@/store/device";
import { useSyncStore } from "@/store/sync";
import { Button, Dialog } from "@/components/ui";
import { cn } from "@/lib/utils";

/** A cashier without the reports permission: their own day only. */
export function MyDaySales({ open, onClose }: { open: boolean; onClose: () => void }) {
  const business = useCatalogStore((s) => s.catalog?.business);
  const cashier = useDeviceStore((s) => s.session?.user?.name);
  const offline = useSyncStore((s) => s.status === "offline");
  const q = useQuery({ queryKey: ["my_till", "daily-sales"], enabled: open && !offline, staleTime: 0, queryFn: () => api<MyTill>("/shifts/my_till", { auth: "pos" }) });
  const [busy, setBusy] = useState(false);
  const t = q.data;
  const print = async () => {
    if (!t) return;
    setBusy(true);
    try {
      const r = await printJob({ role: "report", lines: dayLines(t, { business: business?.name, cashier }, { currency: business?.currency, settings: business?.settings }) }, { settings: business?.settings });
      if (!r.ok) toastPrintFailed("Could not print the daily sales", r);
    } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} title="Daily sales" description={t ? `${cashier ?? "This cashier"} · ${formatDate(t.business_day)}` : undefined} size="sm"
      footer={<><Button variant="secondary" disabled={!t} onClick={() => t && window.open(`https://wa.me/?text=${encodeURIComponent(dayText(t, { business: business?.name, cashier }, business?.currency))}`, "_blank", "noopener")}>WhatsApp</Button><Button disabled={!t} loading={busy} onClick={() => void print()}>Print</Button></>}>
      {t ? (
        <dl className="divide-y divide-border text-sm">
          {dayRows(t, business?.currency).map((r) => <div key={r.label} className={cn("flex justify-between py-2", (r.label === "Collected" || r.label === "In my drawer") && "font-bold")}><dt>{r.label}</dt><dd className="tabular">{r.value}</dd></div>)}
        </dl>
      ) : <p className="py-6 text-center text-sm text-fg-secondary">{offline ? "The till is offline. Daily sales need the internet." : q.isError ? errorMessage(q.error) : "Loading…"}</p>}
    </Dialog>
  );
}

const KEYS = ["C", "⌫", "%", "÷", "7", "8", "9", "×", "4", "5", "6", "-", "1", "2", "3", "+", "0", ".", "="];
const TYPED: Record<string, string> = { Enter: "=", "/": "÷", "*": "×", Backspace: "⌫", Delete: "C" };
const KEY_NAMES: Record<string, string> = { C: "Clear", "⌫": "Delete the last digit", "%": "Percent" };
/** The calculator's display and keys: the Calculator window, and the Cash tab of Daily sales. Typing works while it shows. */
export function CalcPad({ active }: { active: boolean }) {
  const [c, setC] = useState(CALC_START);
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      const k = TYPED[e.key] ?? e.key;
      if (!KEYS.includes(k) || e.ctrlKey || e.metaKey || (e.target instanceof HTMLElement && e.target.matches("input, textarea, select"))) return;
      e.preventDefault();
      setC((v) => calcPress(v, k));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active]);
  return (
    <>
      <div aria-live="polite" data-testid="calc-shown" className="mb-3 truncate rounded-[10px] border border-border bg-page px-4 py-3 text-right text-3xl font-bold tabular">{c.shown}</div>
      <div className="grid grid-cols-4 gap-2 pb-4">
        {KEYS.map((k) => (
          <button key={k} type="button" onClick={() => setC((v) => calcPress(v, k))} aria-label={KEY_NAMES[k] ?? k}
            className={cn("h-12 rounded-[10px] text-lg font-semibold", k === "=" ? "bg-teal-700 text-white" : /[\d.]/.test(k) ? "border border-border bg-high hover:bg-muted" : k === "C" ? "bg-red-100 text-red-800" : "bg-fg/8 hover:bg-fg/15", k === "0" && "col-span-2")}>{k}</button>
        ))}
      </div>
    </>
  );
}
export function Calculator({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <Dialog open={open} onClose={onClose} title="Calculator" size="sm"><CalcPad active={open} /></Dialog>;
}
