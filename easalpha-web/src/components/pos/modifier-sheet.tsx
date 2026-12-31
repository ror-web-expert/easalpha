"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import type { Catalog, Deal, Product, Variant } from "@/lib/types";
import { priceFor, productDiscountFields, taxFor, type CartLine, type CartModifier } from "@/lib/pricing";
import { chooseDealOption, dealChoiceGroups, dealIncludes, missingDealGroup, sameOption, validDealChoices, type DealChoice } from "@/lib/deal-choices";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { Button, Field, Input, Sheet } from "@/components/ui";
import { SimpleHeader } from "./simple-chrome";
import { useModalFocus } from "@/components/ui/modal-focus";
import { isPrintableKey, keyTime } from "@/lib/barcode";
import { toast } from "@/store/toast";
import { ORDER_TYPE_LABELS } from "@/lib/pos-rules";
import { lineAmount } from "@/lib/pricing";
import type { Cart } from "@/store/cart";
import { ShoppingCart } from "lucide-react";

interface Props { product: Product | null; deal: Deal | null; catalog: Catalog; orderType: string; onClose: () => void; onAdd: (line: Omit<CartLine, "key">) => void; editing?: CartLine | null; /** Pre-select this variant (Quick Add items name one). */ initialVariantId?: string | null; /** Start on this quantity (a scanned pack or a scale label's weight). */ initialQuantity?: number | null; /** Simple mode (docs/FLOWS.md/03-choose-size.html): a full page of its own, not a popup. */ simple?: boolean; /** The order so far, for the simple page's side panel. */ cart?: Cart; /** A scanned code opened it (its late Enter is the scanner's). */ openedByScan?: boolean }

/** How long after a scanned character, or after the page opened, an Enter is still the scanner's (as in pos/scanner.tsx). */
const SCAN_END_MS = 300;

export function ModifierSheet({ product, deal, catalog, orderType, onClose, onAdd, editing, initialVariantId, initialQuantity, simple, cart, openedByScan }: Props) {
  const open = !!product || !!deal;
  const [variant, setVariant] = useState<Variant | null>(null);
  const [qty, setQty] = useState(1);
  const [notes, setNotes] = useState("");
  const [picked, setPicked] = useState<Record<string, number>>({});
  // A deal's options (lib/deal-choices): one choice per group, none chosen for the cashier. The chosen item is what
  // leaves stock and reaches the kitchen, so the line cannot be added until every group has its choice.
  const [choices, setChoices] = useState<DealChoice[]>([]);
  const dealGroups = useMemo(() => dealChoiceGroups(deal, catalog.products), [deal, catalog.products]);
  // What the cashier changed of a line being edited. An edit of its quantity or notes alone keeps its size and extras as
  // the order has them, even one since taken off the menu: rebuilt from the menu, the line became another item, and
  // the server cancelled it and sent it to the kitchen again (review of 22 Dec 2026).
  const [sizeTouched, setSizeTouched] = useState(false);
  const [extrasTouched, setExtrasTouched] = useState(false);
  // The simple page takes the keyboard when it opens and gives it back when it closes, as the payment page does: opened
  // from the menu search with Enter, the focus stayed in that search behind it, so its arrows and Enter did nothing and
  // typing went to the hidden search (review of 22 Dec 2026). The popup (Sheet) has its own.
  const page = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useModalFocus(open && !!simple, page);
  // A scanner's keys land on this page while it has the focus (the till's scanner rests while a page covers the menu):
  // when the page opened, and the last character's time with how many came in a burst, to tell its Enter from a person's.
  const opened = useRef(-Infinity);
  const typed = useRef({ at: -Infinity, run: 0 });
  const refused = useRef(-Infinity);
  const pickVariant = (v: Variant) => { setVariant(v); setSizeTouched(true); };
  const groups = useMemo(() => (product?.modifier_group_ids ?? []).map((id) => catalog.modifier_groups.find((g) => g.id === id)).filter(Boolean) as Catalog["modifier_groups"], [product, catalog.modifier_groups]);
  useEffect(() => {
    if (!open) return;
    const wanted = editing?.variant_id ?? initialVariantId;
    setVariant((wanted ? product?.variants?.find((v) => v.id === wanted) : null) ?? product?.variants?.[0] ?? null);
    setQty(editing?.quantity ?? initialQuantity ?? 1);
    setNotes(editing?.notes ?? "");
    const p: Record<string, number> = {};
    editing?.modifiers.forEach((m) => { p[m.modifier_id] = m.quantity; });
    setPicked(p);
    setChoices(validDealChoices(dealChoiceGroups(deal, catalog.products), editing?.deal_choices));
    setSizeTouched(false);
    setExtrasTouched(false);
    // Only a page a scan opened waits out the scanner's late Enter: a cashier's quick second Enter adds as before.
    opened.current = openedByScan ? performance.now() : -Infinity;
    typed.current = { at: -Infinity, run: 0 };
  }, [open, product, deal, catalog.products, editing, initialVariantId, initialQuantity, openedByScan]);
  const currency = catalog.business.currency;
  const unit = product ? priceFor(product, orderType, variant, catalog.branch?.id) : deal?.price_minor ?? 0;
  const mods: CartModifier[] = groups.flatMap((g) => g.modifiers.filter((m) => m.active && picked[m.id]).map((m) => ({ modifier_id: m.id, name: m.name, price_minor: m.price_minor, quantity: picked[m.id] })));
  const modsTotal = mods.reduce((s, m) => s + m.price_minor * m.quantity, 0);
  const invalid = groups.find((g) => { const n = g.modifiers.filter((m) => picked[m.id]).reduce((s, m) => s + picked[m.id], 0); return (g.required && n < Math.max(1, g.min_select)) || n < g.min_select || (g.max_select && n > g.max_select); });
  const missing = deal ? missingDealGroup(dealGroups, choices) : null;
  const blocked = !!invalid || !!missing;
  const included = dealIncludes(deal, catalog.products);
  const toggle = (gid: string, mid: string) => {
    const g = groups.find((x) => x.id === gid)!;
    const next = { ...picked };
    if (next[mid]) { delete next[mid]; }
    else {
      const n = g.modifiers.filter((m) => next[m.id]).length;
      if (g.max_select === 1) g.modifiers.forEach((m) => delete next[m.id]);
      else if (g.max_select && n >= g.max_select) return;
      next[mid] = 1;
    }
    setPicked(next);
    setExtrasTouched(true);
  };
  const add = () => {
    if (product) {
      const tax = taxFor(product, catalog);
      const keepSize = !!editing && !sizeTouched;
      const sized = keepSize ? { variant_id: editing.variant_id ?? null, name: editing.name, unit_price_minor: editing.unit_price_minor }
        : { variant_id: variant?.id ?? null, name: variant ? `${product.name} (${variant.name})` : product.name, unit_price_minor: unit };
      onAdd({ id: editing?.id, product_id: product.id, ...sized, quantity: qty, notes: notes || null, modifiers: editing && !extrasTouched ? editing.modifiers : mods, tax_rate: tax.rate, tax_inclusive: tax.inclusive, station_id: product.station_id, price_override_minor: editing?.price_override_minor ?? null, sent: editing?.sent, ...productDiscountFields(product) });
    } else if (deal) {
      const tax = taxFor(null, catalog);
      onAdd({ id: editing?.id, deal_id: deal.id, name: deal.name, unit_price_minor: deal.price_minor, quantity: qty, notes: notes || null, modifiers: [], tax_rate: tax.rate, tax_inclusive: tax.inclusive, ...(choices.length ? { deal_choices: validDealChoices(dealGroups, choices) } : {}) });
    }
    onClose();
  };
  // The simple page works from the keyboard too, as its header promises: Esc back, arrows move the size, Enter adds.
  // A code scanned while it is open is not a person's Enter: added, the item went to the kitchen in the size picked by
  // default, which nobody chose, and the scanned item was lost without a word (review of 22 Dec 2026). The page keeps
  // its choice open and says what to do.
  useEffect(() => {
    if (!simple || !open) return;
    const refuseScan = (time: number) => {
      if (time - refused.current < 1000) return;
      refused.current = time;
      toast.error("Scan not added", "Choose a size for this item first, then scan again.");
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) { if (e.key === "Escape") { e.preventDefault(); onClose(); } return; }
      const time = keyTime(e);
      if (isPrintableKey(e.key) && !e.ctrlKey && !e.metaKey) {
        // Six characters, each within 60 ms of the last: no person types that fast (lib/barcode).
        const t = typed.current;
        t.run = time - t.at <= 60 ? t.run + 1 : 1;
        t.at = time;
        if (t.run >= 6) refuseScan(time);
        return;
      }
      if (e.key === "Enter" && (time - typed.current.at <= SCAN_END_MS || time - opened.current <= SCAN_END_MS)) {
        // The Enter that ends a scanned code, or the late Enter of the scan that opened this page.
        e.preventDefault();
        if (time - typed.current.at <= SCAN_END_MS) refuseScan(time);
        return;
      }
      if (e.key === "Escape") { e.preventDefault(); onClose(); }
      if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && product?.variants?.length) {
        e.preventDefault();
        const vs = product.variants;
        const i = Math.max(0, vs.findIndex((v) => v.id === variant?.id));
        pickVariant(vs[(i + (e.key === "ArrowRight" ? 1 : vs.length - 1)) % vs.length]);
      }
      if (e.key === "Enter" && !blocked) { e.preventDefault(); add(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  if (simple) {
    if (!open) return null;
    const EXTRA_TINTS = ["bg-amber-100 text-amber-800", "bg-green-100 text-green-800", "bg-blue-100 text-blue-800", "bg-rose-100 text-rose-800"];
    const sizeRequired = !!product?.variants?.length;
    const cartLines = (cart?.lines ?? []).filter((l) => l.status !== "cancelled");
    const cartItems = cartLines.reduce((s2, l) => s2 + l.quantity, 0);
    const cartTotal = cartLines.reduce((s2, l) => s2 + lineAmount(l), 0);
    let tinted = 0;
    return (
      <div ref={page} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} className="fixed inset-0 z-50 flex flex-col bg-page outline-none">
        <SimpleHeader titleId={titleId} back={onClose} backLabel="Back to menu" title={product?.name ?? deal?.name ?? ""}
          subtitle={sizeRequired ? "Choose a size to continue" : deal?.description ?? product?.description ?? undefined}
          right={<div className="flex flex-wrap gap-2 text-[13px] font-semibold">
            <span className="rounded-lg bg-white/15 px-2.5 py-1.5">Esc Back</span>
            <span className="rounded-lg bg-white/15 px-2.5 py-1.5">Arrows Move</span>
            <span className="rounded-lg bg-white/15 px-2.5 py-1.5">Enter Select</span>
          </div>} />
        <div className="flex min-h-0 flex-1 flex-wrap items-start gap-4 overflow-y-auto p-4">
          <main className="flex min-w-0 flex-[999_1_560px] flex-col gap-3.5 rounded-xl border border-border bg-high p-4">
            {product?.variants?.length ? (
              <section className="flex flex-col gap-3">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-[15px] font-bold">Size</h2>
                  <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-800">Required</span>
                </div>
                <div className="flex flex-wrap gap-3">
                  {product.variants.map((v) => (
                    <button key={v.id} type="button" aria-pressed={variant?.id === v.id} onClick={() => pickVariant(v)}
                      className={cn("flex min-h-[64px] max-w-[280px] flex-[1_1_180px] flex-col justify-center gap-1 rounded-[10px] border-2 px-4 py-3.5 text-left transition",
                        variant?.id === v.id ? "border-cta bg-orange-100/70" : "border-border bg-high hover:border-cta/50")}>
                      <span className="text-[15px] font-bold">{v.name}</span>
                      <span className="text-[13px] font-semibold text-orange-800 tabular">{formatMoney(priceFor(product, orderType, v, catalog.branch?.id), currency)}</span>
                    </button>
                  ))}
                </div>
              </section>
            ) : null}
            {groups.map((g) => (
              <section key={g.id} className="flex flex-col gap-3">
                <div className="flex items-baseline gap-2.5">
                  <h2 className="text-[15px] font-bold">{g.name}</h2>
                  <span className="text-[13px] text-fg-muted">{g.required ? "Required" : "Optional"}{g.max_select ? `, up to ${g.max_select}` : ""}</span>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  {g.modifiers.filter((m) => m.active).map((m) => {
                    const tint = EXTRA_TINTS[tinted++ % EXTRA_TINTS.length];
                    return (
                      <button key={m.id} type="button" aria-pressed={!!picked[m.id]} onClick={() => toggle(g.id, m.id)}
                        className={cn("min-h-[var(--t-ctl)] rounded-[10px] border px-4 text-sm font-semibold transition", picked[m.id] ? "border-2 border-pos-bar " + tint : "border-border " + tint, !picked[m.id] && "opacity-80 hover:opacity-100")}>
                        {m.name}{m.price_minor ? ` +${formatMoney(m.price_minor, currency)}` : ""}
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
            {dealGroups.map((g) => (
              <section key={g.name} className="flex flex-col gap-3" data-testid="deal-choice-group">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-[15px] font-bold">{g.name}</h2>
                  <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-800">Choose one</span>
                </div>
                <div className="flex flex-wrap gap-3">
                  {g.options.map((o) => {
                    const on = choices.some((c) => c.group === g.name && sameOption(c, o));
                    return (
                      <button key={`${o.product_id}-${o.variant_id ?? ""}`} type="button" aria-pressed={on} onClick={() => setChoices((c) => chooseDealOption(c, g, o))}
                        className={cn("flex min-h-[52px] max-w-[280px] flex-[1_1_180px] items-center rounded-[10px] border-2 px-4 py-3 text-left text-[15px] font-bold transition",
                          on ? "border-cta bg-orange-100/70" : "border-border bg-high hover:border-cta/50")}>
                        {o.quantity > 1 ? `${o.quantity}× ` : ""}{o.name}
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
            {included ? <p className="text-sm text-fg-secondary">Includes {included}</p> : null}
            <section className="flex flex-col gap-2">
              <label htmlFor="kitchen-note" className="text-sm font-semibold">Note for the kitchen</label>
              <input id="kitchen-note" type="text" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Extra spicy, no onions"
                className="min-h-[var(--t-ctl)] w-full rounded-xl border border-border-strong bg-high px-3.5 text-[15px] outline-none focus:border-pos-bar" />
            </section>
            <div className="flex flex-wrap items-center gap-3.5 rounded-[10px] bg-page px-4 py-4">
              <div className="flex items-center gap-2">
                <button type="button" aria-label="One less" onClick={() => setQty((q) => Math.max(1, q - 1))} className="grid h-9 w-9 place-items-center rounded-xl border border-border-strong bg-high text-xl"><Minus className="h-5 w-5" /></button>
                <span className="min-w-8 text-center text-[15px] font-bold tabular">{qty}</span>
                <button type="button" aria-label="One more" onClick={() => setQty((q) => q + 1)} className="grid h-9 w-9 place-items-center rounded-xl bg-pos-bar text-white"><Plus className="h-5 w-5" /></button>
              </div>
              <div className="ml-auto text-right">
                <div className="text-[13px] text-fg-muted">Total price</div>
                <div className="text-xl font-bold tabular">{formatMoney((unit + modsTotal) * qty, currency)}</div>
              </div>
            </div>
            <button type="button" onClick={add} disabled={blocked}
              className="min-h-[var(--t-pay)] rounded-[10px] bg-cta text-sm font-bold text-white transition hover:brightness-110 disabled:opacity-50">
              {editing ? "Update" : "Add to order"} · {formatMoney((unit + modsTotal) * qty, currency)}
            </button>
            {invalid ? <p className="text-center text-sm text-danger">{invalid.name}: pick {Math.max(1, invalid.min_select)} to continue.</p> : null}
            {!invalid && missing ? <p className="text-center text-sm text-danger">{missing.name}: choose one to continue.</p> : null}
          </main>
          <aside aria-label="Cart" className="flex max-w-[380px] flex-[1_1_300px] flex-col gap-3 rounded-xl border border-border bg-high p-4">
            <div className="flex items-center gap-2">
              <h2 className="text-[15px] font-bold">{ORDER_TYPE_LABELS[(cart?.order_type ?? orderType) as keyof typeof ORDER_TYPE_LABELS] ?? "Walk-in"} order</h2>
              <span className="ml-auto rounded-full bg-blue-100 px-2.5 py-0.5 text-[13px] font-bold text-primary-ink">{cartItems} item{cartItems === 1 ? "" : "s"}</span>
            </div>
            {cartLines.length ? (
              <ul className="flex flex-col gap-2 text-[15px]">
                {cartLines.map((l) => (
                  <li key={l.key} className="flex justify-between gap-2"><span className="min-w-0 truncate">{l.quantity} × {l.name}</span><span className="shrink-0 font-semibold tabular">{formatMoney(lineAmount(l), currency)}</span></li>
                ))}
              </ul>
            ) : (
              <div className="flex min-h-[220px] flex-col items-center justify-center gap-2.5 rounded-[10px] border border-dashed border-border-strong p-4 text-center text-fg-muted">
                <span className="grid h-11 w-11 place-items-center rounded-[10px] bg-orange-100 text-orange-800"><ShoppingCart className="h-7 w-7" /></span>
                <span className="text-[13px] font-semibold text-fg">Cart is empty</span>
                <span className="text-[13px]">{sizeRequired ? "Pick a size, then add the item" : "Add the item to start the order"}</span>
              </div>
            )}
            <div className="flex items-baseline justify-between border-t border-border/80 pt-3"><span className="text-sm font-bold">Total</span><span className="text-xl font-bold tabular">{formatMoney(cartTotal, currency)}</span></div>
          </aside>
        </div>
      </div>
    );
  }
  return (
    <Sheet open={open} onClose={onClose} side="bottom" title={product?.name ?? deal?.name} description={deal?.description ?? product?.description ?? undefined} className="mx-auto max-w-3xl"
      footer={<div className="flex w-full items-center gap-3">
        <div className="flex items-center gap-1 rounded-md border">
          <button className="grid h-12 w-12 place-items-center" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="Less"><Minus className="h-5 w-5" /></button>
          <span className="w-10 text-center text-lg font-semibold tabular">{qty}</span>
          <button className="grid h-12 w-12 place-items-center" onClick={() => setQty((q) => q + 1)} aria-label="More"><Plus className="h-5 w-5" /></button>
        </div>
        <Button size="xl" className="flex-1" onClick={add} disabled={blocked}>{editing ? "Update" : "Add"} · {formatMoney((unit + modsTotal) * qty, currency)}</Button>
      </div>}>
      <div className="space-y-5">
        {product?.variants?.length ? (
          <div>
            <div className="mb-2 text-sm font-semibold">Size</div>
            <div className="flex flex-wrap gap-2">{product.variants.map((v) => <Chip key={v.id} active={variant?.id === v.id} onClick={() => pickVariant(v)}>{v.name} <span className="text-fg-secondary">{formatMoney(priceFor(product, orderType, v, catalog.branch?.id), currency)}</span></Chip>)}</div>
          </div>
        ) : null}
        {groups.map((g) => (
          <div key={g.id}>
            <div className="mb-2 text-sm font-semibold">{g.name} <span className="font-normal text-fg-muted">{g.required ? "required" : "optional"}{g.max_select ? ` · up to ${g.max_select}` : ""}</span></div>
            <div className="flex flex-wrap gap-2">{g.modifiers.filter((m) => m.active).map((m) => <Chip key={m.id} active={!!picked[m.id]} onClick={() => toggle(g.id, m.id)}>{m.name}{m.price_minor ? <span className="text-fg-secondary"> +{formatMoney(m.price_minor, currency)}</span> : null}</Chip>)}</div>
          </div>
        ))}
        {dealGroups.map((g) => (
          <div key={g.name} data-testid="deal-choice-group">
            <div className="mb-2 text-sm font-semibold">{g.name} <span className={cn("font-normal", missing?.name === g.name ? "text-danger" : "text-fg-muted")}>choose one</span></div>
            <div className="flex flex-wrap gap-2">{g.options.map((o) => <Chip key={`${o.product_id}-${o.variant_id ?? ""}`} active={choices.some((c) => c.group === g.name && sameOption(c, o))} onClick={() => setChoices((c) => chooseDealOption(c, g, o))}>{o.quantity > 1 ? `${o.quantity}× ` : ""}{o.name}</Chip>)}</div>
          </div>
        ))}
        {included ? <p className="text-sm text-fg-secondary">Includes {included}</p> : null}
        <Field label="Notes for the kitchen"><Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="No onions, extra spicy…" className="h-12 text-base" /></Field>
      </div>
    </Sheet>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" aria-pressed={active} onClick={onClick} className={cn("min-h-12 rounded-lg border px-4 text-base font-medium", active ? "border-primary bg-primary-soft" : "bg-card hover:bg-muted")}>{children}</button>;
}
