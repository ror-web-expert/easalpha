// Local pricing for the till, mirroring easalpha-api app/services/orders/pricing.rb and Product#price_for.
import type { BusinessSettings, Catalog, DiscountType, Product, TaxRate, Variant } from "@/lib/types";
import { dealChoicesInput, dealChoicesKey, type DealChoice } from "./deal-choices";

export interface CartModifier { modifier_id: string; name: string; price_minor: number; quantity: number }
export interface CartLine {
  key: string;
  id?: string;
  product_id?: string;
  variant_id?: string | null;
  deal_id?: string;
  /** A deal's chosen options, one per choice group (lib/deal-choices): sent with the line, shown under its name. */
  deal_choices?: DealChoice[];
  /** What is inside a saved deal line, for the order detail ("6 × Wings"). */
  deal_contents?: string[];
  name: string;
  unit_price_minor: number;
  quantity: number;
  notes?: string | null;
  modifiers: CartModifier[];
  open_item?: { name: string; price_minor: number };
  price_override_minor?: number | null;
  tax_rate: number;
  tax_inclusive: boolean;
  station_id?: string | null;
  status?: string;
  sent?: boolean;
  /** When the kitchen got the line (the server's sent_at): the Added column of the simple Orders screen. */
  sent_at?: string | null;
  /** How much of the line the kitchen has (its quantity when it was sent): a raised quantity's add-on slip prints only the extra. */
  sent_quantity?: number | null;
  /**
   * The line this one replaced when the cashier gave it another size, deal or extras (sameServerItem): set back to that
   * item, it takes that line's place again, rather than the server cancelling it and the kitchen making it twice.
   */
  replaced?: Omit<CartLine, "replaced"> | null;
  /** SPEC: the discount set on the product itself (% or Rs), snapshotted onto the line so offline totals match the server. */
  discount_value?: number | string | null;
  discount_type?: DiscountType | null;
  /**
   * A price-embedded scale label on a product sold by weight (paisa): the line charges exactly this, and its quantity
   * is the weight it buys at the unit price (labelWeight), as Orders::Builder records it. A new quantity from the
   * cashier or a price override turns it into an ordinary line priced by weight (editLine).
   */
  label_price_minor?: number | null;
}

export interface LineTotals { modifiers_minor: number; line_subtotal_minor: number; line_discount_minor: number; line_tax_minor: number; line_total_minor: number }
/** rounding_minor is all the rounding in the total (the whole-rupee rounding plus any cash rounding), so subtotal -
 *  discount + charges + exclusive tax + tip + rounding is exactly the total; cash_rounding_minor is the cash part. */
export interface Totals { subtotal_minor: number; discount_minor: number; service_charge_minor: number; tax_minor: number; rounding_minor: number; tip_minor: number; total_minor: number; service_charge_percent: number; delivery_charge_minor: number; tax_inclusive_minor?: number; cash_rounding_minor?: number }

/** Nearest step, halves up (Rs 1,391.50 to Rs 1,392), exactly as Orders::Rounding.round on the server. */
export function roundToStep(amount_minor: number, step_minor: number): number {
  if (!step_minor || step_minor <= 1) return amount_minor;
  return Math.floor((amount_minor + step_minor / 2) / step_minor) * step_minor;
}

/** The step every order total is rounded to, sent by the server with the till's settings (100 = whole rupees, the
 *  default for PKR; 0 = none). A catalog cached before the setting existed rounds nothing, and the payment check moves
 *  a gap under Rs 1 to the server's figure. */
export function totalRoundingStep(settings: BusinessSettings | Record<string, unknown> | undefined | null): number {
  const v = Number((settings as Record<string, unknown> | undefined | null)?.["total_rounding_minor"] ?? 0);
  return Number.isFinite(v) && v > 1 ? Math.round(v) : 0;
}

/** What a cart or bill line shows: unit price (with modifiers) times quantity, before discounts and tax, so the lines
 *  always add up to the subtotal. Discounts and exclusive tax are their own summary lines. */
export function lineAmount(line: CartLine): number {
  return lineTotals(line).line_subtotal_minor;
}

export function effectiveUnit(line: CartLine) {
  return line.price_override_minor !== null && line.price_override_minor !== undefined ? line.price_override_minor : line.unit_price_minor;
}

/**
 * The weight a price label stands for at a unit price (the price of one kg): label / unit to 3 decimals, halves up, in
 * whole numbers so it is exactly Orders::Builder.label_weight on the server. 0 when either is not positive.
 */
export function labelWeight(label_minor: number, unit_minor: number): number {
  const label = Math.round(label_minor);
  const unit = Math.round(unit_minor);
  if (!(label > 0) || !(unit > 0)) return 0;
  const num = 2000 * label + unit;
  const den = 2 * unit;
  return (num - (num % den)) / den / 1000;
}

/** What a scale-label line charges for its product, or null when the line is priced by unit price times quantity. */
export function labelPrice(line: Pick<CartLine, "label_price_minor" | "price_override_minor" | "open_item" | "deal_id">): number | null {
  const v = Number(line.label_price_minor);
  if (line.label_price_minor == null || !(v > 0) || line.open_item || line.deal_id) return null;
  return line.price_override_minor != null ? null : Math.round(v);
}

/** The line at a scale label's price: its quantity becomes the weight that price buys at the line's unit price. */
export function withLabel<T extends Pick<CartLine, "unit_price_minor" | "quantity" | "label_price_minor">>(line: T, label_minor: number): T {
  const weight = labelWeight(label_minor, line.unit_price_minor);
  return weight > 0 ? { ...line, label_price_minor: Math.round(label_minor), quantity: weight } : line;
}

/**
 * A cart line after an edit, under the scale-label rule: a label's price holds for the weight it buys. A quantity the
 * cashier changed, or a price override, makes it an ordinary line priced by weight; a new unit price (another size,
 * another order type) keeps the price and works the weight out again, as the server does.
 */
export function editLine(prev: CartLine, patch: Partial<CartLine>): CartLine {
  const next = { ...prev, ...patch };
  if (next.label_price_minor == null) return next;
  if (labelPrice(next) === null) return { ...next, label_price_minor: null };
  const relabelled = "label_price_minor" in patch;
  if (!relabelled && patch.quantity !== undefined && patch.quantity !== prev.quantity) return { ...next, label_price_minor: null };
  return withLabel(next, next.label_price_minor);
}

/** Discount fields to copy from a product onto a cart line. */
export function productDiscountFields(p: Pick<Product, "discount_value" | "discount_type"> | null | undefined): Pick<CartLine, "discount_value" | "discount_type"> {
  if (!p || p.discount_value == null || !(Number(p.discount_value) > 0)) return { discount_value: null, discount_type: null };
  return { discount_value: p.discount_value, discount_type: p.discount_type ?? "percent" };
}

/**
 * Product discount exactly as Product#discount_minor_for on the server:
 * percent -> round(line_subtotal * value / 100); amount -> round(value * 100 * quantity); capped at the line subtotal;
 * zero when the value is not positive or the price was overridden (Orders::Pricing skips overridden lines).
 */
export function lineDiscount(line: Pick<CartLine, "discount_value" | "discount_type" | "price_override_minor" | "quantity">, line_subtotal_minor: number): number {
  if (line.price_override_minor !== null && line.price_override_minor !== undefined) return 0;
  const value = Number(line.discount_value ?? 0);
  if (!Number.isFinite(value) || value <= 0) return 0;
  const amount = line.discount_type === "amount" ? Math.round(value * 100 * line.quantity) : Math.round((line_subtotal_minor * value) / 100);
  return Math.max(0, Math.min(amount, line_subtotal_minor));
}

function taxOn(base: number, rate: number, inclusive: boolean) {
  const r = (rate || 0) / 100;
  if (inclusive) return { tax: r === 0 ? 0 : Math.round(base - base / (1 + r)), total: base };
  const tax = Math.round(base * r);
  return { tax, total: base + tax };
}

export function lineTotals(line: CartLine): LineTotals {
  const modifiers_minor = Math.round(line.modifiers.reduce((s, m) => s + m.price_minor * (m.quantity || 1), 0));
  // A scale label charges its printed price exactly (the quantity is only the weight it buys), plus any modifiers.
  const label = labelPrice(line);
  const line_subtotal_minor = label !== null ? label + Math.round(modifiers_minor * line.quantity) : Math.round((effectiveUnit(line) + modifiers_minor) * line.quantity);
  const line_discount_minor = lineDiscount(line, line_subtotal_minor);
  const { tax, total } = taxOn(line_subtotal_minor - line_discount_minor, line.tax_rate, line.tax_inclusive);
  return { modifiers_minor, line_subtotal_minor, line_discount_minor, line_tax_minor: tax, line_total_minor: total };
}

export function serviceChargeFor(orderType: string, settings: BusinessSettings | undefined): number {
  const types = (settings?.service_charge_order_types as string[] | undefined) ?? ["dine_in"];
  return types.includes(orderType) ? Number(settings?.service_charge_percent ?? 0) : 0;
}

/** One key of the till settings object (business settings merged with the settings store), e.g. "catalog.display.columns". */
export function settingValue<T>(settings: BusinessSettings | Record<string, unknown> | undefined | null, key: string, fallback: T): T {
  const v = settings?.[key];
  return v === undefined || v === null || v === "" ? fallback : (v as T);
}

/** SPEC "Display Settings": how the POS tile grid draws. Columns are clamped to 3-8; tiles are small (text first,
 *  more on the screen) unless the owner picks large (a big picture on each). */
export function displaySettings(settings: BusinessSettings | undefined | null) {
  const cols = Number(settingValue(settings, "catalog.display.columns", 4));
  return {
    images: settingValue<boolean>(settings, "catalog.display.images", true) !== false,
    columns: Number.isFinite(cols) ? Math.min(8, Math.max(3, Math.round(cols))) : 4,
    showPrices: settingValue<boolean>(settings, "catalog.display.show_prices", true) !== false,
    tileSize: (settingValue<unknown>(settings, "catalog.display.tile_size", "small") === "large" ? "large" : "small") as "small" | "large",
  };
}

/** The simple till's tiles a row (pos.simple_mode.columns, 7 unless changed): a most, since a tile never gets narrower than 104 px. */
export function simpleColumns(settings: BusinessSettings | undefined | null): string {
  const n = Number(settingValue(settings, "pos.simple_mode.columns", 7));
  const cols = Number.isFinite(n) ? Math.min(8, Math.max(3, Math.round(n))) : 7;
  return `repeat(auto-fill, minmax(max(104px, calc((100% - ${cols - 1} * 9px) / ${cols})), 1fr))`;
}

/**
 * Each line's totals with the order-level discount (loyalty points, a voucher, a manual discount) shared out after the
 * product discounts, in proportion to what is left of each line's subtotal, as the server does, so tax is on the
 * discounted amount. The receipt's "Tax 16% on" base comes from these too.
 */
export function allocatedLineTotals(lines: CartLine[], order_discount_minor = 0): LineTotals[] {
  const lt = lines.map(lineTotals);
  const pool_minor = lt.reduce((s, t) => s + t.line_subtotal_minor - t.line_discount_minor, 0);
  const discount = Math.max(0, Math.min(order_discount_minor, pool_minor));
  if (!(discount > 0 && pool_minor > 0)) return lt;
  const bases = lt.map((t) => Math.max(0, t.line_subtotal_minor - t.line_discount_minor));
  const shares = bases.map((b) => (discount * b) / pool_minor);
  const alloc = shares.map(Math.floor);
  let rem = discount - alloc.reduce((s, v) => s + v, 0);
  shares.map((s, i) => [s - alloc[i], i] as const).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (rem > 0 && bases[i] > 0) { alloc[i] += 1; rem -= 1; } });
  return lt.map((t, i) => {
    const line_discount_minor = t.line_discount_minor + alloc[i];
    const { tax, total } = taxOn(t.line_subtotal_minor - line_discount_minor, lines[i].tax_rate, lines[i].tax_inclusive);
    return { ...t, line_discount_minor, line_tax_minor: tax, line_total_minor: total };
  });
}

export function computeTotals(lines: CartLine[], opts: { orderType: string; settings?: BusinessSettings; tip_minor?: number; rounding_minor?: number; staffMeal?: boolean; discount_minor?: number; delivery_charge_minor?: number }): Totals {
  const active = lines.filter((l) => l.status !== "cancelled");
  const lt = allocatedLineTotals(active, opts.discount_minor ?? 0);
  // The subtotal is the sum of the line amounts the cart shows (lineAmount), never anything else.
  const subtotal_minor = lt.reduce((s, t) => s + t.line_subtotal_minor, 0);
  const discount_minor = lt.reduce((s, t) => s + t.line_discount_minor, 0);
  const service_charge_percent = serviceChargeFor(opts.orderType, opts.settings);
  const service_charge_minor = Math.round(((subtotal_minor - discount_minor) * service_charge_percent) / 100);
  const tax_minor = lt.reduce((s, t) => s + t.line_tax_minor, 0);
  const tax_inclusive_minor = lt.reduce((s, t, i) => s + (active[i].tax_inclusive ? t.line_tax_minor : 0), 0);
  const rounding_minor = opts.rounding_minor ?? 0;
  const tip_minor = opts.tip_minor ?? 0;
  const delivery_charge_minor = Math.max(0, opts.delivery_charge_minor ?? 0);
  let total_minor = lt.reduce((s, t) => s + t.line_total_minor, 0) + service_charge_minor + delivery_charge_minor + rounding_minor + tip_minor;
  if (opts.staffMeal) total_minor = 0;
  return { subtotal_minor, discount_minor, service_charge_minor, tax_minor, tax_inclusive_minor, rounding_minor, cash_rounding_minor: rounding_minor, tip_minor, total_minor, service_charge_percent, delivery_charge_minor };
}

/** Cash rounding as the server does it: nearest step (settings.cash_rounding in rupees). Returns the rounding adjustment in minor units. */
export function cashRounding(total_minor: number, settings?: BusinessSettings): number {
  const step = Number(settings?.cash_rounding ?? 0) * 100;
  if (!step) return 0;
  const rounded = Math.floor((total_minor + step / 2) / step) * step;
  return rounded - total_minor;
}

export function priceFor(product: Product, orderType: string, variant?: Variant | null, branchId?: string | null): number {
  const candidates = (product.prices ?? []).filter((p) => (p.variant_id ?? null) === (variant?.id ?? null) && p.order_type === orderType);
  const row = candidates.find((p) => p.branch_id === branchId) ?? candidates.find((p) => !p.branch_id);
  if (row) return row.price_minor;
  return variant ? variant.price_minor : product.base_price_minor;
}

/** Settings, Charges & Tax, Tax: off means no tax on any new line (the server prices it the same, TaxRate.for_sale). */
export function taxEnabled(settings: BusinessSettings | Record<string, unknown> | undefined | null): boolean {
  const v = settingValue<unknown>(settings, "tax.enabled", true);
  return v !== false && v !== "false";
}

export function taxFor(product: Product | null, catalog: Catalog | null): { rate: number; inclusive: boolean } {
  if (!taxEnabled(catalog?.business.settings)) return { rate: 0, inclusive: false };
  // Only active rates are charged: a sync can bring an inactive one into the cache, and the product then falls back to the default.
  const rates: TaxRate[] = (catalog?.tax_rates ?? []).filter((r) => r.active !== false);
  const t = (product?.tax_rate_id ? rates.find((r) => r.id === product.tax_rate_id) : null) ?? rates.find((r) => r.is_default) ?? null;
  return { rate: t?.rate ?? 0, inclusive: t?.inclusive ?? false };
}

/**
 * A new line priced under the order's tax choice, as the server prices it (Orders::Builder#tax_for): no tax on a
 * No Tax order, the chosen rate on an order moved to a linked account's rate. The choice re-priced only the lines the
 * order had when it was made, so an item added afterwards showed and charged its own rate while the order still said
 * No Tax (29 Dec 2026 review). The line as it is when the order has no choice, when tax is switched off (taxFor gave
 * it none already) or when the menu on this till no longer has the rate.
 */
export function withTaxChoice<T extends Pick<CartLine, "tax_rate" | "tax_inclusive">>(line: T, order: { tax_choice?: "none" | "rate" | null; tax_rate_id?: string | null } | null | undefined, catalog: Catalog | null | undefined): T {
  if (order?.tax_choice === "none") return { ...line, tax_rate: 0, tax_inclusive: false };
  if (order?.tax_choice !== "rate" || !order.tax_rate_id || !taxEnabled(catalog?.business.settings)) return line;
  const chosen = (catalog?.tax_rates ?? []).find((r) => r.id === order.tax_rate_id);
  return chosen ? { ...line, tax_rate: chosen.rate, tax_inclusive: chosen.inclusive } : line;
}

/** Copy the current product discounts onto lines that came from the server or an older cache (they carry none). */
export function attachDiscounts(lines: CartLine[], catalog: Catalog | null): CartLine[] {
  if (!catalog) return lines;
  return lines.map((l) => {
    if (!l.product_id || l.open_item || l.discount_value !== undefined) return l;
    const p = catalog.products.find((x) => x.id === l.product_id);
    return p ? { ...l, ...productDiscountFields(p) } : l;
  });
}

/** Re-price product lines when the order type changes (open items and overrides keep their price; a scale label keeps its price and its weight follows). */
export function repriceLines(lines: CartLine[], orderType: string, catalog: Catalog | null, branchId?: string | null): CartLine[] {
  if (!catalog) return lines;
  return lines.map((l) => {
    if (!l.product_id || l.open_item || l.price_override_minor) return l;
    const p = catalog.products.find((x) => x.id === l.product_id);
    if (!p) return l;
    const v = l.variant_id ? p.variants?.find((x) => x.id === l.variant_id) : null;
    const next = { ...l, unit_price_minor: priceFor(p, orderType, v, branchId), ...productDiscountFields(p) };
    const label = labelPrice(next);
    return label !== null ? withLabel(next, label) : next;
  });
}

const LINE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Payload line for POST /orders. A line the server has goes by its id; a new one by the till's own id for it (its key),
 * which the server keeps beside its own (client_line_id): an order made offline and edited once it has synced then
 * names its lines as the server knows them, and the server does not cancel them and add them again, sending the
 * kitchen the whole order twice (review 3.5, 22 Dec 2026).
 */
export function toLineInput(l: CartLine) {
  return {
    id: l.id ?? (LINE_ID.test(l.key) ? l.key : undefined),
    product_id: l.product_id,
    variant_id: l.variant_id ?? undefined,
    deal_id: l.deal_id,
    deal_choices: l.deal_id ? dealChoicesInput(l.deal_choices) : undefined,
    quantity: l.quantity,
    // Always sent: null clears a line's notes on the server, which keeps them when the key is left out (the cashier
    // emptied the note, the server kept it, and the line's kind for the kitchen slip no longer matched; 22 Dec 2026).
    notes: l.notes || null,
    modifiers: l.modifiers.length ? l.modifiers.map((m) => ({ modifier_id: m.modifier_id, quantity: m.quantity })) : undefined,
    open_item: l.open_item,
    price_override_minor: l.price_override_minor ?? undefined,
    // Always sent: null tells the server that a line it holds as a scale label is now priced by weight.
    label_price_minor: labelPrice(l),
  };
}

/**
 * Whether an edited line is still the item the server has under its id. The server changes only the quantity, notes,
 * price and scale label of a line it has (Orders::Builder#update_existing!), so a line given another product, size,
 * deal, open item or extras must go to it as a new line, or the order keeps the old item and its price.
 */
export function sameServerItem(a: Omit<CartLine, "key">, b: Omit<CartLine, "key">): boolean {
  const extras = (l: Omit<CartLine, "key">) => JSON.stringify((l.modifiers ?? []).map((m) => `${m.modifier_id}x${m.quantity}`).sort());
  const open = (l: Omit<CartLine, "key">) => (l.open_item ? `${l.open_item.name}|${l.open_item.price_minor}` : null);
  return (a.product_id ?? null) === (b.product_id ?? null) && (a.variant_id ?? null) === (b.variant_id ?? null)
    && (a.deal_id ?? null) === (b.deal_id ?? null) && dealChoicesKey(a.deal_choices) === dealChoicesKey(b.deal_choices) && open(a) === open(b) && extras(a) === extras(b);
}

/**
 * A line the item sheet made another item of, priced as the server prices a new line (Orders::Builder#build_item): from
 * the menu for this order type and branch, with the product's tax and the extras' menu prices. The sheet keeps a line's
 * own size and extras when they were not touched, with the prices the order has, so a menu price changed while the
 * order was open put a total on the till that the server did not charge (review of 22 Dec 2026). The line as it is when
 * the menu no longer has its product, size or deal.
 */
export function menuPriced<T extends Omit<CartLine, "key">>(line: T, catalog: Catalog | null | undefined, orderType: string): T {
  if (!catalog || line.open_item) return line;
  if (line.deal_id) {
    const d = catalog.deals?.find((x) => x.id === line.deal_id);
    const tax = taxFor(null, catalog);
    return d ? { ...line, name: d.name, unit_price_minor: d.price_minor, tax_rate: tax.rate, tax_inclusive: tax.inclusive } : line;
  }
  const p = line.product_id ? catalog.products.find((x) => x.id === line.product_id) : null;
  const v = line.variant_id ? p?.variants?.find((x) => x.id === line.variant_id) ?? null : null;
  if (!p || (line.variant_id && !v)) return line;
  const tax = taxFor(p, catalog);
  const menu = (catalog.modifier_groups ?? []).flatMap((g) => g.modifiers);
  return {
    ...line,
    name: v ? `${p.name} (${v.name})` : p.name,
    unit_price_minor: priceFor(p, orderType, v, catalog.branch?.id),
    tax_rate: tax.rate,
    tax_inclusive: tax.inclusive,
    modifiers: line.modifiers.map((m) => { const x = menu.find((y) => y.id === m.modifier_id); return x ? { ...m, name: x.name, price_minor: x.price_minor } : m; }),
  };
}

/**
 * What a line shows and prints under its name: its extras, and for a deal the options the customer chose (the
 * kitchen must read which drink). One list, so no screen or slip shows the one and forgets the other.
 */
export function lineExtras(l: Pick<CartLine, "modifiers" | "deal_choices">): { name: string; price_minor?: number | null }[] {
  return [...(l.deal_choices ?? []).map((c) => ({ name: c.name })), ...(l.modifiers ?? [])];
}
