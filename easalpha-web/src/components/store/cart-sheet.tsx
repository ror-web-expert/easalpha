"use client";
import { useEffect, useId, useState, type CSSProperties } from "react";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, Check, Clock, MapPin, Minus, Plus, Trash2, ShoppingBag, Phone, MessageCircle, Bike, Store as StoreIcon, Wallet } from "lucide-react";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { Storefront, StorefrontOrder, StorefrontQuote } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { Button, Field, Input, Sheet, Spinner, Textarea } from "@/components/ui";
import { useStorefrontCart } from "@/store/storefront-cart";
import {
  canDeliver, checkoutProblems, count, deliveryEnabled, deliveryLine, fieldProblems, freeDelivery, isFinalStage, MAX_QUANTITY, pricedLines, pricedOrderType, stageLabel, subtotal, trackingSteps,
  unavailableKeys, type DeliverySettings, type StorefrontCartLine, type StorefrontOrderType,
} from "./cart-helpers";
import { DishImage } from "./dish-placeholder";
import { themeBand, themeInk } from "./storefront-helpers";
import { billRows } from "@/lib/bill";

// The guest's cart on the public storefront: a right-hand sheet with the lines, the checkout form and, once an order is
// placed, a live tracking view polled every 10 s until the order is done, rejected or cancelled. The sheet renders in a
// portal outside the storefront's <main>, so the theme colour is passed in and re-applied here as CSS variables.

export type CartSheetView = "cart" | "tracking";

interface ThemeProps { theme: string; onTheme: string }

function themeVars({ theme, onTheme }: ThemeProps): CSSProperties {
  return { ["--primary" as string]: theme, ["--primary-fg" as string]: onTheme, ["--primary-hover" as string]: theme };
}

/** A filled button in the storefront's theme colour (the Button "primary" variant is EasAlpha orange, which is not the store's brand). */
export function ThemeButton({ theme, onTheme, className, style, ...props }: ThemeProps & React.ComponentProps<typeof Button>) {
  return <Button {...props} className={cn("hover:brightness-110", className)} style={{ backgroundColor: theme, color: onTheme, ...style }} />;
}

/** The − qty + control shown on a menu row and in the cart once a line exists. */
export function QtyStepper({ quantity, onIncrement, onDecrement, theme, size = "md", label }: { quantity: number; onIncrement: () => void; onDecrement: () => void; theme: string; size?: "sm" | "md"; label?: string }) {
  const h = size === "sm" ? "h-8" : "h-9";
  const w = size === "sm" ? "w-8" : "w-9";
  const ink = themeInk(theme); // a light brand colour would vanish as icon colour on white
  return (
    <div className={cn("inline-flex items-center rounded-full border-2 bg-card", h)} style={{ borderColor: theme }} role="group" aria-label={label ? `${label} quantity` : "Quantity"}>
      <button type="button" onClick={onDecrement} aria-label={quantity === 1 ? "Remove" : "Decrease quantity"} className={cn("grid place-items-center rounded-full hover:bg-fg/8", h, w)} style={{ color: ink }}>
        {quantity === 1 ? <Trash2 className="h-4 w-4" /> : <Minus className="h-4 w-4" />}
      </button>
      <span className="min-w-6 text-center text-sm font-semibold tabular" aria-live="polite">{quantity}</span>
      <button type="button" onClick={onIncrement} disabled={quantity >= MAX_QUANTITY} aria-label="Increase quantity" className={cn("grid place-items-center rounded-full hover:bg-fg/8 disabled:opacity-40", h, w)} style={{ color: ink }}>
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}

/** The guest's last order, read again every 10 seconds until it is done, rejected or cancelled. */
function useLastOrder(slug: string, on = true) {
  const lastOrder = useStorefrontCart((s) => s.lastOrder);
  return useQuery({
    queryKey: ["storefront-order", slug, lastOrder?.id, lastOrder?.guest_token],
    queryFn: () => api<StorefrontOrder>(`/public/storefront/${encodeURIComponent(slug)}/orders/${encodeURIComponent(lastOrder!.id)}`, { auth: "none", query: { guest_token: lastOrder!.guest_token } }),
    enabled: on && !!lastOrder,
    retry: 1,
    refetchInterval: (query) => (isFinalStage(query.state.data?.stage) ? false : 10_000),
  });
}

/** The cart as the menu prices it now, for the order type chosen (29 Dec 2026 review: the server charges that price). */
function useCartLines(data: Storefront) {
  const orderType = pricedOrderType(useStorefrontCart((s) => s.order_type), deliveryEnabled(data.config.delivery as DeliverySettings | undefined));
  const lines = pricedLines(useStorefrontCart((s) => s.lines), data.products, orderType);
  return { lines, orderType, gone: unavailableKeys(lines, data.products, orderType) };
}

/** Sticky bottom bar: "N items · Rs total" with View cart, or where the last order stands with Track my order. */
export function CartBar({ slug, data, currency, theme, onTheme, onOpen, panel }: { slug: string; data: Storefront; currency: string; theme: string; onTheme: string; onOpen: (view: CartSheetView) => void; /** The cart already stands beside the menu (wide screens). */ panel?: boolean }) {
  const hydrated = useStorefrontCart((s) => s.hydrated);
  const { lines, orderType } = useCartLines(data);
  const lastOrder = useStorefrontCart((s) => s.lastOrder);
  const n = count(lines);
  const live = useLastOrder(slug, hydrated && !n);
  if (!hydrated || (n > 0 && panel)) return null;
  // An order delivered, rejected or cancelled is over: the bar used to say it was on its way through the kitchen for ever.
  if (!n && (!lastOrder || isFinalStage(live.data?.stage))) return null;
  const showPrices = data.config.pricing?.show_prices !== false;
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 sm:bottom-5 sm:px-4" style={themeVars({ theme, onTheme })}>
      <div className="mx-auto flex max-w-2xl items-center gap-3 border-t bg-card px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-8px_30px_-12px_rgb(0_0_0/0.25)] sm:rounded-2xl sm:border sm:px-5 sm:pb-3 sm:shadow-[0_24px_60px_-24px_rgb(0_0_0/0.45)]">
        {n ? (
          <>
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-bold text-heading">{n} item{n === 1 ? "" : "s"}{showPrices ? ` · ${formatMoney(subtotal(lines), currency)}` : ""}</div>
              <div className="truncate text-xs text-fg-secondary">{orderType === "delivery" ? "Delivery, see the full bill in the cart" : "Pickup from the restaurant"}</div>
            </div>
            <ThemeButton theme={theme} onTheme={onTheme} size="lg" onClick={() => onOpen("cart")}><ShoppingBag className="h-5 w-5" /> View cart</ThemeButton>
          </>
        ) : (
          <>
            <div className="min-w-0 flex-1 text-sm font-semibold">{live.data ? stageLabel(live.data.stage, live.data.order_type).title : "Your last order"}</div>
            <ThemeButton theme={theme} onTheme={onTheme} size="lg" onClick={() => onOpen("tracking")}>Track my order</ThemeButton>
          </>
        )}
      </div>
    </div>
  );
}

/** Beside the menu on wide screens: what is in the cart so far, delivery or pickup, and Checkout. */
export function CartPanel({ data, currency, theme, onTheme, onOpen, canOrder }: { data: Storefront; currency: string; theme: string; onTheme: string; onOpen: (view: CartSheetView) => void; canOrder: boolean }) {
  const cart = useStorefrontCart();
  const { lines, orderType, gone } = useCartLines(data);
  const delivery = (data.config.delivery ?? {}) as DeliverySettings;
  const showPrices = data.config.pricing?.show_prices !== false;
  const n = count(lines);
  return (
    <aside aria-label="Your order" className="sticky top-24 flex max-h-[calc(100dvh-7.5rem)] flex-col overflow-hidden rounded-3xl border bg-card shadow-[0_24px_60px_-40px_rgb(15_23_42/0.55)]" style={themeVars({ theme, onTheme })}>
      <div className="flex items-center gap-2.5 px-5 pb-3 pt-5">
        <h3 className="text-lg font-extrabold tracking-tight text-heading">Your order</h3>
        {n ? <span className="rounded-full px-2 py-0.5 text-xs font-bold tabular" style={{ backgroundColor: `${theme}1a`, color: themeInk(theme) }}>{n}</span> : null}
      </div>
      <div className="px-5 pb-3"><OrderTypeSwitch deliveryOn={deliveryEnabled(delivery)} theme={theme} onTheme={onTheme} eta={delivery.eta_minutes} /></div>
      {lines.length ? (
        <>
          <ul className="min-h-0 flex-1 divide-y overflow-y-auto px-5">
            {lines.map((l) => (
              <li key={l.key} className="py-3">
                <div className="flex justify-between gap-3 text-sm">
                  <span className="min-w-0 font-semibold leading-snug text-heading">{l.name}{l.variant_name ? <span className="font-normal text-fg-secondary"> · {l.variant_name}</span> : null}</span>
                  {showPrices ? <span className="shrink-0 font-semibold tabular">{formatMoney(l.unit_minor * l.quantity, currency)}</span> : null}
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  {gone.has(l.key) ? <button type="button" onClick={() => cart.remove(l.key)} className="text-xs font-semibold text-danger-ink underline">Not available, remove</button>
                    : <QtyStepper size="sm" theme={theme} quantity={l.quantity} label={`${l.name} in your order`} onIncrement={() => cart.increment(l.key)} onDecrement={() => cart.decrement(l.key)} />}
                </div>
              </li>
            ))}
          </ul>
          <div className="space-y-3 border-t px-5 py-4">
            <FreeDeliveryNote delivery={delivery} orderType={orderType} sub={subtotal(lines)} currency={currency} theme={theme} />
            {showPrices ? <div className="flex justify-between text-[15px] font-bold text-heading"><span>Subtotal</span><span className="tabular">{formatMoney(subtotal(lines), currency)}</span></div> : null}
            <ThemeButton theme={theme} onTheme={onTheme} size="lg" className="w-full" disabled={!canOrder} onClick={() => onOpen("cart")}>Go to checkout <ArrowRight className="h-4 w-4" /></ThemeButton>
          </div>
        </>
      ) : (
        <div className="flex flex-col items-center gap-2 px-6 pb-8 pt-4 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-full" style={{ backgroundColor: `${theme}14`, color: themeInk(theme) }}><ShoppingBag className="h-6 w-6" /></span>
          <p className="text-sm font-semibold text-heading">Your cart is empty</p>
          <p className="text-xs text-fg-secondary">Tap Add on a dish and it shows here.</p>
        </div>
      )}
    </aside>
  );
}

/** "Rs 300 more for free delivery", with how far along the cart is. */
function FreeDeliveryNote({ delivery, orderType, sub, currency, theme }: { delivery: DeliverySettings; orderType: StorefrontOrderType; sub: number; currency: string; theme: string }) {
  const free = freeDelivery(delivery, orderType, sub);
  if (!free) return null;
  return (
    <div className="rounded-xl px-3 py-2.5 text-xs font-medium" style={{ backgroundColor: `${theme}0f` }}>
      <p>{free.left_minor > 0 ? <>Add <b>{formatMoney(free.left_minor, currency)}</b> more for free delivery</> : "Your delivery is free"}</p>
      <div aria-hidden className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-fg/10"><div className="h-full rounded-full transition-[width]" style={{ width: `${free.pct}%`, backgroundColor: theme }} /></div>
    </div>
  );
}

/** Delivery or Pickup. The menu and the cart show the prices of the one chosen. */
export function OrderTypeSwitch({ deliveryOn, theme, onTheme, eta }: ThemeProps & { deliveryOn: boolean; eta?: unknown }) {
  const orderType = useStorefrontCart((s) => s.order_type);
  const setOrderType = useStorefrontCart((s) => s.setOrderType);
  const minutes = typeof eta === "number" && eta > 0 ? `About ${eta} min` : null;
  const option = (type: StorefrontOrderType, label: string, sub: string | null, icon: React.ReactNode) => {
    const active = orderType === type || (type === "takeaway" && !deliveryOn);
    return (
      <button type="button" role="radio" aria-checked={active} aria-label={label} onClick={() => setOrderType(type)} className={cn("flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-3 py-1.5 text-sm font-semibold transition", active ? "shadow-sm" : "text-fg-secondary hover:text-fg")} style={active ? { backgroundColor: theme, color: onTheme } : undefined}>
        {icon}<span className="text-left leading-tight">{label}{sub ? <span className="block text-[11px] font-medium opacity-80">{sub}</span> : null}</span>
      </button>
    );
  };
  return (
    <div className="flex gap-1 rounded-2xl bg-fg/6 p-1" role="radiogroup" aria-label="Order type">
      {deliveryOn ? option("delivery", "Delivery", minutes, <Bike className="h-4 w-4" />) : null}
      {option("takeaway", "Pickup", deliveryOn && minutes ? "Collect it" : null, <StoreIcon className="h-4 w-4" />)}
    </div>
  );
}

interface CartSheetProps extends ThemeProps {
  slug: string;
  data: Storefront;
  open: boolean;
  view: CartSheetView;
  onViewChange: (v: CartSheetView) => void;
  onClose: () => void;
  /** false while online ordering is off or the site is in maintenance: the cart shows but Place order is blocked. */
  canOrder: boolean;
  closedMessage: string;
}

export function CartSheet(props: CartSheetProps) {
  const { open, view, onClose, theme, onTheme } = props;
  const lastOrder = useStorefrontCart((s) => s.lastOrder);
  const showTracking = view === "tracking" && !!lastOrder;
  return (
    <Sheet open={open} onClose={onClose} title={showTracking ? "Your order" : "Your cart"} className="sm:max-w-md" icon={showTracking ? <Clock className="h-6 w-6" /> : <ShoppingBag className="h-6 w-6" />}
      style={{ ["--band" as string]: themeBand(theme), ["--cta" as string]: theme, ["--color-cta" as string]: theme }}>
      <div style={themeVars({ theme, onTheme })}>
        {showTracking ? <TrackingView {...props} /> : <CheckoutView {...props} />}
      </div>
    </Sheet>
  );
}

// ---- Cart + checkout ----

/** The value once it has stopped changing for `ms`. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => { const t = setTimeout(() => setSettled(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return settled;
}

/** The lines as both the quote and the order send them. */
const linesBody = (lines: StorefrontCartLine[]) => lines.map((l) => ({ product_id: l.product_id, variant_id: l.variant_id ?? undefined, quantity: l.quantity }));

function CheckoutView({ slug, data, theme, onTheme, onViewChange, canOrder, closedMessage, onClose }: CartSheetProps) {
  const cfg = data.config;
  const delivery = (cfg.delivery ?? {}) as DeliverySettings;
  const currency = data.business.currency;
  const showPrices = cfg.pricing?.show_prices !== false;
  const cart = useStorefrontCart();
  const fieldId = useId();
  const [tried, setTried] = useState(false);
  const deliveryOn = deliveryEnabled(delivery);
  // Delivery turned off in Website Config while a guest had it selected: fall back to pickup.
  const orderType = cart.order_type;
  const setOrderType = cart.setOrderType;
  useEffect(() => { if (!deliveryOn && orderType === "delivery") setOrderType("takeaway"); }, [deliveryOn, orderType, setOrderType]);

  // 29 Dec 2026 review: the cart was totalled at the menu's base price while the order is charged the price of its
  // order type, so a delivery guest saw Rs 450 and was charged Rs 500, and the delivery minimum was judged on the
  // wrong sum. The lines are priced for the chosen order type from the menu the page carries.
  const { lines, gone } = useCartLines(data);
  const sub = subtotal(lines);
  const problems = checkoutProblems({ lines, order_type: orderType, customer: cart.customer, delivery, currency });
  const fields = fieldProblems(orderType, cart.customer);
  const deliverable = orderType === "delivery" ? canDeliver(delivery, sub, currency) : { ok: true, reason: null };

  // The whole bill, from the server, before the guest orders (31 Dec 2026 review): the page knew only the subtotal, so
  // the delivery charge and the tax came as a surprise. The address typed so far picks the delivery zone.
  const place_to = orderType === "delivery" ? { address: cart.customer.address.trim(), area: cart.customer.area.trim(), city: cart.customer.city.trim() } : {};
  const wanted = JSON.stringify({ lines: linesBody(lines), order_type: orderType, customer: place_to });
  const asked = useSettled(wanted, 400);
  const quote = useQuery({
    queryKey: ["storefront-quote", slug, asked],
    queryFn: () => api<StorefrontQuote>(`/public/storefront/${encodeURIComponent(slug)}/quote`, { method: "POST", auth: "none", body: JSON.parse(asked) }),
    enabled: canOrder && showPrices && lines.length > 0 && gone.size === 0,
    retry: 1, staleTime: 30_000, placeholderData: keepPreviousData,
  });
  const bill = gone.size === 0 && !quote.isError ? quote.data : undefined;
  const fresh = !!bill && !quote.isFetching && asked === wanted;
  // The server's own refusal of the cart (a dish that is no longer sold) is said; no connection just leaves the bill out.
  const refusal = quote.error instanceof ApiError && !quote.error.isNetwork && quote.error.status < 500 && quote.error.status !== 429 ? quote.error.message : null;

  const place = useMutation({
    mutationFn: () => {
      const body = {
        lines: linesBody(cart.lines),
        order_type: orderType,
        customer: {
          name: cart.customer.name.trim(), phone: cart.customer.phone.trim(),
          ...(orderType === "delivery" ? { address: cart.customer.address.trim(), area: cart.customer.area.trim() || undefined, city: cart.customer.city.trim() || undefined } : {}),
        },
        notes: cart.notes.trim() || undefined,
      };
      return api<StorefrontOrder>(`/public/storefront/${encodeURIComponent(slug)}/orders`, { method: "POST", auth: "none", body: { ...body, client_id: cart.submitKey(JSON.stringify(body)) } });
    },
    onSuccess: (o) => {
      cart.setLastOrder({ id: o.id, guest_token: o.guest_token });
      cart.clear();
      cart.setNotes("");
      onViewChange("tracking");
    },
  });
  const blocked = !canOrder || !deliverable.ok || gone.size > 0;
  const submit = () => {
    if (blocked || place.isPending) return;
    setTried(true);
    const first = (["name", "phone", "address"] as const).find((f) => fields[f]);
    if (first) { document.getElementById(`${fieldId}-${first}`)?.focus(); return; }
    if (!problems.length) place.mutate();
  };

  if (!cart.lines.length) {
    return (
      <div className="flex flex-col items-center gap-3 py-14 text-center">
        <span className="grid h-20 w-20 place-items-center rounded-full" style={{ backgroundColor: `${theme}14`, color: themeInk(theme) }}><ShoppingBag className="h-9 w-9" /></span>
        <p className="mt-1 text-lg font-bold text-heading">Your cart is empty</p>
        <p className="text-sm text-fg-secondary">Add something from the menu to get started.</p>
        <ThemeButton theme={theme} onTheme={onTheme} size="lg" onClick={onClose}>Back to the menu</ThemeButton>
        {cart.lastOrder ? <Button variant="link" onClick={() => onViewChange("tracking")}>Track my last order</Button> : null}
      </div>
    );
  }

  const heading = "text-base font-bold text-heading";
  const problem = (f: "name" | "phone" | "address") => (tried ? fields[f] : undefined);
  return (
    <form noValidate className="space-y-6" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <OrderTypeSwitch deliveryOn={deliveryOn} theme={theme} onTheme={onTheme} eta={delivery.eta_minutes} />
      <div className="!mt-3 space-y-2 text-xs text-fg-secondary">
        {orderType === "delivery" && deliveryOn ? <p>{deliveryLine(delivery, currency)}.</p> : null}
        {orderType === "takeaway" ? <p className="flex gap-1.5"><MapPin className="mt-px h-3.5 w-3.5 shrink-0" /> Collect your order from {data.branch?.name ? `the ${data.branch.name} branch` : "the restaurant"}{data.branch?.address ? ` at ${data.branch.address}` : ""}.</p> : null}
        <FreeDeliveryNote delivery={delivery} orderType={orderType} sub={sub} currency={currency} theme={theme} />
        {!deliverable.ok && deliverable.reason ? <p className="rounded-xl bg-warning-soft px-3 py-2 text-warning-ink">{deliverable.reason}</p> : null}
      </div>

      <section aria-label="Items">
        <div className="flex items-baseline justify-between"><h3 className={heading}>Items</h3><button type="button" onClick={onClose} className="text-sm font-semibold underline-offset-4 hover:underline" style={{ color: themeInk(theme) }}>Add more</button></div>
        <ul className="mt-2 divide-y rounded-2xl border bg-card">
          {lines.map((l) => {
            const image = data.products.find((p) => p.id === l.product_id)?.image_key;
            const off = gone.has(l.key);
            return (
              <li key={l.key} className="flex items-center gap-3 p-3">
                <DishImage src={image} color={theme} className={cn("h-16 w-16 rounded-xl", off && "opacity-40")} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold leading-snug text-heading">{l.name}{l.variant_name ? <span className="font-normal text-fg-secondary"> · {l.variant_name}</span> : null}</div>
                  {off ? <div className="mt-0.5 text-xs font-medium text-danger-ink">Not available now</div> : showPrices ? <div className="mt-0.5 text-xs text-fg-secondary tabular">{formatMoney(l.unit_minor, currency)} each</div> : null}
                  <div className="mt-2 flex items-center justify-between gap-2">
                    {off ? <button type="button" onClick={() => cart.remove(l.key)} className="text-xs font-semibold text-danger-ink underline">Remove</button>
                      : <QtyStepper size="sm" theme={theme} quantity={l.quantity} label={l.name} onIncrement={() => cart.increment(l.key)} onDecrement={() => cart.decrement(l.key)} />}
                    {showPrices && !off ? <div className="text-sm font-bold tabular text-heading">{formatMoney(l.unit_minor * l.quantity, currency)}</div> : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-label="Your details" className="space-y-3">
        <h3 className={heading}>{orderType === "delivery" ? "Deliver to" : "Your details"}</h3>
        <Field label="Your name" error={problem("name")}><Input id={`${fieldId}-name`} value={cart.customer.name} onChange={(e) => cart.setCustomer({ name: e.target.value })} autoComplete="name" placeholder="Full name" required /></Field>
        <Field label="Phone" error={problem("phone")} hint="The restaurant calls this number about your order"><Input id={`${fieldId}-phone`} type="tel" inputMode="tel" value={cart.customer.phone} onChange={(e) => cart.setCustomer({ phone: e.target.value })} autoComplete="tel" placeholder="+92 3xx xxxxxxx" required /></Field>
        {orderType === "delivery" ? (
          <>
            <Field label="Delivery address" error={problem("address")}><Textarea id={`${fieldId}-address`} className="min-h-16" value={cart.customer.address} onChange={(e) => cart.setCustomer({ address: e.target.value })} autoComplete="street-address" placeholder="House, street, landmark" required /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Area"><Input value={cart.customer.area} onChange={(e) => cart.setCustomer({ area: e.target.value })} placeholder="Gulberg" /></Field>
              <Field label="City"><Input value={cart.customer.city} onChange={(e) => cart.setCustomer({ city: e.target.value })} autoComplete="address-level2" placeholder="Lahore" /></Field>
            </div>
          </>
        ) : null}
        <Field label="Note for the restaurant (optional)"><Textarea className="min-h-16" value={cart.notes} onChange={(e) => cart.setNotes(e.target.value)} placeholder="Less spicy, no onions, ring the bell" maxLength={500} /></Field>
      </section>

      {showPrices ? (
        <section aria-label="Bill">
          <h3 className={heading}>Bill</h3>
          <dl className={cn("mt-2 space-y-1.5 rounded-2xl border bg-card px-4 py-3 text-sm transition-opacity", bill && !fresh && "opacity-60")} aria-busy={quote.isFetching}>
            {bill ? billRows({ ...bill, delivery_label: "Delivery charge" }, currency).map((r) => (
              <div key={r.key} className={cn("flex justify-between", r.info && "text-xs")}><dt className="text-fg-secondary">{r.label}</dt><dd className="tabular">{r.amount_minor < 0 ? `-${formatMoney(-r.amount_minor, currency)}` : formatMoney(r.amount_minor, currency)}</dd></div>
            )) : <div className="flex justify-between"><dt className="text-fg-secondary">Subtotal</dt><dd className="tabular">{formatMoney(sub, currency)}</dd></div>}
            {bill && orderType === "delivery" && !bill.delivery_charge_minor ? <div className="flex justify-between"><dt className="text-fg-secondary">Delivery charge</dt><dd className="tabular">Free</dd></div> : null}
            {bill ? <div className="flex justify-between border-t pt-2 text-base font-bold text-heading"><dt>Total</dt><dd className="tabular">{formatMoney(bill.total_minor, currency)}</dd></div>
              : quote.isError || !canOrder || gone.size ? <p className="text-xs text-fg-muted">Any delivery charge and tax are added by the restaurant.</p> : <p className="text-xs text-fg-muted">Working out the total</p>}
          </dl>
          <p className="mt-2 flex items-center gap-1.5 text-xs text-fg-secondary"><Wallet className="h-3.5 w-3.5" /> {orderType === "delivery" ? "Pay when your order arrives." : "Pay when you collect your order."}</p>
        </section>
      ) : null}

      <div className="sticky -bottom-4 -mx-6 -mb-4 space-y-2 border-t bg-card px-6 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
        {!canOrder ? <p className="rounded-xl bg-muted px-3 py-2 text-sm text-fg-secondary">{closedMessage}</p> : null}
        {gone.size ? <p role="alert" className="flex gap-2 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger-ink"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Remove what is not available to continue.</p> : null}
        {place.error || refusal ? <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger-ink">{place.error ? errorMessage(place.error) : refusal}</p> : null}
        <ThemeButton type="submit" theme={theme} onTheme={onTheme} size="lg" className="w-full" disabled={blocked || place.isPending} loading={place.isPending}>
          {place.isPending ? "Placing your order" : showPrices && fresh ? `Place order · ${formatMoney(bill.total_minor, currency)}` : "Place order"}
        </ThemeButton>
      </div>
    </form>
  );
}

// ---- Tracking ----

function TrackingView({ slug, data, theme, onTheme, onClose }: CartSheetProps) {
  const setLastOrder = useStorefrontCart((s) => s.setLastOrder);
  const q = useLastOrder(slug);
  const order = q.data;
  const phone = (typeof data.config.contact?.phone === "string" && data.config.contact.phone) || data.business.phone || "";
  const waNumber = (typeof data.config.whatsapp?.number === "string" && data.config.whatsapp.number) || (typeof data.config.contact?.whatsapp === "string" && data.config.contact.whatsapp) || data.business.phone || "";
  const waHref = waNumber ? `https://wa.me/${waNumber.replace(/[^0-9]/g, "")}` : null;

  const orderAgain = () => {
    if (order && isFinalStage(order.stage)) setLastOrder(null);
    onClose();
    if (typeof document !== "undefined") document.getElementById("menu")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (q.isLoading) return <div className="flex items-center justify-center gap-2 py-16 text-sm text-fg-muted"><Spinner /> Finding your order</div>;
  if (q.error || !order) {
    return (
      <div className="space-y-4 py-6 text-center">
        <p className="text-base font-medium">We could not find that order</p>
        <p className="text-sm text-fg-secondary">{q.error ? errorMessage(q.error) : "The link may have expired."}{phone ? ` Call the restaurant on ${phone} if you need help.` : ""}</p>
        <div className="flex justify-center gap-2"><Button variant="secondary" onClick={() => q.refetch()}>Try again</Button><ThemeButton theme={theme} onTheme={onTheme} onClick={() => { setLastOrder(null); onClose(); }}>Back to the menu</ThemeButton></div>
      </div>
    );
  }

  const label = stageLabel(order.stage, order.order_type); // the ETA is shown once, in the pill below
  const steps = trackingSteps(order.order_type);
  const failed = label.tone === "failed";
  const final = isFinalStage(order.stage);
  const orderNo = order.label && order.label !== "draft" ? order.label : null;
  return (
    <div className="space-y-5 pb-4">
      <div className={cn("rounded-2xl px-4 py-4", failed ? "bg-danger-soft text-danger-ink" : "")} style={failed ? undefined : { backgroundColor: `${theme}14` }}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-xs uppercase tracking-[0.6px] text-fg-secondary">{orderNo ? `Order ${orderNo.startsWith("#") ? orderNo : `#${orderNo}`}` : order.order_type === "delivery" ? "Delivery order" : "Pickup order"}</div>
            <h3 className={cn("mt-0.5 text-xl font-bold", failed ? "text-danger-ink" : "")}>{label.title}</h3>
          </div>
          {!final ? <Spinner className="mt-1" /> : label.tone === "done" ? <span className="grid h-8 w-8 place-items-center rounded-full" style={{ backgroundColor: theme, color: onTheme }}><Check className="h-5 w-5" /></span> : null}
        </div>
        <p className={cn("mt-1 text-sm", failed ? "text-danger-ink" : "text-fg-secondary")}>{label.text}</p>
        {!final && order.order_type === "delivery" && order.eta_minutes ? <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-card px-3 py-1 text-xs font-medium"><Bike className="h-3.5 w-3.5" /> Estimated delivery in about {order.eta_minutes} minutes</p> : null}
        {failed ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {phone ? <a href={`tel:${phone}`} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-danger px-4 text-sm font-medium text-danger-fg"><Phone className="h-4 w-4" /> Call {phone}</a> : null}
            {waHref ? <a href={waHref} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-danger px-4 text-sm font-medium text-danger-ink"><MessageCircle className="h-4 w-4" /> WhatsApp</a> : null}
          </div>
        ) : null}
      </div>

      {!failed ? (
        <ol className="space-y-0" aria-label="Order progress">
          {steps.map((s, i) => {
            const n = i + 1;
            const done = n < label.step || (n === label.step && label.tone === "done");
            const current = n === label.step && label.tone !== "done";
            return (
              <li key={s} className="flex items-stretch gap-3">
                <div className="flex flex-col items-center">
                  <span className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 text-xs font-semibold", done || current ? "" : "border-border text-fg-muted")} style={done ? { backgroundColor: theme, borderColor: theme, color: onTheme } : current ? { borderColor: theme, color: theme } : undefined}>
                    {done ? <Check className="h-4 w-4" /> : n}
                  </span>
                  {i < steps.length - 1 ? <span className="my-1 w-0.5 flex-1 rounded" style={{ backgroundColor: done ? theme : "var(--border)" , minHeight: 16 }} /> : null}
                </div>
                <div className={cn("pb-4 pt-1 text-sm", current ? "font-semibold" : done ? "" : "text-fg-muted")}>{s}{current && !final ? <span className="ml-2 text-xs font-normal text-fg-secondary">now</span> : null}</div>
              </li>
            );
          })}
        </ol>
      ) : null}

      <div className="rounded-2xl border bg-card">
        <ul className="divide-y">
          {order.items.map((it, i) => (
            <li key={i} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"><span><span className="tabular text-fg-secondary">{Number(it.quantity)} ×</span> {it.name}</span><span className="tabular">{formatMoney(it.line_subtotal_minor ?? it.line_total_minor, order.currency)}</span></li>
          ))}
        </ul>
        <dl className="space-y-1 border-t px-4 py-3 text-sm">
          {/* The shared bill block (lib/bill.ts): the lines add up to the Subtotal and these rows add up to the Total. */}
          {billRows({ ...order, delivery_label: "Delivery charge" }, order.currency).map((r) => (
            <div key={r.key} className={cn("flex justify-between", r.info && "text-xs")}><dt className="text-fg-secondary">{r.label}</dt><dd className="tabular">{r.amount_minor < 0 ? `-${formatMoney(-r.amount_minor, order.currency)}` : formatMoney(r.amount_minor, order.currency)}</dd></div>
          ))}
          {order.order_type === "delivery" && !order.delivery_charge_minor ? <div className="flex justify-between"><dt className="text-fg-secondary">Delivery charge</dt><dd className="tabular">Free</dd></div> : null}
          <div className="flex justify-between pt-1 text-base font-semibold"><dt>Total</dt><dd className="tabular">{formatMoney(order.total_minor, order.currency)}</dd></div>
        </dl>
      </div>

      {order.order_type === "delivery" && order.customer.address ? (
        <div className="text-sm"><div className="text-xs font-medium tracking-[0.4px] text-fg-secondary">Delivering to</div><div className="mt-0.5">{order.customer.name ? `${order.customer.name} · ` : ""}{order.customer.address}</div></div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <ThemeButton theme={theme} onTheme={onTheme} size="lg" className="flex-1" onClick={orderAgain}>Order again</ThemeButton>
        {phone && !failed ? <a href={`tel:${phone}`} className="inline-flex h-12 items-center gap-2 rounded-full border border-border-strong px-5 text-sm font-medium hover:bg-fg/8"><Phone className="h-4 w-4" /> Call</a> : null}
      </div>
      {!final ? <p className="flex items-center gap-1.5 text-xs text-fg-secondary"><Wallet className="h-3.5 w-3.5" /> {order.order_type === "delivery" ? "Pay when your order arrives." : "Pay when you collect your order."}</p> : null}
      {!final ? <p className="text-xs text-fg-muted">Keep this page open to follow your order. It refreshes every 10 seconds.</p> : null}
    </div>
  );
}
