"use client";
// Simple mode's New order screen (docs/FLOWS.md/02-menu-and-cart.html and 08-customer-in-cart.html):
// a full page of its own - navy header with the order-type tabs, the category rail with soft icon tiles, every
// category on one scrolling page, and the cart on the right with the customer search inside it. No popups.
import { forwardRef, useEffect, useMemo, useRef, useState } from "react";
import { Gift, Minus, Plus, Search, Star, UtensilsCrossed, X } from "lucide-react";
import type { BusinessSettings, Catalog, Deal, OrderType, Product } from "@/lib/types";
import type { Cart } from "@/store/cart";
import { lineAmount, priceFor, type CartLine, lineExtras } from "@/lib/pricing";
import { totalsWithCharges, chargeDisplay, resolveServiceCharge } from "@/lib/pos-charges";
import { discountRows } from "@/lib/pos-discounts";
import { billRows } from "@/lib/bill";
import { ORDER_TYPE_LABELS, TILL_ORDER_TYPES } from "@/lib/pos-rules";
import { scannerConfig } from "@/lib/barcode";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui";
import { initials, SimpleHeader, SimplePill } from "./simple-chrome";
import { CustomerSearch } from "./customer-search";
import { modalOpen } from "./scanner";
import { CATEGORY_TINTS } from "@/lib/pos-tints";


export interface SimpleSection { id: string; name: string; image?: string | null; tint: string; icon?: "star" | "gift"; products: Product[]; deals: Deal[] }

/** Favourites first, then Deals, then every category that has items - the one scrolling page of the menu. */
export function simpleSections(catalog: Catalog): SimpleSection[] {
  const categories = [...catalog.categories].filter((c) => !c.archived_at).sort((a, b) => a.sort_order - b.sort_order);
  const products = catalog.products.filter((p) => p.active && !p.archived_at);
  const deals = catalog.deals.filter((d) => d.active);
  const favP = products.filter((p) => p.is_favourite);
  const favD = deals.filter((d) => d.is_favourite);
  const list: SimpleSection[] = [];
  if (favP.length || favD.length) list.push({ id: "fav", name: "Favourites", tint: "bg-amber-100 text-amber-700", icon: "star", products: favP, deals: favD });
  if (deals.length) list.push({ id: "deals", name: "Deals", tint: "bg-violet-100 text-violet-800", icon: "gift", products: [], deals });
  categories.forEach((c, i) => {
    const ps = products.filter((p) => p.category_id === c.id).sort((a, b) => a.sort_order - b.sort_order);
    if (ps.length) list.push({ id: c.id, name: c.name, image: c.image_key, tint: CATEGORY_TINTS[i % CATEGORY_TINTS.length], products: ps, deals: [] });
  });
  return list;
}

/** A menu tile: the photo (or the category tint) with the orange price pill on it, then the name and its sizes. */
function Tile({ name, price, imageKey, tint, sizes, currency, showPrice, deal, onClick }: { name: string; price: number; imageKey?: string | null; tint: string; sizes?: number; currency?: string; showPrice: boolean; deal?: boolean; onClick: () => void }) {
  const [broken, setBroken] = useState(false);
  const photo = imageKey && !broken ? imageKey : null;
  return (
    <button type="button" onClick={onClick} title={name}
      className="flex w-full flex-col gap-2 rounded-2xl border border-border bg-high p-2 text-left transition hover:border-cta/60 active:scale-[0.98]">
      <span className={cn("relative flex h-[82px] w-full items-center justify-center overflow-hidden rounded-xl", photo ? "bg-muted" : tint)}>
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover [filter:var(--pos-media-filter)]" onError={() => setBroken(true)} />
        ) : deal ? <Gift className="h-10 w-10" strokeWidth={1.5} /> : <UtensilsCrossed className="h-10 w-10" strokeWidth={1.5} />}
        {showPrice ? <span className="absolute left-1.5 top-1.5 rounded-full bg-cta px-2 py-0.5 text-xs font-bold text-white tabular">{formatMoney(price, currency)}</span> : null}
      </span>
      <span className="text-[13px] font-semibold leading-tight text-fg">
        {name}
        {sizes ? <span className="block text-xs font-medium text-fg-muted">{sizes} sizes</span> : null}
      </span>
    </button>
  );
}

export interface SimpleSellProps {
  catalog: Catalog; settings?: BusinessSettings; currency?: string; showPrices: boolean;
  cart: Cart; allowedTypes: OrderType[]; onChangeType: (t: OrderType) => void;
  onProduct: (p: Product) => void; onDeal: (d: Deal) => void; onOpenItem: () => void;
  onCode?: (code: string) => boolean; searchAction?: React.ReactNode;
  onQty: (key: string, q: number) => void; onEditLine: (l: CartLine) => void;
  onPickCustomer: (c: Parameters<typeof CustomerSearch>[0]["onPick"] extends (c: infer C) => void ? C : never) => void;
  onClearCustomer: () => void; onAddCustomer: () => void;
  onNotes: () => void; onWaiter?: () => void; waiterRequired?: boolean;
  onTable: () => void; onAddress?: () => void;
  onPay: () => void; onHold: () => void; busy?: boolean;
  /** onPay is Place Order (F8; Save & Pay on a reopened order); onPayNow is Pay (F10): place it and open Quick Pay. */
  onPayNow?: () => void;
  /** The cross beside the item count: empties the cart, with an Undo. */
  onClear?: () => void;
  /** The "?" button: the full list of keys. */
  onKeys?: () => void;
  /** B1: what the left column shows, Menu (the categories) or Orders (the running orders list), with the open count on the Orders tab. */
  leftPane?: "menu" | "orders"; onLeftPane?: (p: "menu" | "orders") => void; openCount?: number;
  /** The running orders list, drawn in the left column when leftPane is "orders". */
  ordersPanel?: React.ReactNode;
  /** D1: shown in place of the menu (the order detail); the left column and the cart stay where they are. */
  middle?: React.ReactNode;
  /**
   * A full page (size, payment, order confirmed) is open over the menu: the menu is inert until it closes, so Tab, F2
   * or a scanner cannot reach the order behind it (review of 22 Dec 2026: Shift+Tab from the payment page reached Hold
   * order and held the order being paid).
   */
  covered?: boolean;
}

export const SimpleSell = forwardRef<HTMLInputElement, SimpleSellProps & { children?: React.ReactNode }>(function SimpleSell(props, searchRef) {
  const { catalog, settings, currency, showPrices, cart, allowedTypes, onChangeType, onProduct, onDeal, onOpenItem, onCode, searchAction, onQty, onEditLine, onPickCustomer, onClearCustomer, onAddCustomer, onNotes, onWaiter, waiterRequired, onTable, onAddress, onPay, onHold, busy, covered, children, onPayNow, onClear, onKeys, leftPane = "menu", onLeftPane, openCount = 0, ordersPanel, middle } = props;
  const [q, setQ] = useState("");
  const branchId = catalog.branch?.id;
  const sections = useMemo(() => simpleSections(catalog), [catalog]);
  const itemCount = useMemo(() => sections.reduce((s, x) => s + x.products.length + x.deals.length, 0), [sections]);
  const [cat, setCat] = useState(sections[0]?.id ?? "fav");
  const scrollRef = useRef<HTMLDivElement>(null);
  const searched = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return null;
    return catalog.products.filter((p) => p.active && !p.archived_at && (p.name.toLowerCase().includes(term) || (p.sku ?? "").toLowerCase().includes(term) || (p.name_ur ?? "").includes(term)));
  }, [q, catalog.products]);

  // The rail highlight follows the scroll: the section crossing the top of the list becomes the active one.
  useEffect(() => {
    if (searched || typeof IntersectionObserver === "undefined") return;
    const root = scrollRef.current;
    if (!root) return;
    const obs = new IntersectionObserver((entries) => {
      const hit = entries.find((e) => e.isIntersecting);
      if (hit) setCat((hit.target as HTMLElement).dataset.posSection ?? "fav");
    }, { root, rootMargin: "0px 0px -65% 0px" });
    root.querySelectorAll<HTMLElement>("[data-pos-section]").forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, [searched, sections]);
  const scrollToSection = (id: string) => {
    setCat(id);
    setQ("");
    scrollRef.current?.querySelector(`[data-pos-section="${CSS.escape(id)}"]`)?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  };

  // Cart figures, as the payment page will charge them.
  const t = totalsWithCharges(cart.lines, cart, { settings: settings as Record<string, unknown> | undefined, staffMeal: cart.is_staff_meal, discount_minor: cart.discount_minor, rounding_minor: cart.rounding_minor, tip_minor: cart.tip_minor });
  const items = cart.lines.reduce((s, l) => s + l.quantity, 0);
  const paid = cart.paid_minor ?? 0;
  const due = Math.max(0, t.total_minor - paid);
  const empty = cart.lines.length === 0;
  const reopened = !!cart.reopened;
  const rows = billRows({ ...t, is_staff_meal: cart.is_staff_meal, discounts: discountRows(cart.discounts, t.discount_minor), service_charge_label: `Service charge ${chargeDisplay(resolveServiceCharge(cart, settings as Record<string, unknown> | undefined), currency)}`.trim(), delivery_label: cart.zone_name && cart.address_id ? `Delivery (${cart.zone_name})` : "Delivery" }, currency);

  return (
    <div className="flex h-dvh flex-col bg-page">
      <div className="contents" inert={covered || undefined}>
      <SimpleHeader back="/pos/home" backLabel="Home" title={reopened && cart.label ? `Order ${cart.label}` : "New order"} subtitle={`${catalog.business.name} · ${itemCount} items`}
        right={<>
          <div className="flex flex-wrap gap-1 rounded-[14px] bg-white/15 p-1">
            {TILL_ORDER_TYPES.map((ty) => {
              const ok = allowedTypes.includes(ty);
              return (
                <button key={ty} type="button" disabled={!ok || reopened} aria-pressed={cart.order_type === ty} onClick={() => onChangeType(ty)}
                  className={cn("h-11 rounded-[10px] px-4 text-sm font-semibold transition disabled:opacity-40", cart.order_type === ty ? "bg-cta text-white" : "text-white hover:bg-white/10")}>
                  {ORDER_TYPE_LABELS[ty]}
                </button>
              );
            })}
          </div>
          {onKeys ? <button type="button" onClick={onKeys} aria-label="Keyboard shortcuts" title="Keyboard shortcuts" className="grid h-11 w-11 place-items-center rounded-[10px] bg-white/15 text-lg font-bold text-white hover:bg-white/25">?</button> : null}
        </>} />
      <div className="flex min-h-0 flex-1 items-stretch gap-4 p-4">
        {/* Left column: the categories rail, or the running orders (B1) */}
        <nav aria-label={leftPane === "orders" ? "Orders panel" : "Categories"} className={cn("flex w-[264px] shrink-0 flex-col gap-1.5 xl:w-[300px]", leftPane === "orders" ? "min-h-0" : "overflow-y-auto")}>
          {onLeftPane ? (
            <div role="tablist" aria-label="Left column" className="grid shrink-0 grid-cols-2 gap-1 rounded-[14px] bg-fg/8 p-1">
              {(["menu", "orders"] as const).map((pane) => {
                const on = leftPane === pane;
                return (
                  <button key={pane} type="button" role="tab" aria-selected={on} onClick={() => onLeftPane(pane)} title={pane === "orders" ? "Running orders (F7)" : "Menu (F7)"}
                    className={cn("relative flex min-h-11 items-center justify-center gap-1.5 rounded-[10px] text-sm font-bold transition", on ? "bg-pos-bar text-white shadow-sm" : "text-fg hover:bg-fg/8")}>
                    {pane === "menu" ? "Menu" : "Orders"}
                    {pane === "orders" && openCount > 0 ? <span data-testid="orders-badge" className="grid h-5 min-w-5 place-items-center rounded-full bg-danger px-1 text-[11px] font-bold text-white">{openCount}</span> : null}
                    {pane === "orders" ? <span className={cn("text-[10px] font-semibold", on ? "text-white/70" : "text-fg-muted")}>F7</span> : null}
                  </button>
                );
              })}
            </div>
          ) : null}
          {leftPane === "orders" ? ordersPanel : (<>
          <div className="px-2 py-1 text-xs font-bold tracking-[0.06em] text-fg-muted">CATEGORIES</div>
          {sections.map((s) => {
            const active = cat === s.id && !q.trim();
            return (
              <button key={s.id} type="button" aria-current={active || undefined} onClick={() => scrollToSection(s.id)}
                className={cn("flex items-center gap-2.5 rounded-[14px] p-2 text-left transition-colors", active ? "bg-pos-bar text-white" : "text-fg hover:bg-fg/8")}>
                {s.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.image} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded-xl bg-muted object-cover [filter:var(--pos-media-filter)]" />
                ) : (
                  <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", s.tint)}>
                    {s.icon === "star" ? <Star className="h-5 w-5 fill-current" /> : s.icon === "gift" ? <Gift className="h-5 w-5" /> : <span className="text-sm font-bold uppercase">{s.name.trim().charAt(0)}</span>}
                  </span>
                )}
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold">{s.name}</span>
                  <span className={cn("block text-xs", active ? "text-white/70" : "text-fg-muted")}>{s.products.length + s.deals.length} items</span>
                </span>
              </button>
            );
          })}
          </>)}
        </nav>
        {/* Menu, or the order detail in its place (D1) */}
        {middle ? <main aria-label="Order detail" className="scrollbar-visible flex min-w-0 flex-[999_1_400px] flex-col overflow-y-auto rounded-[20px] border border-border bg-high p-3 xl:p-4">{middle}</main> : (
        <main className="flex min-w-0 flex-[999_1_520px] flex-col gap-4">
          <div className="flex flex-wrap gap-2.5">
            <label className="flex min-h-12 flex-[1_1_280px] items-center gap-2.5 rounded-[14px] border-2 border-pos-bar bg-high px-3.5 text-fg-muted">
              <Search className="h-5 w-5" />
              <span className="text-[13px] font-semibold text-fg">Search</span>
              <input ref={searchRef} data-scan-target type="search" value={q} onChange={(e) => setQ(e.target.value)}
                placeholder={scannerConfig(settings).enabled ? "Name, barcode or item code (F2)" : "Name or item code (F2)"}
                className="min-w-0 flex-1 bg-transparent text-[15px] text-fg outline-none placeholder:text-fg-muted"
                onKeyDown={(e) => {
                  if (e.key !== "Enter" || !q.trim() || modalOpen()) return;
                  if (onCode?.(q.trim())) { setQ(""); return; }
                  if (searched?.[0]) { onProduct(searched[0]); setQ(""); }
                }} />
              {q ? <button type="button" aria-label="Clear search" onClick={() => setQ("")} className="grid h-8 w-8 place-items-center rounded-full hover:bg-fg/8"><X className="h-4 w-4" /></button> : null}
            </label>
            {searchAction}
            <button type="button" onClick={onOpenItem} className="min-h-12 rounded-[14px] border border-pos-bar bg-high px-4 text-sm font-semibold text-primary-ink hover:bg-primary-soft">Open item</button>
          </div>
          <div ref={scrollRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto pb-4" data-testid="item-grid">
            {searched ? (
              <section aria-label="Search results" className="flex flex-col gap-3 rounded-[20px] border border-border bg-high p-4">
                <h2 className="text-[17px] font-bold text-fg">Search: {q.trim()}</h2>
                <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))" }}>
                  {searched.map((p) => <Tile key={p.id} name={p.name} price={priceFor(p, cart.order_type, null, branchId)} imageKey={p.image_key} tint={CATEGORY_TINTS[0]} sizes={p.variants?.length || undefined} currency={currency} showPrice={showPrices} onClick={() => { onProduct(p); setQ(""); }} />)}
                  {!searched.length ? <p className="col-span-full py-8 text-center text-fg-muted">No items match &ldquo;{q.trim()}&rdquo;.</p> : null}
                </div>
              </section>
            ) : sections.map((s) => (
              <section key={s.id} data-pos-section={s.id} aria-label={s.name} className="flex scroll-mt-2 flex-col gap-3 rounded-[20px] border border-border bg-high p-4">
                <h2 className="text-[17px] font-bold text-fg">{s.name}</h2>
                <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))" }}>
                  {s.deals.map((d) => <Tile key={`d-${d.id}`} name={d.name} price={d.price_minor} imageKey={d.image_key} tint={s.id === "fav" ? "bg-violet-100 text-violet-800" : s.tint} deal currency={currency} showPrice={showPrices} onClick={() => onDeal(d)} />)}
                  {s.products.map((p) => <Tile key={p.id} name={p.name} price={priceFor(p, cart.order_type, null, branchId)} imageKey={p.image_key} tint={s.tint} sizes={p.variants?.length || undefined} currency={currency} showPrice={showPrices} onClick={() => onProduct(p)} />)}
                </div>
              </section>
            ))}
          </div>
        </main>
        )}
        {/* Cart */}
        <aside aria-label="Cart" className={cn("flex shrink-0 flex-col gap-3 overflow-y-auto rounded-[20px] border border-border bg-high p-4", leftPane === "orders" ? "w-[272px] xl:w-[340px]" : "w-[340px]")}>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-fg">{ORDER_TYPE_LABELS[cart.order_type]} order</h2>
            {reopened ? <Badge variant="warning">reopened</Badge> : null}
            <SimplePill className="ml-auto bg-orange-100 px-2.5 text-orange-800">{items} item{items === 1 ? "" : "s"}</SimplePill>
            {!empty && onClear ? <button type="button" aria-label="Clear the cart" title="Clear the cart (F1)" onClick={onClear} disabled={busy} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-red-100 text-red-800 hover:bg-red-200 disabled:opacity-50"><X className="h-5 w-5" /></button> : null}
          </div>
          {cart.customer ? (
            <div className="flex flex-col gap-2 rounded-[14px] border border-border bg-page p-2.5">
              <div className="flex items-center gap-2.5">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-blue-100 text-sm font-bold text-blue-800">{initials(cart.customer.name)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-bold">{cart.customer.name}</span>
                  <span className="block truncate text-[13px] text-fg-muted">{cart.customer.phone ?? ""}</span>
                </span>
                {(cart.customer.balance_minor ?? 0) > 0 ? <SimplePill className="bg-red-100 text-xs text-red-800">Due {formatMoney(cart.customer.balance_minor ?? 0, currency)}</SimplePill> : null}
                <button type="button" aria-label="Remove customer" onClick={onClearCustomer} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-border bg-high hover:bg-muted"><X className="h-4.5 w-4.5" /></button>
              </div>
              {cart.customer.last_order_at ? <div className="text-[13px] text-fg-muted">Last order {formatDate(cart.customer.last_order_at)}</div> : null}
            </div>
          ) : (
            <CustomerSearch compact simple onPick={onPickCustomer} onAddNew={onAddCustomer} />
          )}
          <div className="flex gap-2">
            <button type="button" onClick={onNotes} className={cn("min-h-11 flex-1 rounded-xl border text-sm font-semibold", cart.notes ? "border-primary bg-primary-soft text-primary-ink" : "border-border bg-high text-fg hover:bg-muted")}>Note</button>
            {cart.order_type === "dine_in" ? <button type="button" onClick={onTable} className={cn("min-h-11 flex-1 rounded-xl text-sm font-semibold", cart.table_code ? "bg-blue-100 text-blue-900" : "border border-border bg-high text-fg hover:bg-muted")}>{cart.table_code ? `Table ${cart.table_code}` : "Table"}</button> : null}
            {onWaiter ? <button type="button" onClick={onWaiter} title="Waiter who took the order (F6)" className={cn("min-h-11 flex-[2] truncate rounded-xl px-2 text-sm font-semibold", cart.waiter_name ? "bg-blue-100 text-primary-ink" : waiterRequired ? "border border-dashed border-danger text-danger" : "border border-border bg-high text-fg hover:bg-muted")}>{cart.waiter_name ? `Waiter: ${cart.waiter_name}` : "Waiter (F6)"}</button> : null}
          </div>
          {cart.order_type === "delivery" && onAddress ? (
            <button type="button" onClick={onAddress} className={cn("min-h-11 rounded-xl border px-3 text-left text-sm font-semibold", cart.address_id || cart.address_text ? "border-primary bg-primary-soft text-primary-ink" : "border-dashed border-border text-fg-muted hover:bg-muted")}>
              <span className="block truncate">{cart.address_text || "Delivery address"}</span>
            </button>
          ) : null}
          <ul className="flex flex-col gap-2.5 border-t border-border/80 pt-3">
            {empty ? <li className="py-8 text-center text-sm text-fg-muted">Tap items to add them. F2 searches.</li> : null}
            {[...cart.lines].reverse().map((l) => (
              <li key={l.key} className="flex flex-col gap-2 border-b border-border/60 pb-2.5 last:border-b-0 last:pb-0">
                <button type="button" onClick={() => onEditLine(l)} className="flex items-start justify-between gap-2 text-left">
                  <span className="min-w-0">
                    <span className="text-[15px] font-bold leading-tight">{l.name}{l.sent ? <Badge className="ml-1.5 align-middle" variant="info">Sent</Badge> : null}</span>
                    {lineExtras(l).length ? <span className="block text-xs text-fg-secondary">{lineExtras(l).map((m) => m.name).join(", ")}</span> : null}
                    {l.notes ? <span className="block text-xs italic text-fg-secondary">&ldquo;{l.notes}&rdquo;</span> : null}
                  </span>
                  <span className="shrink-0 text-[15px] font-bold tabular">{formatMoney(lineAmount(l), currency)}</span>
                </button>
                <div className="flex items-center gap-2">
                  <button type="button" aria-label={`One less ${l.name}`} onClick={() => onQty(l.key, l.quantity - 1)} className="grid h-11 w-11 place-items-center rounded-xl border border-border bg-high text-xl hover:bg-muted"><Minus className="h-4.5 w-4.5" /></button>
                  <span className="min-w-7 text-center text-base font-bold tabular">{l.quantity}</span>
                  <button type="button" aria-label={`One more ${l.name}`} onClick={() => onQty(l.key, l.quantity + 1)} className="grid h-11 w-11 place-items-center rounded-xl bg-pos-bar text-white hover:brightness-110"><Plus className="h-4.5 w-4.5" /></button>
                  <span className="ml-auto text-[13px] text-fg-muted tabular">{formatMoney(l.price_override_minor ?? l.unit_price_minor, currency)} each</span>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-auto flex flex-col gap-1.5 border-t border-border/80 pt-3">
            {rows.map((r) => (
              <div key={r.key} className={cn("flex justify-between gap-2 text-sm text-fg-muted", r.info && "text-xs")}><span className="truncate">{r.label}</span><span className="shrink-0 tabular">{r.amount_minor < 0 ? `-${formatMoney(-r.amount_minor, currency)}` : formatMoney(r.amount_minor, currency)}</span></div>
            ))}
            {paid ? <div className="flex justify-between text-sm text-fg-muted"><span>Paid</span><span className="tabular">-{formatMoney(paid, currency)}</span></div> : null}
            <div className="flex items-baseline justify-between"><span className="text-[17px] font-bold">{paid ? "Due" : "Total"}</span><span className="text-[28px] font-bold tabular">{formatMoney(paid ? due : t.total_minor, currency)}</span></div>
          </div>
          {/* Place Order keeps it unpaid in the Orders panel; Pay places it and opens the Quick Pay window (30 Dec 2026).
              Both send it to the kitchen. A reopened order goes to the full payment page. */}
          {reopened ? (
            <button type="button" onClick={onPay} disabled={empty || busy} className="min-h-14 rounded-2xl bg-cta text-[17px] font-bold text-white transition hover:brightness-110 disabled:opacity-50">
              Save & Pay {formatMoney(paid ? due : t.total_minor, currency)} <span className="text-xs font-semibold opacity-80">F8</span>
            </button>
          ) : (
            <>
              <button type="button" onClick={onPay} disabled={empty || busy} title="Send it to the kitchen and keep it unpaid in the Orders panel (F8)" className="min-h-14 rounded-2xl bg-cta text-[17px] font-bold text-white transition hover:brightness-110 disabled:opacity-50">
                Place Order <span className="text-xs font-semibold opacity-80">F8</span>
              </button>
              <button type="button" onClick={onPayNow} disabled={empty || busy} title="Send it to the kitchen and take the payment now (F10)" className="min-h-14 rounded-2xl bg-success text-[17px] font-bold text-white transition hover:brightness-110 disabled:opacity-50">
                Pay {formatMoney(paid ? due : t.total_minor, currency)} <span className="text-xs font-semibold opacity-80">F10</span>
              </button>
            </>
          )}
          {!reopened ? <button type="button" onClick={onHold} disabled={empty || busy} className="min-h-11 rounded-[14px] border border-pos-bar bg-high text-sm font-semibold text-primary-ink hover:bg-primary-soft disabled:opacity-50">Hold order (F4)</button> : null}
        </aside>
      </div>
      </div>
      {children}
    </div>
  );
});
