"use client";
import { Children } from "react";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";
import { Search } from "lucide-react";
import { Input, Select } from "@/components/ui";
import { businessDayFor } from "@/lib/business-day";
import type { DashboardPeriod } from "@/lib/types";
import { useAuthStore } from "@/store/auth";
import { periodRange } from "@/components/admin/order-helpers";

/** Page title band: a white card with an orange icon tile, a bold navy title, optional meta pills beside it,
 *  a muted one-line description and the page actions on the right. Same props as before; `meta` is new and optional. */
export function PageHeader({ icon: Icon, title, description, actions, meta, className }: { icon?: LucideIcon; title: string; description?: string; actions?: React.ReactNode; meta?: React.ReactNode; className?: string }) {
  return (
    // Review 30 Oct 2026: the text block grows and wraps (flex-1 with a 28rem basis) so the actions keep the right-hand
    // slot on every page; they drop below only when the card is narrower than text plus buttons.
    // 24 Dec 2026, the owner's pick ("row 5 with gradient"): the header is a navy-to-teal band (--band in globals.css)
    // with white text; filled buttons keep their own colours, text-only ones turn white (.page-band rules).
    <div className={cn("page-band mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[image:var(--band)] px-6 py-5 text-white shadow-[0_8px_24px_rgba(11,31,58,0.18)]", className)}>
      <div className="flex min-w-0 flex-1 basis-[28rem] items-center gap-4">
        {Icon ? (
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/15 text-white" aria-hidden="true">
            <Icon className="h-[22px] w-[22px]" />
          </span>
        ) : null}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="truncate text-2xl font-bold leading-8 tracking-[-0.01em] text-white">{title}</h1>
            {meta ? <div className="flex flex-wrap items-center gap-1.5">{meta}</div> : null}
          </div>
          {description ? <p className="mt-1 text-sm leading-5 text-white/80">{description}</p> : null}
        </div>
      </div>
      {actions ? <div className="band-actions flex max-w-full shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function FilterBar({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("mb-4 flex flex-wrap items-center gap-2.5 rounded-2xl border bg-card px-3 py-2.5", className)}>{children}</div>;
}

export function SearchInput({ value, onChange, placeholder, className }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <div className={cn("relative w-full sm:w-72", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-fg-secondary" />
      <Input className="pl-10" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder ?? "Search"} />
    </div>
  );
}

/** Columns for a row of n stat cards, chosen so no card is ever alone on a row at any width (review 1.1: the old
 *  2 / 3 / 4 steps left four cards as 3 + 1 on every laptop between 1024 and 1279 px). An odd count on a two-column
 *  phone row lets the first card span both columns. */
export function statGridClasses(n: number): string {
  const firstWide = "[&>*:first-child]:col-span-2 sm:[&>*:first-child]:col-span-1";
  switch (true) {
    case n <= 1: return "grid-cols-1";
    case n === 2: return "grid-cols-1 sm:grid-cols-2";
    case n === 3: return "grid-cols-1 sm:grid-cols-3";
    case n === 4: return "grid-cols-2 lg:grid-cols-4";
    case n === 5: return `grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 ${firstWide}`;
    case n === 6: return "grid-cols-2 sm:grid-cols-3 2xl:grid-cols-6";
    case n === 7: return `grid-cols-2 sm:grid-cols-4 ${firstWide} sm:[&>*:last-child]:col-span-2`; // 4 + 3 with the last card wide: no hole at the end of the row
    case n === 8: return "grid-cols-2 sm:grid-cols-4";
    case n === 9: return `grid-cols-2 sm:grid-cols-3 ${firstWide}`;
    case n === 10: return "grid-cols-2 lg:grid-cols-5";
    default: return n % 2 ? "grid-cols-2 lg:grid-cols-4 [&>*:first-child]:col-span-2 lg:[&>*:first-child]:col-span-1" : "grid-cols-2 lg:grid-cols-4";
  }
}

/** Stat card grid (the review's StatGrid): 16px gaps and a column count from the number of cards, so a row never
 *  ends with one card on its own. Every KPI row in the admin uses this one component. */
export function Cards({ children, className }: { children: React.ReactNode; className?: string }) {
  const n = Children.toArray(children).length;
  return <div className={cn("mb-6 grid gap-4", statGridClasses(n), className)}>{children}</div>;
}

export const StatGrid = Cards;

export interface DateRange { from: string; to: string }

/** The signed-in branch's business day: before its day end time (02:01 by default) it is still the previous date,
 *  which is the date the API files orders and reports under. */
export function useBusinessToday(): string {
  return businessDayFor(useAuthStore((s) => s.session?.branch?.day_end_time ?? null));
}

const PRESETS: { label: string; period: DashboardPeriod }[] = [
  { label: "Today", period: "today" }, { label: "Yesterday", period: "yesterday" }, { label: "Last 7 days", period: "7d" },
  { label: "Last 30 days", period: "30d" }, { label: "This month", period: "month" },
];

export function DateRangePicker({ value, onChange }: { value: DateRange; onChange: (r: DateRange) => void }) {
  const today = useBusinessToday();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select className="w-auto" value="" onChange={(e) => { const p = PRESETS.find((x) => x.label === e.target.value); if (p) onChange(periodRange(p.period, today)); }} aria-label="Date preset">
        <option value="">Preset…</option>
        {PRESETS.map((p) => <option key={p.label} value={p.label}>{p.label}</option>)}
      </Select>
      <span className="inline-flex items-center overflow-hidden rounded-[10px] border border-border-strong/70 bg-card">
        <Input type="date" className="w-auto rounded-none border-0 shadow-none focus-visible:shadow-none" value={value.from} onChange={(e) => onChange({ ...value, from: e.target.value })} aria-label="From" />
        <span className="px-1 text-xs font-medium text-fg-muted">to</span>
        <Input type="date" className="w-auto rounded-none border-0 shadow-none focus-visible:shadow-none" value={value.to} onChange={(e) => onChange({ ...value, to: e.target.value })} aria-label="To" />
      </span>
    </div>
  );
}

export function LoadMore({ cursor, onLoad, loading }: { cursor: string | null | undefined; onLoad: () => void; loading?: boolean }) {
  if (!cursor) return null;
  return (
    <div className="mt-3 flex justify-center">
      <button className="h-10 rounded-full border border-border-strong px-6 text-sm font-medium text-primary hover:bg-primary/8" onClick={onLoad} disabled={loading}>{loading ? "Loading…" : "Load more"}</button>
    </div>
  );
}
