"use client";
import { useEffect, useMemo, useState } from "react";
import { Minus, Plus } from "lucide-react";
import type { Catalog, Deal, Product, Variant } from "@/lib/types";
import { priceFor, productDiscountFields, taxFor, type CartLine, type CartModifier } from "@/lib/pricing";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { Button, Field, Input, Sheet } from "@/components/ui";
import { SimpleHeader } from "./simple-chrome";
import { ORDER_TYPE_LABELS } from "@/lib/pos-rules";
import { lineAmount } from "@/lib/pricing";
import type { Cart } from "@/store/cart";
import { ShoppingCart } from "lucide-react";

interface Props { product: Product | null; deal: Deal | null; catalog: Catalog; orderType: string; onClose: () => void; onAdd: (line: Omit<CartLine, "key">) => void; editing?: CartLine | null; /** Pre-select this variant (Quick Add items name one). */ initialVariantId?: string | null; /** Start on this quantity (a scanned pack or a scale label's weight). */ initialQuantity?: number | null; /** Simple mode (docs/simple-mode/screens/03-choose-size.html): a full page of its own, not a popup. */ simple?: boolean; /** The order so far, for the simple page's side panel. */ cart?: Cart }

export function ModifierSheet({ product, deal, catalog, orderType, onClose, onAdd, editing, initialVariantId, initialQuantity, simple, cart }: Props) {
  const open = !!product || !!deal;
  const [variant, setVariant] = useState<Variant | null>(null);
  const [qty, setQty] = useState(1);
  const [notes, setNotes] = useState("");
  const [picked, setPicked] = useState<Record<string, number>>({});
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
  }, [open, product, editing, initialVariantId, initialQuantity]);
  const currency = catalog.business.currency;
  const unit = product ? priceFor(product, orderType, variant, catalog.branch?.id) : deal?.price_minor ?? 0;
  const mods: CartModifier[] = groups.flatMap((g) => g.modifiers.filter((m) => m.active && picked[m.id]).map((m) => ({ modifier_id: m.id, name: m.name, price_minor: m.price_minor, quantity: picked[m.id] })));
  const modsTotal = mods.reduce((s, m) => s + m.price_minor * m.quantity, 0);
  const invalid = groups.find((g) => { const n = g.modifiers.filter((m) => picked[m.id]).reduce((s, m) => s + picked[m.id], 0); return (g.required && n < Math.max(1, g.min_select)) || n < g.min_select || (g.max_select && n > g.max_select); });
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
  };
  const add = () => {
    if (product) {
      const tax = taxFor(product, catalog);
      onAdd({ id: editing?.id, product_id: product.id, variant_id: variant?.id ?? null, name: variant ? `${product.name} (${variant.name})` : product.name, unit_price_minor: unit, quantity: qty, notes: notes || null, modifiers: mods, tax_rate: tax.rate, tax_inclusive: tax.inclusive, station_id: product.station_id, price_override_minor: editing?.price_override_minor ?? null, sent: editing?.sent, ...productDiscountFields(product) });
    } else if (deal) {
      const tax = taxFor(null, catalog);
      onAdd({ id: editing?.id, deal_id: deal.id, name: deal.name, unit_price_minor: deal.price_minor, quantity: qty, notes: notes || null, modifiers: [], tax_rate: tax.rate, tax_inclusive: tax.inclusive });
    }
    onClose();
  };
  // The simple page works from the keyboard too, as its header promises: Esc back, arrows move the size, Enter adds.
  useEffect(() => {
    if (!simple || !open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) { if (e.key === "Escape") { e.preventDefault(); onClose(); } return; }
      if (e.key === "Escape") { e.preventDefault(); onClose(); }
      if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && product?.variants?.length) {
        e.preventDefault();
        const vs = product.variants;
        const i = Math.max(0, vs.findIndex((v) => v.id === variant?.id));
        setVariant(vs[(i + (e.key === "ArrowRight" ? 1 : vs.length - 1)) % vs.length]);
      }
      if (e.key === "Enter" && !invalid) { e.preventDefault(); add(); }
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
      <div className="fixed inset-0 z-50 flex flex-col bg-page">
        <SimpleHeader back={onClose} backLabel="Back to menu" title={product?.name ?? deal?.name ?? ""}
          subtitle={sizeRequired ? "Choose a size to continue" : deal?.description ?? product?.description ?? undefined}
          right={<div className="flex flex-wrap gap-2 text-[13px] font-semibold">
            <span className="rounded-lg bg-white/15 px-2.5 py-1.5">Esc Back</span>
            <span className="rounded-lg bg-white/15 px-2.5 py-1.5">Arrows Move</span>
            <span className="rounded-lg bg-white/15 px-2.5 py-1.5">Enter Select</span>
          </div>} />
        <div className="flex min-h-0 flex-1 flex-wrap items-start gap-4 overflow-y-auto p-5">
          <main className="flex min-w-0 flex-[999_1_560px] flex-col gap-5 rounded-[20px] border border-border bg-high p-6">
            {product?.variants?.length ? (
              <section className="flex flex-col gap-3">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-lg font-bold">Size</h2>
                  <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-800">Required</span>
                </div>
                <div className="flex flex-wrap gap-3">
                  {product.variants.map((v) => (
                    <button key={v.id} type="button" aria-pressed={variant?.id === v.id} onClick={() => setVariant(v)}
                      className={cn("flex min-h-[92px] max-w-[280px] flex-[1_1_180px] flex-col justify-center gap-1 rounded-2xl border-2 px-4 py-3.5 text-left transition",
                        variant?.id === v.id ? "border-cta bg-orange-100/70" : "border-border bg-high hover:border-cta/50")}>
                      <span className="text-lg font-bold">{v.name}</span>
                      <span className="text-[15px] font-semibold text-orange-800 tabular">{formatMoney(priceFor(product, orderType, v, catalog.branch?.id), currency)}</span>
                    </button>
                  ))}
                </div>
              </section>
            ) : null}
            {groups.map((g) => (
              <section key={g.id} className="flex flex-col gap-3">
                <div className="flex items-baseline gap-2.5">
                  <h2 className="text-lg font-bold">{g.name}</h2>
                  <span className="text-[13px] text-fg-muted">{g.required ? "Required" : "Optional"}{g.max_select ? `, up to ${g.max_select}` : ""}</span>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  {g.modifiers.filter((m) => m.active).map((m) => {
                    const tint = EXTRA_TINTS[tinted++ % EXTRA_TINTS.length];
                    return (
                      <button key={m.id} type="button" aria-pressed={!!picked[m.id]} onClick={() => toggle(g.id, m.id)}
                        className={cn("min-h-12 rounded-[14px] border px-4 text-sm font-semibold transition", picked[m.id] ? "border-2 border-pos-bar " + tint : "border-border " + tint, !picked[m.id] && "opacity-80 hover:opacity-100")}>
                        {m.name}{m.price_minor ? ` +${formatMoney(m.price_minor, currency)}` : ""}
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
            {deal?.items?.length ? <p className="text-sm text-fg-secondary">Includes {deal.items.map((i) => `${i.quantity}× ${catalog.products.find((pp) => pp.id === i.product_id)?.name ?? "item"}`).join(", ")}</p> : null}
            <section className="flex flex-col gap-2">
              <label htmlFor="kitchen-note" className="text-sm font-semibold">Note for the kitchen</label>
              <input id="kitchen-note" type="text" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Extra spicy, no onions"
                className="min-h-12 w-full rounded-xl border border-border-strong bg-high px-3.5 text-[15px] outline-none focus:border-pos-bar" />
            </section>
            <div className="flex flex-wrap items-center gap-3.5 rounded-2xl bg-page px-4 py-4">
              <div className="flex items-center gap-2">
                <button type="button" aria-label="One less" onClick={() => setQty((q) => Math.max(1, q - 1))} className="grid h-12 w-12 place-items-center rounded-xl border border-border-strong bg-high text-xl"><Minus className="h-5 w-5" /></button>
                <span className="min-w-8 text-center text-lg font-bold tabular">{qty}</span>
                <button type="button" aria-label="One more" onClick={() => setQty((q) => q + 1)} className="grid h-12 w-12 place-items-center rounded-xl bg-pos-bar text-white"><Plus className="h-5 w-5" /></button>
              </div>
              <div className="ml-auto text-right">
                <div className="text-[13px] text-fg-muted">Total price</div>
                <div className="text-[26px] font-bold tabular">{formatMoney((unit + modsTotal) * qty, currency)}</div>
              </div>
            </div>
            <button type="button" onClick={add} disabled={!!invalid}
              className="min-h-14 rounded-2xl bg-cta text-[17px] font-bold text-white transition hover:brightness-110 disabled:opacity-50">
              {editing ? "Update" : "Add to order"} · {formatMoney((unit + modsTotal) * qty, currency)}
            </button>
            {invalid ? <p className="text-center text-sm text-danger">{invalid.name}: pick {Math.max(1, invalid.min_select)} to continue.</p> : null}
          </main>
          <aside aria-label="Cart" className="flex max-w-[380px] flex-[1_1_300px] flex-col gap-3 rounded-[20px] border border-border bg-high p-4">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold">{ORDER_TYPE_LABELS[(cart?.order_type ?? orderType) as keyof typeof ORDER_TYPE_LABELS] ?? "Walk-in"} order</h2>
              <span className="ml-auto rounded-full bg-blue-100 px-2.5 py-0.5 text-[13px] font-bold text-primary-ink">{cartItems} item{cartItems === 1 ? "" : "s"}</span>
            </div>
            {cartLines.length ? (
              <ul className="flex flex-col gap-2 text-[15px]">
                {cartLines.map((l) => (
                  <li key={l.key} className="flex justify-between gap-2"><span className="min-w-0 truncate">{l.quantity} × {l.name}</span><span className="shrink-0 font-semibold tabular">{formatMoney(lineAmount(l), currency)}</span></li>
                ))}
              </ul>
            ) : (
              <div className="flex min-h-[220px] flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-border-strong p-4 text-center text-fg-muted">
                <span className="grid h-14 w-14 place-items-center rounded-2xl bg-orange-100 text-orange-800"><ShoppingCart className="h-7 w-7" /></span>
                <span className="text-[15px] font-semibold text-fg">Cart is empty</span>
                <span className="text-[13px]">{sizeRequired ? "Pick a size, then add the item" : "Add the item to start the order"}</span>
              </div>
            )}
            <div className="flex items-baseline justify-between border-t border-border/80 pt-3"><span className="text-[17px] font-bold">Total</span><span className="text-[26px] font-bold tabular">{formatMoney(cartTotal, currency)}</span></div>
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
        <Button size="xl" className="flex-1" onClick={add} disabled={!!invalid}>{editing ? "Update" : "Add"} · {formatMoney((unit + modsTotal) * qty, currency)}</Button>
      </div>}>
      <div className="space-y-5">
        {product?.variants?.length ? (
          <div>
            <div className="mb-2 text-sm font-semibold">Size</div>
            <div className="flex flex-wrap gap-2">{product.variants.map((v) => <Chip key={v.id} active={variant?.id === v.id} onClick={() => setVariant(v)}>{v.name} <span className="text-fg-secondary">{formatMoney(priceFor(product, orderType, v, catalog.branch?.id), currency)}</span></Chip>)}</div>
          </div>
        ) : null}
        {groups.map((g) => (
          <div key={g.id}>
            <div className="mb-2 text-sm font-semibold">{g.name} <span className="font-normal text-fg-muted">{g.required ? "required" : "optional"}{g.max_select ? ` · up to ${g.max_select}` : ""}</span></div>
            <div className="flex flex-wrap gap-2">{g.modifiers.filter((m) => m.active).map((m) => <Chip key={m.id} active={!!picked[m.id]} onClick={() => toggle(g.id, m.id)}>{m.name}{m.price_minor ? <span className="text-fg-secondary"> +{formatMoney(m.price_minor, currency)}</span> : null}</Chip>)}</div>
          </div>
        ))}
        {deal?.items?.length ? <p className="text-sm text-fg-secondary">Includes {deal.items.map((i) => `${i.quantity}× ${catalog.products.find((p) => p.id === i.product_id)?.name ?? "item"}`).join(", ")}</p> : null}
        <Field label="Notes for the kitchen"><Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="No onions, extra spicy…" className="h-12 text-base" /></Field>
      </div>
    </Sheet>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button onClick={onClick} className={cn("min-h-12 rounded-lg border px-4 text-base font-medium", active ? "border-primary bg-primary-soft" : "bg-card hover:bg-muted")}>{children}</button>;
}
