"use client";
// Daily sales from the dashboard (EASALPHA_POS_SPEC 1.7): one business day of this branch in six tabs, live or for an
// earlier day. Cash and Day book need finance or the full reports permission; the server leaves them out otherwise.
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChartNoAxesColumn, ChevronLeft, ChevronRight, CircleCheck, Copy, FileDown, MessageCircle, Printer, RefreshCw } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { businessDayFor } from "@/lib/business-day";
import { formatDate } from "@/lib/dates";
import { exportTablePdf, type PdfColumn } from "@/lib/pdf";
import { paperWidth, printJob, receiptSettings, row, textRows, toastPrintFailed } from "@/lib/print";
import { DAY_TAB_LABELS, dayCards, dayMessage, dayPrintLines, daySections, dayWindow, shiftDay, type DaySection, type DayTab, type TillDay } from "@/lib/till-day";
import { useCatalogStore } from "@/store/catalog";
import { useDeviceStore, usePosCan } from "@/store/device";
import { useSyncStore } from "@/store/sync";
import { toast } from "@/store/toast";
import { Button, Dialog } from "@/components/ui";
import { cn } from "@/lib/utils";
import { CalcPad, MyDaySales } from "./home-tools";

export const DAY_REPORT_PERMS = ["reports.view_all", "reports.view_branch"];
const SEG = "h-10 whitespace-nowrap rounded-[10px] px-3 text-sm font-semibold";
const seg = (on: boolean) => cn(SEG, on ? "bg-teal-700 text-white" : "border border-border bg-high text-fg hover:bg-muted");

export function DailySales({ open, onClose, tab }: { open: boolean; onClose: () => void; tab?: DayTab }) {
  const can = usePosCan();
  return can(...DAY_REPORT_PERMS) ? <WholeDay open={open} onClose={onClose} startTab={tab ?? "summary"} /> : <MyDaySales open={open} onClose={onClose} />;
}

function Section({ s }: { s: DaySection }) {
  return (
    <section className="rounded-xl border border-border bg-high p-3">
      <h3 className="pb-1 text-sm font-bold">{s.title}</h3>
      {s.rows.length ? (
        <dl className="divide-y divide-border/60 text-sm">
          {s.rows.map((r, i) => (
            <div key={i} className={cn("flex items-baseline justify-between gap-3 py-1.5", r.bold && "font-bold")}>
              <dt className="min-w-0">{r.label}{r.sub ? <span className="ml-2 text-xs font-normal text-fg-secondary">{r.sub}</span> : null}</dt>
              <dd className={cn("shrink-0 tabular", r.tone === "minus" && "text-red-700 dark:text-red-300", r.tone === "plus" && "text-green-800 dark:text-green-300")}>{r.value}</dd>
            </div>
          ))}
        </dl>
      ) : <p className="py-2 text-sm text-fg-secondary">Nothing yet.</p>}
      {s.note ? <p className="pt-1.5 text-xs text-fg-secondary">{s.note}</p> : null}
    </section>
  );
}

function WholeDay({ open, onClose, startTab }: { open: boolean; onClose: () => void; startTab: DayTab }) {
  const business = useCatalogStore((s) => s.catalog?.business);
  const branch = useDeviceStore((s) => s.branch);
  const user = useDeviceStore((s) => s.session?.user?.name);
  const offline = useSyncStore((s) => s.status === "offline");
  const today = businessDayFor(branch?.day_end_time);
  const [day, setDay] = useState(today);
  const [tab, setTab] = useState<DayTab>(startTab);
  const [look, setLook] = useState<"whatsapp" | "print" | "pdf">("whatsapp");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setDay(today); setTab(startTab); } }, [open, today, startTab]);

  const q = useQuery({ queryKey: ["till_day", branch?.id, day], enabled: open && !offline, staleTime: 0, refetchInterval: day === today ? 60_000 : false,
    queryFn: () => api<TillDay>("/reports/till_day", { auth: "pos", query: { from: day } }) });
  const d = offline ? undefined : q.data;
  const tabs = (Object.keys(DAY_TAB_LABELS) as DayTab[]).filter((t) => !d || (t !== "cash" && t !== "book") || d.cash);
  const shown = tabs.includes(tab) ? tab : "summary";
  const who = { business: business?.name, branch: branch?.name, user };
  const currency = business?.currency;
  const width = paperWidth(receiptSettings(business?.settings).paper);

  const print = async () => {
    if (!d) return;
    setBusy(true);
    try {
      const r = await printJob({ role: "report", lines: dayPrintLines(d, shown, who, width, row, currency) }, { settings: business?.settings });
      if (!r.ok) toastPrintFailed("Could not print the daily sales", r);
    } finally { setBusy(false); }
  };
  const pdf = async () => {
    if (!d) return;
    setBusy(true);
    try {
      const columns: PdfColumn[] = [{ key: "label", header: "Item" }, { key: "value", header: "Amount", align: "right" }];
      const [first, ...rest] = daySections(d, "report", currency);
      await exportTablePdf({ title: "Daily report", subtitle: `${formatDate(d.day)} · ${first.title}`, columns, rows: first.rows as never, sections: rest.map((s) => ({ title: s.title, columns, rows: s.rows as never })),
        filename: `daily-report-${d.day}`, from: { name: business?.name ?? "EasAlpha", lines: [branch?.name, branch?.address, branch?.phone].filter((x): x is string => !!x) } });
    } catch (e) { toast.error("Could not make the PDF", errorMessage(e)); }
    finally { setBusy(false); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(dayMessage(d!, "report", who, currency)); toast.success("Report copied"); }
    catch { toast.error("Could not copy", "Select the text and copy it by hand."); }
  };

  return (
    <Dialog open={open} onClose={onClose} size="xl" icon={<ChartNoAxesColumn className="h-6 w-6" />} className="sm:h-[92vh]"
      title={<span className="flex items-center gap-2">Daily sales · Whole business<span className={cn("rounded-full px-2 py-0.5 text-[11px] font-bold", day === today ? "bg-green-100 text-green-900" : "bg-slate-200 text-slate-800")}>{day === today ? "LIVE" : "HISTORICAL"}</span></span>}
      description={d ? dayWindow(d) : formatDate(day)}
      footer={<>
        <Button variant="secondary" onClick={() => void q.refetch()} loading={q.isFetching} disabled={offline}><RefreshCw className="h-4 w-4" />Refresh</Button>
        <Button disabled={!d} className="bg-green-700 text-white hover:bg-green-800" onClick={() => d && window.open(`https://wa.me/?text=${encodeURIComponent(dayMessage(d, "report", who, currency))}`, "_blank", "noopener")}><MessageCircle className="h-4 w-4" />WhatsApp</Button>
        <Button disabled={!d} loading={busy} className="bg-teal-700 text-white hover:bg-teal-800" onClick={() => void print()}><Printer className="h-4 w-4" />Print</Button>
      </>}>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-label="Previous day" title="Previous day" onClick={() => setDay(shiftDay(day, -1))} className={cn(seg(false), "px-2.5")}><ChevronLeft className="h-4 w-4" /></button>
        <button type="button" aria-label="Next day" title="Next day" disabled={day >= today} onClick={() => setDay(shiftDay(day, 1))} className={cn(seg(false), "px-2.5 disabled:opacity-40")}><ChevronRight className="h-4 w-4" /></button>
        <button type="button" aria-pressed={day === today} onClick={() => setDay(today)} className={seg(day === today)}>Today</button>
        <button type="button" aria-pressed={day === shiftDay(today, -1)} onClick={() => setDay(shiftDay(today, -1))} className={seg(day === shiftDay(today, -1))}>Yesterday</button>
        <input type="date" aria-label="Choose a day" value={day} max={today} onChange={(e) => e.target.value && e.target.value <= today && setDay(e.target.value)} className="ml-auto h-10 rounded-[10px] border border-border bg-high px-3 text-sm" />
      </div>
      <div role="tablist" aria-label="Daily sales" className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
        {tabs.map((t) => <button key={t} role="tab" type="button" aria-selected={shown === t} onClick={() => setTab(t)} className={seg(shown === t)}>{DAY_TAB_LABELS[t]}</button>)}
      </div>
      <div role="tabpanel" className="space-y-3 pb-4 pt-3">
        {!d ? <p className="py-16 text-center text-sm text-fg-secondary">{offline ? "The till is offline. Daily sales need the internet." : q.isError ? errorMessage(q.error) : "Loading…"}</p> : shown === "report" ? (
          <>
            <div className="flex flex-wrap items-center gap-1.5">
              {(["whatsapp", "print", "pdf"] as const).map((x) => <button key={x} type="button" aria-pressed={look === x} onClick={() => setLook(x)} className={seg(look === x)}>{x === "whatsapp" ? "WhatsApp" : x === "print" ? "Print" : "PDF"}</button>)}
              <span className="text-xs text-fg-secondary">The WhatsApp button sends this report.</span>
              <button type="button" onClick={() => void copy()} className={cn(seg(false), "ml-auto flex items-center gap-1.5")}><Copy className="h-4 w-4" />Copy text</button>
            </div>
            {look === "whatsapp" ? <pre data-testid="day-message" className="max-w-xl whitespace-pre-wrap rounded-xl bg-green-100 p-4 font-sans text-sm text-green-950">{dayMessage(d, "report", who, currency)}</pre>
              : look === "print" ? <pre className="w-fit max-w-full overflow-x-auto rounded-xl border border-border bg-white p-4 text-xs leading-5 text-slate-900">{textRows(dayPrintLines(d, "report", who, width, row, currency).map((l) => ("text" in l ? { ...l, size: 1 as const } : l)), width).map((r) => ("text" in r ? r.text : "")).join("\n")}</pre>
                : <div className="rounded-xl border border-border bg-high p-6 text-center"><p className="pb-3 text-sm text-fg-secondary">The full report on A4, with your store name at the top.</p><Button loading={busy} onClick={() => void pdf()} className="bg-teal-700 text-white hover:bg-teal-800"><FileDown className="h-4 w-4" />Download PDF</Button></div>}
          </>
        ) : (
          <>
            {shown === "summary" || shown === "cash" ? (
              <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                {dayCards(d, currency).map((c) => <div key={c.label} className="rounded-xl border border-border bg-high p-3"><div className="text-xs font-semibold text-fg-secondary">{c.label}</div><div className="text-xl font-bold tabular">{c.value}</div><div className="text-xs text-fg-secondary">{c.sub}</div></div>)}
              </div>
            ) : null}
            {shown === "orders" ? <p className="flex items-center gap-2 rounded-xl bg-teal-100 px-3 py-2 text-sm text-teal-900"><CircleCheck className="h-4 w-4 shrink-0" />Read from the day&apos;s completed orders: the parts below add up to their bills.</p> : null}
            {shown === "items" && !d.items.length ? <p className="py-12 text-center text-sm text-fg-secondary">Nothing sold yet.</p> : null}
            <div className={cn("grid items-start gap-3", shown === "cash" && "lg:grid-cols-[1fr_280px]", shown === "items" && "md:grid-cols-2")}>
              {shown === "cash" ? <div className="space-y-3">{daySections(d, shown, currency).map((s) => <Section key={s.title} s={s} />)}</div> : daySections(d, shown, currency).map((s) => <Section key={s.title} s={s} />)}
              {shown === "cash" ? <aside aria-label="Calculator" className="rounded-xl border border-border bg-high p-3 pb-0"><CalcPad active={open} /></aside> : null}
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
