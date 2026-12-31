"use client";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Clock, Loader2, Search, UserPlus, UserRound, WifiOff, X } from "lucide-react";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { Customer } from "@/lib/types";
import { useDebounced, useOnline } from "@/lib/hooks";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { customerDetails, readRecentCustomers, rememberRecentCustomer, searchReady, withSavedAccount, type RecentCustomer } from "@/lib/pos-customers";
import { searchCachedCustomers, type CachedCustomer } from "@/lib/offline-customers";
import { useCustomerStore } from "@/store/customers";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/utils";
import { avatarTint, initials } from "./simple-chrome";

/**
 * The till's customer search: one box for a name or a number (phone, khata no., roll no., room, guardian's phone),
 * results as you type, best match first (GET /customers/search). Before anything is typed it lists the people picked
 * at this till most recently, and "New customer" is always one tap away. Enter picks the highlighted row; arrows move
 * it. Enter only picks from results for the text as typed: pressed sooner, it picks the best match once they arrive.
 * With no internet (or when the server cannot be reached) it searches the customers saved on this till instead, by the
 * same rules (offline-customers.ts), so a canteen or hostel till can still find a student and put the sale on khata.
 */
export function CustomerSearch({ onPick, onAddNew, autoFocus, className, compact, simple }: { onPick: (c: Customer) => void; onAddNew?: (query: string) => void; autoFocus?: boolean; className?: string; /** Inside the cart - no hint or recent list, shorter results. */ compact?: boolean; /** Simple mode (docs/FLOWS.md/08-customer-in-cart.html): the Customer labelled box, MATCHES, Due badges and the dashed Add new customer. */ simple?: boolean }) {
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  // The text Enter was pressed on before its results arrived.
  const [enterFor, setEnterFor] = useState<string | null>(null);
  const [stored, setRecent] = useState<RecentCustomer[]>([]);
  useEffect(() => { setRecent(readRecentCustomers()); }, []);
  // The recent rows carry what each customer owes and their limit as the till's saved copy has them now, not as they
  // were at the last pick (29 Dec 2026 review: a stale "owes", and no limit for the offline check to read).
  const savedById = useCustomerStore((s) => s.byId);
  const recent = useMemo(() => stored.map((r) => withSavedAccount(r, savedById.get(r.id))), [stored, savedById]);
  const term = useDebounced(q.trim(), 250);
  const online = useOnline();
  const ready = searchReady(term);
  const results = useQuery({
    queryKey: ["pos_customer_search", term],
    queryFn: () => api<{ data: Customer[] }>("/customers/search", { auth: "pos", query: { q: term, limit: "8" } }),
    enabled: ready && online,
    staleTime: 10_000,
  });
  const saved = useCustomerStore((s) => s.list);
  const unreachable = results.isError && results.error instanceof ApiError && results.error.isNetwork;
  // Offline the saved list answers straight away, for the text as typed (no debounce, nothing to wait for).
  const typed = q.trim();
  const local = !online || unreachable;
  const localRows = useMemo(() => (local && searchReady(typed) ? searchCachedCustomers(saved, typed, 8) : []), [local, typed, saved]);
  const rows: (Customer | CachedCustomer)[] = useMemo(() => (local ? localRows : ready ? results.data?.data ?? [] : []), [local, localRows, ready, results.data]);
  // With nothing typed, the recent list is what the arrows and Enter move through.
  const listed: (Customer | RecentCustomer | CachedCustomer)[] = typed ? rows : recent;
  useEffect(() => { setActive(0); }, [term, local]);
  const searching = !local && ready && online && (results.isFetching || typed !== term);
  // The rows answer the text as typed now, not an earlier search still showing while the debounce runs.
  const settled = local || (typed === term && (rows.length > 0 || !results.isFetching));
  const pick = (c: Customer | RecentCustomer | CachedCustomer) => { setRecent(rememberRecentCustomer(c)); onPick(c as Customer); };
  const onSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.max(0, Math.min(i + 1, listed.length - 1))); }
    if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    if (e.key === "Escape" && q) { e.preventDefault(); setQ(""); setEnterFor(null); }
    if (e.key === "Enter") {
      e.preventDefault();
      if (!q.trim()) { if (listed[active]) pick(listed[active]); }
      else if (!settled) setEnterFor(q.trim());
      else if (rows[active]) pick(rows[active]);
    }
  };
  useEffect(() => {
    if (enterFor === null || enterFor !== q.trim() || !settled) return;
    setEnterFor(null);
    if (rows[0]) pick(rows[0]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- pick is stable enough; re-running on its identity would loop
  }, [enterFor, q, settled, rows]);
  const row = (c: Customer | RecentCustomer | CachedCustomer, i: number) => (
    <li key={c.id}>
      <button type="button" role="option" aria-selected={i === active} onClick={() => pick(c)} onMouseEnter={() => setActive(i)}
        className={cn("flex min-h-16 w-full items-center gap-3 rounded-2xl border px-3.5 py-2 text-left transition-colors", i === active ? "border-primary bg-primary-soft" : "border-border bg-high hover:bg-page")}>
        <span className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-full text-sm font-bold", avatarTint(c.id))}>{initials(c.name)}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-bold">{c.name}</span>
          <span className="block truncate text-sm text-fg-secondary">
            {customerDetails(c as Customer) || "No phone"}
            {c.last_order_at ? <span className="text-fg-muted"> · last order {formatDate(c.last_order_at)}</span> : c.orders_count ? <span className="text-fg-muted"> · {c.orders_count} orders</span> : null}
          </span>
        </span>
        {c.status !== "active" ? <Badge variant="danger">{c.status.replace("_", " ")}</Badge> : null}
        {c.balance_minor > 0 ? <span className="shrink-0 rounded-full bg-red-100 px-2.5 py-1 text-xs font-bold text-red-800">owes {formatMoney(c.balance_minor)}</span>
          : c.balance_minor < 0 ? <span className="shrink-0 rounded-full bg-green-100 px-2.5 py-1 text-xs font-bold text-green-800">{formatMoney(-c.balance_minor)} advance</span> : null}
      </button>
    </li>
  );
  const AVATARS = ["bg-blue-100 text-blue-800", "bg-violet-100 text-violet-800", "bg-teal-100 text-teal-800", "bg-amber-100 text-amber-800", "bg-rose-100 text-rose-800"];
  const simpleRow = (c: Customer | RecentCustomer | CachedCustomer, i: number) => {
    return (
      <li key={c.id}>
        <button type="button" role="option" aria-selected={i === active} onClick={() => pick(c)} onMouseEnter={() => setActive(i)}
          className={cn("flex w-full items-center gap-2.5 rounded-[14px] border p-2.5 text-left transition-colors", i === active ? "border-2 border-primary bg-primary-soft" : "border-border bg-high hover:bg-muted")}>
          <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-bold", AVATARS[i % AVATARS.length])}>{initials(c.name)}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-bold">{c.name}</span>
            <span className="block truncate text-[13px] text-fg-muted">{customerDetails(c as Customer) || "No phone"}</span>
          </span>
          {c.balance_minor > 0 ? <span className="shrink-0 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-800">Due {formatMoney(c.balance_minor)}</span>
            : c.balance_minor < 0 ? <span className="shrink-0 rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-bold text-green-800">{formatMoney(-c.balance_minor)} advance</span>
            : <span className="shrink-0 rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-bold text-green-800">No dues</span>}
        </button>
      </li>
    );
  };
  const noMatch = local ? searchReady(typed) && saved.length > 0 && !rows.length : ready && online && !searching && results.isSuccess && !rows.length;
  return (
    <div className={cn("space-y-3", className)}>
      <div className="relative">
        {simple ? (
          <label className="flex min-h-[var(--t-ctl)] items-center gap-2 rounded-[9px] border border-border-strong bg-page px-3 text-fg-muted focus-within:border-2 focus-within:border-pos-bar focus-within:bg-high">
            <UserRound className="h-4.5 w-4.5 shrink-0" />
            <span className="text-[13px] font-semibold text-fg">Customer</span>
            <input value={q} onChange={(e) => { setQ(e.target.value); setEnterFor(null); }} autoFocus={autoFocus} aria-label="Search customers" data-simple-customer
              type="search" placeholder="Name or phone (F3)" className="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-muted"
              onKeyDown={onSearchKey} />
            {searching ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : q ? <button type="button" onClick={() => { setQ(""); setEnterFor(null); }} aria-label="Clear search" className="grid h-8 w-8 shrink-0 place-items-center rounded-full hover:bg-fg/8"><X className="h-4 w-4" /></button> : null}
          </label>
        ) : (<>
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-fg-secondary" />
        <input value={q} onChange={(e) => { setQ(e.target.value); setEnterFor(null); }} autoFocus={autoFocus} aria-label="Search customers"
          placeholder="Name or number"
          className="h-13 w-full rounded-2xl border-2 border-border bg-page pl-12 pr-12 text-base placeholder:text-fg-muted transition-colors focus:border-pos-bar focus:bg-high focus:outline-none"
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.max(0, Math.min(i + 1, listed.length - 1))); }
            if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
            if (e.key === "Enter") {
              e.preventDefault();
              if (!q.trim()) { if (listed[active]) pick(listed[active]); }
              else if (!settled) setEnterFor(q.trim());
              else if (rows[active]) pick(rows[active]);
            }
          }} />
        {searching ? <Loader2 className="absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 animate-spin text-fg-muted" /> : q ? (
          <button type="button" onClick={() => { setQ(""); setEnterFor(null); }} aria-label="Clear search" className="absolute right-3 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-fg-muted hover:bg-fg/8"><X className="h-4 w-4" /></button>
        ) : null}
        </>)}
      </div>
      {!q.trim() && !compact ? <p className="text-xs text-fg-muted">A name, or any number: phone, khata no., roll no. or room. A guardian&apos;s phone finds every child on it.</p> : null}
      {local ? (
        <p className="flex items-center gap-2 text-sm text-warning-ink"><WifiOff className="h-4 w-4 shrink-0" />
          {saved.length ? `No internet: searching the ${saved.length.toLocaleString("en-PK")} customers saved on this till. Balances catch up when it is back online.` : "No internet, and no customers are saved on this till yet. They download the next time it is online."}
        </p>
      ) : results.isError ? <p className="text-sm text-danger">{errorMessage(results.error)}</p> : null}
      {simple && q.trim() && rows.length ? <div className="text-xs font-bold tracking-[0.06em] text-fg-muted">MATCHES</div> : null}
      {q.trim() && rows.length ? (
        <ul className={cn("space-y-1.5 overflow-y-auto", compact ? "max-h-64" : "max-h-80")} role="listbox" aria-label="Customers found">{rows.map(simple ? simpleRow : row)}</ul>
      ) : null}
      {!q.trim() && !compact && recent.length ? (
        <div>
          <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-fg-muted"><Clock className="h-3.5 w-3.5" /> Recent on this till</div>
          <ul className="max-h-80 space-y-1.5 overflow-y-auto" role="listbox" aria-label="Recent customers">{recent.map(row)}</ul>
        </div>
      ) : null}
      {noMatch ? (
        <p className="rounded-xl border border-dashed px-3 py-2.5 text-sm text-fg-secondary">No customer matches &ldquo;{local ? typed : term}&rdquo;.</p>
      ) : null}
      {onAddNew && simple ? (
        q.trim() ? <>
          <button type="button" onClick={() => onAddNew(q.trim())} className="min-h-11 w-full rounded-[14px] border border-dashed border-pos-bar bg-high text-sm font-semibold text-primary-ink hover:bg-primary-soft">Add new customer</button>
          <div className="text-[13px] text-fg-muted">Up and Down to move, Enter to pick, Esc to close.</div>
        </> : null
      ) : onAddNew ? (
        // A dashed tile with a green chip: one tap to a new customer; orange when nothing matched what was typed.
        <button type="button" onClick={() => onAddNew(q.trim())}
          className={cn("flex min-h-14 w-full items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed px-4 text-[15px] font-bold transition",
            noMatch ? "border-cta bg-cta-soft text-cta-ink hover:brightness-95" : "border-border-strong bg-high text-fg hover:border-pos-bar hover:bg-page")}>
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-green-100 text-green-800"><UserPlus className="h-4.5 w-4.5" /></span>
          {q.trim() ? `Add “${q.trim()}” as a new customer` : "New customer"}
        </button>
      ) : null}
    </div>
  );
}
