"use client";
// Simple mode's New order screen, as approved on 31 Dec 2026: the navy bars at the top and the bottom, the white left bar
// with the picture categories (or the running orders), the menu with the order types and the search on one scrolling
// page, and the cart on the right with the customer search inside it. No popups.
import { forwardRef, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Gift, Minus, Plus, Search, ShoppingCart, Star, UtensilsCrossed, X } from "lucide-react";
import type { BusinessSettings, Catalog, Deal, OrderType, Product } from "@/lib/types";
import type { Cart } from "@/store/cart";
import { displaySettings, lineAmount, priceFor, simpleColumns, type CartLine, lineExtras } from "@/lib/pricing";
import { totalsWithCharges, chargeDisplay, resolveServiceCharge } from "@/lib/pos-charges";
import { discountRows } from "@/lib/pos-discounts";
import { billRows } from "@/lib/bill";
import { ORDER_TYPE_LABELS, TILL_ORDER_TYPES } from "@/lib/pos-rules";
import { scannerConfig } from "@/lib/barcode";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui";
import { BackArrow, initials, SimplePill, TillBottomBar, TillEmpty, TillTopBar } from "./simple-chrome";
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

const count = (n: number) => `${n} item${n === 1 ? "" : "s"}`;

/** A menu tile: the photo (or the category tint) with the navy price pill on it, then the item code and the name on one line. */
function Tile({ name, code, price, imageKey, tint, sizes, currency, showPrice, showImage, deal, onClick }: { name: string; code?: string | null; price: number; imageKey?: string | null; tint: string; sizes?: number; currency?: string; showPrice: boolean; showImage: boolean; deal?: boolean; onClick: () => void }) {
  const [broken, setBroken] = useState(false);
  const photo = showImage && imageKey && !broken ? imageKey : null;
  return (
    <button type="button" onClick={onClick} title={name}
      className="flex w-full flex-col overflow-hidden rounded-[10px] border border-border bg-high text-left shadow-xs transition hover:border-teal-700 active:scale-[0.98]">
      <span className={cn("relative flex h-[74px] w-full shrink-0 items-center justify-center overflow-hidden", photo ? "bg-muted" : tint)}>
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover [filter:var(--pos-media-filter)]" onError={() => setBroken(true)} />
        ) : deal ? <Gift className="h-8 w-8" strokeWidth={1.5} /> : <UtensilsCrossed className="h-8 w-8" strokeWidth={1.5} />}
        {showPrice ? <span className="absolute left-1.5 top-1.5 rounded-full bg-[#0b1f3a] px-1.5 py-0.5 text-[11px] font-semibold leading-tight text-white tabular">{formatMoney(price, currency)}</span> : null}
        {sizes ? <span className="absolute bottom-1.5 right-1.5 rounded-full bg-white/90 px-1.5 text-[10px] font-semibold text-slate-800">{sizes} sizes</span> : null}
      </span>
      <span className="line-clamp-2 min-h-[30px] px-2 py-1.5 text-xs font-semibold leading-tight text-fg">
        {code ? <span className="font-medium text-teal-700 dark:text-teal-300">#{code} </span> : null}{name}
      </span>
    </button>
  );
}

const LEFT_TAB = "flex h-[var(--t-btn)] min-w-0 items-center justify-center gap-1 rounded-lg px-1 text-[11px] font-semibold transition";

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
  /** What the open orders still owe, said in the bottom bar. */
  unpaidMinor?: number;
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
  const { catalog, settings, currency, showPrices, cart, allowedTypes, onChangeType, onProduct, onDeal, onOpenItem, onCode, searchAction, onQty, onEditLine, onPickCustomer, onClearCustomer, onAddCustomer, onNotes, onWaiter, waiterRequired, onTable, onAddress, onPay, onHold, busy, covered, children, onPayNow, onClear, onKeys, leftPane = "menu", onLeftPane, openCount = 0, ordersPanel, middle, unpaidMinor = 0 } = props;
  const router = useRouter();
  const showImages = displaySettings(settings).images;
  const grid = { gridTemplateColumns: simpleColumns(settings) };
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
      <TillTopBar />
      <div className="flex min-h-0 flex-1 items-stretch text-[13px]">
        {/* Left bar: the categories, or the running orders (B1) */}
        <nav aria-label={leftPane === "orders" ? "Orders panel" : "Categories"} className={cn("flex shrink-0 flex-col gap-2 border-r border-border bg-high px-2.5 pb-1.5 pt-3", leftPane === "orders" ? "w-[260px] xl:w-[300px]" : "w-[212px] xl:w-[232px]")}>
          <div className="flex shrink-0 items-center gap-1.5">
            <BackArrow label="Home" onClick={() => router.push("/pos/home")} />
            <h1 className="min-w-0 flex-1 text-[13px] font-bold leading-tight text-fg xl:text-[15px]">{leftPane === "orders" ? "Orders" : reopened && cart.label ? `Order ${cart.label}` : "New order"}</h1>
          </div>
          {onLeftPane ? (
            <div role="group" aria-label="Left bar" className={cn("grid shrink-0 gap-1", leftPane === "orders" ? "grid-cols-3" : "grid-cols-[1fr_1.6fr_1fr]")}>
              {(["menu", "orders"] as const).map((pane) => (
                <button key={pane} type="button" aria-pressed={leftPane === pane} onClick={() => { if (leftPane !== pane) onLeftPane(pane); }} title={pane === "menu" ? "Menu (F7)" : "Running orders (F7)"}
                  className={cn(LEFT_TAB, leftPane === pane ? "bg-[#0b1f3a] text-white" : "border border-border-strong bg-page text-fg hover:bg-muted")}>
                  {pane === "menu" ? "Menu" : "Orders"}
                  {pane === "orders" && leftPane !== "orders" && openCount > 0 ? <span data-testid="orders-badge" className="rounded-full bg-red-700 px-1.5 text-[11px] font-bold text-white">{openCount > 99 ? "99+" : openCount}</span> : null}
                </button>
              ))}
              <button type="button" onClick={onTable} title="Tables: pick one, or open a table's running order" className={cn(LEFT_TAB, "border border-border-strong bg-page text-fg hover:bg-muted")}>Tables</button>
            </div>
          ) : null}
          {leftPane === "orders" ? ordersPanel : (<>
            <div className="px-1 text-[11px] font-semibold tracking-[0.06em] text-fg-secondary">CATEGORIES</div>
            <div className="scrollbar-visible flex min-h-0 flex-1 flex-col gap-[5px] overflow-y-auto pr-0.5">
              {sections.map((s) => {
                const active = cat === s.id && !q.trim();
                return (
                  <button key={s.id} type="button" aria-current={active || undefined} onClick={() => scrollToSection(s.id)}
                    className={cn("flex h-[52px] shrink-0 items-center gap-2.5 rounded-[10px] border-2 px-2 text-left transition-colors", active ? "border-amber-500 bg-amber-50 dark:bg-amber-950" : "border-border bg-page hover:border-border-strong")}>
                    {s.image && showImages ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={s.image} alt="" loading="lazy" className="h-9 w-9 shrink-0 rounded-lg bg-muted object-cover [filter:var(--pos-media-filter)]" />
                    ) : (
                      <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-lg", s.tint)}>
                        {s.icon === "star" ? <Star className="h-4.5 w-4.5 fill-current" /> : s.icon === "gift" ? <Gift className="h-4.5 w-4.5" /> : <span className="text-sm font-bold uppercase">{s.name.trim().charAt(0)}</span>}
                      </span>
                    )}
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-semibold text-fg">{s.name}</span>
                      <span className="block text-[11px] text-fg-secondary">{count(s.products.length + s.deals.length)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </>)}
        </nav>
        {/* Menu, or the order detail in its place (D1) */}
        {middle ? <main aria-label="Order detail" className="scrollbar-visible flex min-w-0 flex-1 flex-col overflow-y-auto px-3.5 py-3">{middle}</main> : (
        <main className="flex min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 flex-col gap-2.5 border-b border-border bg-high px-4 pb-2.5 pt-3">
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
              <div className="leading-tight"><h2 className="text-[17px] font-bold text-fg">Menu</h2><div className="text-[11px] text-fg-secondary">{count(itemCount)}</div></div>
              <div role="group" aria-label="Order type" className="flex flex-wrap gap-1.5">
                {TILL_ORDER_TYPES.map((ty) => {
                  const on = cart.order_type === ty;
                  return (
                    <button key={ty} type="button" disabled={!allowedTypes.includes(ty) || reopened} aria-pressed={on} onClick={() => onChangeType(ty)}
                      className={cn("h-[var(--t-btn)] whitespace-nowrap rounded-full px-3.5 text-xs font-semibold transition disabled:opacity-40", on ? "bg-[#0b1f3a] text-white" : "border border-border-strong bg-high text-fg hover:bg-muted")}>
                      {ORDER_TYPE_LABELS[ty]}
                    </button>
                  );
                })}
                <button type="button" onClick={() => router.push("/pos/qr")} title="Orders from the website and the QR menu" className="h-[var(--t-btn)] whitespace-nowrap rounded-full border border-border-strong bg-high px-3.5 text-xs font-semibold text-fg hover:bg-muted">Web orders</button>
              </div>
              {onKeys ? <button type="button" onClick={onKeys} aria-label="Keyboard shortcuts" title="Keyboard shortcuts" className="ml-auto h-[var(--t-btn)] rounded-lg px-2 text-xs font-medium text-fg-secondary hover:bg-muted"><span className="hidden xl:inline">Shortcuts </span><span className="rounded bg-fg/8 px-1.5 py-0.5 font-semibold">?</span></button> : null}
            </div>
            <div className="flex gap-2.5">
              <label className="flex h-[var(--t-ctl)] min-w-0 flex-1 items-center gap-2 rounded-[9px] border border-border-strong bg-page px-3 text-fg-secondary focus-within:border-teal-700">
                <Search className="h-4 w-4 shrink-0" />
                <input ref={searchRef} data-scan-target type="search" aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)}
                  placeholder={scannerConfig(settings).enabled ? "Search, scan a barcode or type an item code (F2)" : "Search by name or item code (F2)"}
                  className="min-w-0 flex-1 bg-transparent text-[13px] text-fg outline-none placeholder:text-fg-secondary"
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" || !q.trim() || modalOpen()) return;
                    if (onCode?.(q.trim())) { setQ(""); return; }
                    if (searched?.[0]) { onProduct(searched[0]); setQ(""); }
                  }} />
                {q ? <button type="button" aria-label="Clear search" onClick={() => setQ("")} className="grid h-7 w-7 place-items-center rounded-full hover:bg-fg/8"><X className="h-4 w-4" /></button> : null}
              </label>
              {searchAction ? <span className="contents [&>button]:h-[var(--t-ctl)] [&>button]:min-h-0 [&>button]:rounded-[9px] [&>button]:px-3 [&>button]:text-[13px] [&>button_svg]:h-4 [&>button_svg]:w-4">{searchAction}</span> : null}
              <button type="button" onClick={onOpenItem} className="h-[var(--t-ctl)] shrink-0 whitespace-nowrap rounded-[9px] bg-teal-700 px-4 text-[13px] font-semibold text-white hover:bg-teal-800">+ Open item</button>
            </div>
          </div>
          <div ref={scrollRef} className="scrollbar-visible min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3" data-testid="item-grid">
            {searched ? (
              <section aria-label="Search results" className="flex flex-col gap-2">
                <h2 className="text-sm font-semibold text-fg">Search: {q.trim()}</h2>
                <div className="grid gap-[9px]" style={grid}>
                  {searched.map((p) => <Tile key={p.id} name={p.name} code={p.sku} price={priceFor(p, cart.order_type, null, branchId)} imageKey={p.image_key} tint={CATEGORY_TINTS[0]} sizes={p.variants?.length || undefined} currency={currency} showPrice={showPrices} showImage={showImages} onClick={() => { onProduct(p); setQ(""); }} />)}
                  {!searched.length ? <p className="col-span-full py-8 text-center text-fg-muted">No items match &ldquo;{q.trim()}&rdquo;.</p> : null}
                </div>
              </section>
            ) : sections.length ? sections.map((s) => (
              <section key={s.id} data-pos-section={s.id} aria-label={s.name} className="flex scroll-mt-2 flex-col gap-2">
                <h2 className="flex items-baseline gap-2 text-sm font-semibold text-fg">{s.name}<span className="text-[11px] font-normal text-fg-secondary">{count(s.products.length + s.deals.length)}</span></h2>
                <div className="grid gap-[9px]" style={grid}>
                  {s.deals.map((d) => <Tile key={`d-${d.id}`} name={d.name} price={d.price_minor} imageKey={d.image_key} tint={s.id === "fav" ? "bg-violet-100 text-violet-800" : s.tint} deal currency={currency} showPrice={showPrices} showImage={showImages} onClick={() => onDeal(d)} />)}
                  {s.products.map((p) => <Tile key={p.id} name={p.name} code={p.sku} price={priceFor(p, cart.order_type, null, branchId)} imageKey={p.image_key} tint={s.tint} sizes={p.variants?.length || undefined} currency={currency} showPrice={showPrices} showImage={showImages} onClick={() => onProduct(p)} />)}
                </div>
              </section>
            )) : <TillEmpty icon={UtensilsCrossed} title="No items on the menu yet" hint="Add products in the admin, under Products. They appear here after the next sync." />}
          </div>
        </main>
        )}
        {/* Cart */}
        <aside aria-label="Cart" className={cn("flex shrink-0 flex-col border-l border-border bg-high", middle && empty && "max-xl:hidden", leftPane === "orders" ? "w-[250px] xl:w-[296px]" : "w-[280px] xl:w-[296px]")}>
          <div className="flex shrink-0 items-center gap-2 px-3 pb-2 pt-3">
            <div className="min-w-0 flex-1 leading-tight">
              <h2 className="truncate text-[15px] font-bold text-fg">{ORDER_TYPE_LABELS[cart.order_type]} order {reopened ? <Badge variant="warning">reopened</Badge> : null}</h2>
              <div className="text-[11px] text-fg-secondary">{items} item{items === 1 ? "" : "s"} in cart{cart.table_code ? ` · Table ${cart.table_code}` : ""}</div>
            </div>
            {!empty && onClear ? <button type="button" aria-label="Clear the cart" title="Clear the cart (F1)" onClick={onClear} disabled={busy} className="grid h-[var(--t-step)] w-[var(--t-step)] shrink-0 place-items-center rounded-[7px] border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 disabled:opacity-50"><X className="h-4 w-4" /></button> : null}
          </div>
          <div className="flex shrink-0 flex-col gap-1.5 border-b border-border px-3 pb-2.5">
          {cart.customer ? (
            <div className="flex flex-col gap-1 rounded-[9px] border border-border bg-page p-2">
              <div className="flex items-center gap-2">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-blue-100 text-xs font-bold text-blue-800">{initials(cart.customer.name)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-bold">{cart.customer.name}</span>
                  <span className="block truncate text-[11px] text-fg-secondary">{cart.customer.phone ?? ""}</span>
                </span>
                {(cart.customer.balance_minor ?? 0) > 0 ? <SimplePill className="bg-red-100 text-xs text-red-800">Due {formatMoney(cart.customer.balance_minor ?? 0, currency)}</SimplePill> : null}
                <button type="button" aria-label="Remove customer" onClick={onClearCustomer} className="grid h-[var(--t-step)] w-[var(--t-step)] shrink-0 place-items-center rounded-[7px] border border-border bg-high hover:bg-muted"><X className="h-4 w-4" /></button>
              </div>
              {cart.customer.last_order_at ? <div className="text-[11px] text-fg-secondary">Last order {formatDate(cart.customer.last_order_at)}</div> : null}
            </div>
          ) : (
            <CustomerSearch compact simple onPick={onPickCustomer} onAddNew={onAddCustomer} />
          )}
          <div className="flex gap-1.5">
            <button type="button" onClick={onNotes} className={cn("h-[var(--t-btn)] flex-1 rounded-lg border text-xs font-semibold", cart.notes ? "border-primary bg-primary-soft text-primary-ink" : "border-border bg-high text-fg hover:bg-muted")}>Note</button>
            {cart.order_type === "dine_in" ? <button type="button" onClick={onTable} className={cn("h-[var(--t-btn)] flex-auto truncate rounded-lg px-1.5 text-xs font-semibold", cart.table_code ? "bg-blue-100 text-blue-900" : "border border-border bg-high text-fg hover:bg-muted")}>{cart.table_code ? `Table ${cart.table_code}` : "Table"}</button> : null}
            {onWaiter ? <button type="button" onClick={onWaiter} title="Waiter who took the order (F6)" className={cn("h-[var(--t-btn)] flex-[2] truncate rounded-lg px-2 text-xs font-semibold", cart.waiter_name ? "bg-blue-100 text-primary-ink" : waiterRequired ? "border border-dashed border-danger text-danger" : "border border-border bg-high text-fg hover:bg-muted")}>{cart.waiter_name ? `Waiter: ${cart.waiter_name}` : "Waiter (F6)"}</button> : null}
          </div>
          {cart.order_type === "delivery" && onAddress ? (
            <button type="button" onClick={onAddress} className={cn("h-[var(--t-btn)] rounded-lg border px-3 text-left text-xs font-semibold", cart.address_id || cart.address_text ? "border-primary bg-primary-soft text-primary-ink" : "border-dashed border-border text-fg-muted hover:bg-muted")}>
              <span className="block truncate">{cart.address_text || "Delivery address"}</span>
            </button>
          ) : null}
          </div>
          <ul className="scrollbar-visible flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 py-2.5">
            {empty ? <li className="flex flex-1"><TillEmpty icon={ShoppingCart} title="Cart is empty" hint={middle ? "Open Menu to start a new order, or press Add items to add to this order." : "Tap items to add them. F2 searches."} /></li> : null}
            {[...cart.lines].reverse().map((l) => (
              <li key={l.key} className="flex shrink-0 flex-col gap-1.5 rounded-[10px] border border-border px-2.5 py-2">
                <button type="button" onClick={() => onEditLine(l)} className="flex items-baseline justify-between gap-2 text-left">
                  <span className="min-w-0">
                    <span className="text-[13px] font-semibold leading-tight">{l.name}{l.sent ? <Badge className="ml-1.5 align-middle" variant="info">Sent</Badge> : null}</span>
                    {lineExtras(l).length ? <span className="block text-[11px] text-fg-secondary">{lineExtras(l).map((m) => m.name).join(", ")}</span> : null}
                    {l.notes ? <span className="mt-0.5 block rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-900">{l.notes}</span> : null}
                  </span>
                  <span className="shrink-0 text-[11px] text-fg-secondary tabular">{formatMoney(l.price_override_minor ?? l.unit_price_minor, currency)} × {l.quantity}</span>
                </button>
                <div className="flex items-center gap-1.5">
                  <button type="button" aria-label={`One less ${l.name}`} onClick={() => onQty(l.key, l.quantity - 1)} className="grid h-[var(--t-step)] w-[var(--t-step)] place-items-center rounded-[7px] bg-red-100 text-red-800 hover:bg-red-200"><Minus className="h-3.5 w-3.5" strokeWidth={3} /></button>
                  <span className="min-w-6 text-center text-[13px] font-bold tabular">{l.quantity}</span>
                  <button type="button" aria-label={`One more ${l.name}`} onClick={() => onQty(l.key, l.quantity + 1)} className="grid h-[var(--t-step)] w-[var(--t-step)] place-items-center rounded-[7px] bg-green-100 text-green-900 hover:bg-green-200"><Plus className="h-3.5 w-3.5" strokeWidth={3} /></button>
                  <button type="button" aria-label={`Note for ${l.name}`} onClick={() => onEditLine(l)} className="h-[var(--t-step)] rounded-[7px] bg-amber-100 px-2 text-[11px] font-semibold text-amber-900 hover:bg-amber-200">Note</button>
                  <span className="ml-auto text-[13px] font-bold tabular">{formatMoney(lineAmount(l), currency)}</span>
                </div>
              </li>
            ))}
          </ul>
          <div className="flex shrink-0 flex-col gap-1 border-t border-border px-3 pb-3 pt-2.5">
            {rows.map((r) => (
              <div key={r.key} className={cn("flex justify-between gap-2 text-xs text-fg-secondary", r.info && "text-[11px]")}><span className="truncate">{r.label}</span><span className="shrink-0 tabular">{r.amount_minor < 0 ? `-${formatMoney(-r.amount_minor, currency)}` : formatMoney(r.amount_minor, currency)}</span></div>
            ))}
            {paid ? <div className="flex justify-between text-xs text-fg-secondary"><span>Paid</span><span className="tabular">-{formatMoney(paid, currency)}</span></div> : null}
            <div className="flex items-baseline justify-between"><span className="text-[13px] font-semibold">{paid ? "Due" : "Total"}</span><span className="text-xl font-bold text-green-900 tabular dark:text-green-300">{formatMoney(paid ? due : t.total_minor, currency)}</span></div>
            {/* Pay places the order and opens the Quick Pay window; Place Order keeps it unpaid in Orders (30 Dec 2026).
                Both send it to the kitchen. A reopened order goes to the full payment page. */}
            {reopened ? (
              <button type="button" onClick={onPay} disabled={empty || busy} className="mt-1 h-[var(--t-pay)] rounded-[9px] bg-green-800 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-50">
                Save & Pay {formatMoney(paid ? due : t.total_minor, currency)} <span className="text-[11px] font-medium">F8</span>
              </button>
            ) : (
              <>
                <button type="button" onClick={onPayNow} disabled={empty || busy} title="Send it to the kitchen and take the payment now (F10)" className="mt-1 h-[var(--t-pay)] rounded-[9px] bg-green-800 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-50">
                  Pay {formatMoney(paid ? due : t.total_minor, currency)} <span className="text-[11px] font-medium">F10</span>
                </button>
                <div className="mt-1 grid grid-cols-[1.6fr_1fr] gap-2">
                  <button type="button" onClick={onPay} disabled={empty || busy} title="Send it to the kitchen and keep it unpaid in Orders (F8)" className="h-[var(--t-ctl)] rounded-[9px] bg-cta text-[13px] font-semibold text-white transition hover:brightness-110 disabled:opacity-50">
                    Place Order <span className="text-[11px] font-medium">F8</span>
                  </button>
                  <button type="button" onClick={onHold} disabled={empty || busy} title="Hold order (F4)" className="h-[var(--t-ctl)] rounded-[9px] border border-border-strong bg-high text-xs font-semibold text-fg hover:bg-muted disabled:opacity-50">Hold F4</button>
                </div>
              </>
            )}
          </div>
        </aside>
      </div>
      <TillBottomBar keys={[["F1", "New"], ["F2", "Search"], ["F3", "Customer"], ["F4", "Hold"], ["F6", "Waiter"], ["F7", "Orders"], ["F8", "Place Order"], ["F10", "Pay"]]}
        right={<span className="hidden lg:inline">{openCount} open · {formatMoney(unpaidMinor, currency)} unpaid</span>} />
      </div>
      {children}
    </div>
  );
});
