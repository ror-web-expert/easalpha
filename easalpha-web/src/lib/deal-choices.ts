// A deal's options (30 Dec 2026, the client's report: wrong ingredient deductions in deals with optional products).
// A deal item in a choice group is one of several the customer picks from (a burger meal's drink: cola or chai). The
// server takes stock, packaging and a kitchen line only for the option an order names (Orders::Builder), and refuses a
// deal sent without one choice per group. Until this date no screen asked, so the chosen item took nothing.
import type { Deal, DealItem } from "./types";

/** One option of a group, as the picker shows it. */
export interface DealOption { product_id: string; variant_id: string | null; quantity: number; name: string }
export interface DealChoiceGroup { name: string; options: DealOption[] }
/** What the customer chose, kept on the order line: sent to the server and shown under the deal's name. */
export interface DealChoice { product_id: string; variant_id: string | null; name: string; group: string }

type Named = { id: string; name: string; variants?: { id: string; name: string }[] | null };

/** The option's name: the server's, else from the menu the screen holds. */
export function dealOptionName(item: DealItem, products: Named[] = []): string {
  if (item.name) return item.name;
  const p = products.find((x) => x.id === item.product_id);
  const size = item.variant_id ? p?.variants?.find((v) => v.id === item.variant_id)?.name : null;
  return p ? (size ? `${p.name} (${size})` : p.name) : "Item";
}

/** The deal's groups of options, each in the order the deal lists them. A deal with none has nothing to ask. */
export function dealChoiceGroups(deal: Pick<Deal, "items"> | null | undefined, products: Named[] = []): DealChoiceGroup[] {
  const groups: DealChoiceGroup[] = [];
  for (const i of deal?.items ?? []) {
    if (!i.choice_group) continue;
    let g = groups.find((x) => x.name === i.choice_group);
    if (!g) groups.push((g = { name: i.choice_group, options: [] }));
    g.options.push({ product_id: i.product_id, variant_id: i.variant_id ?? null, quantity: Number(i.quantity) || 1, name: dealOptionName(i, products) });
  }
  return groups;
}

/** "1× Zinger Burger, 2× Fries": what every customer gets, the options left out. */
export function dealIncludes(deal: Pick<Deal, "items"> | null | undefined, products: Named[] = []): string {
  return (deal?.items ?? []).filter((i) => !i.choice_group).map((i) => `${i.quantity}× ${products.find((p) => p.id === i.product_id)?.name ?? "item"}`).join(", ");
}

export const sameOption = (a: { product_id: string; variant_id?: string | null }, b: { product_id: string; variant_id?: string | null }) =>
  a.product_id === b.product_id && (a.variant_id ?? null) === (b.variant_id ?? null);

/** The first group with nothing chosen yet, or null when every group has its one choice. */
export function missingDealGroup(groups: DealChoiceGroup[], chosen: DealChoice[]): DealChoiceGroup | null {
  return groups.find((g) => !chosen.some((c) => c.group === g.name && g.options.some((o) => sameOption(o, c)))) ?? null;
}

/** The choice of `option` in `group` put in place of whatever that group had: one choice per group. */
export function chooseDealOption(chosen: DealChoice[], group: DealChoiceGroup, option: DealOption): DealChoice[] {
  return [...chosen.filter((c) => c.group !== group.name), { product_id: option.product_id, variant_id: option.variant_id, name: option.quantity > 1 ? `${option.quantity}× ${option.name}` : option.name, group: group.name }];
}

/** Only the choices the deal still offers, in the deal's group order: a line edited after the deal changed. */
export function validDealChoices(groups: DealChoiceGroup[], chosen: DealChoice[] | null | undefined): DealChoice[] {
  return groups.flatMap((g) => (chosen ?? []).filter((c) => c.group === g.name && g.options.some((o) => sameOption(o, c))).slice(0, 1));
}

/** Two deal lines are the same item only with the same choices. */
export function dealChoicesKey(chosen: DealChoice[] | null | undefined): string {
  return (chosen ?? []).map((c) => `${c.group}:${c.product_id}:${c.variant_id ?? ""}`).sort().join("|");
}

/** The choices as POST /orders wants them. */
export function dealChoicesInput(chosen: DealChoice[] | null | undefined) {
  return chosen?.length ? chosen.map((c) => ({ product_id: c.product_id, variant_id: c.variant_id ?? undefined })) : undefined;
}

/** The customer's choices read back from an order line the server sent: its parts that carry a choice group. */
export function dealChoicesFromParts(parts: Record<string, unknown>[] | null | undefined): DealChoice[] | undefined {
  const chosen = (parts ?? []).filter((c) => typeof c.choice_group === "string" && c.choice_group && typeof c.product_id === "string")
    .map((c) => ({ product_id: c.product_id as string, variant_id: (c.variant_id as string | null | undefined) ?? null, name: Number(c.quantity) > 1 ? `${Number(c.quantity)}× ${String(c.name ?? "Item")}` : String(c.name ?? "Item"), group: c.choice_group as string }));
  return chosen.length ? chosen : undefined;
}

/** "2 × Zinger Burger": what is inside a deal line, as the server priced it (deal_components). */
export function dealContents(parts: Record<string, unknown>[] | null | undefined): string[] {
  return (parts ?? []).flatMap((c) => { const name = c.name; const n = Number(c.quantity ?? 1); return typeof name === "string" && name ? [`${Number.isFinite(n) ? n : 1} × ${name}`] : []; });
}
