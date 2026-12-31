// The menu as the till arranges it (EASALPHA_POS_SPEC 1.9): the area it sells from, the favourite star and Arrange.
import { api } from "./api";
import type { Catalog, ID, Product } from "./types";
import { useCatalogStore } from "@/store/catalog";
import { kvSet } from "./db";

/** The menu of one selling area: its own categories and those no area claims (they are sold everywhere). Deals stay. */
export function areaCatalog(catalog: Catalog, areaId: ID | null): Catalog {
  const area = catalog.selling_areas?.areas.find((a) => a.id === areaId);
  if (!area) return catalog;
  const claimed = new Set(catalog.selling_areas!.areas.flatMap((a) => a.category_ids));
  const sells = (id: ID) => area.category_ids.includes(id) || !claimed.has(id);
  return { ...catalog, categories: catalog.categories.filter((c) => sells(c.id)), products: catalog.products.filter((p) => sells(p.category_id)) };
}

/** The list with one item moved to the place of another. */
export function moved(ids: ID[], id: ID, to: number): ID[] {
  const from = ids.indexOf(id);
  if (from < 0) return ids;
  const out = ids.filter((x) => x !== id);
  out.splice(Math.max(0, Math.min(to, out.length)), 0, id);
  return out;
}

async function patchProducts(change: (p: Product) => Product) {
  const cur = useCatalogStore.getState().catalog;
  if (!cur) return;
  const catalog = { ...cur, products: cur.products.map(change) };
  useCatalogStore.setState({ catalog });
  await kvSet("catalog", catalog).catch(() => {});
}

/** The star on an item, for every till of the business. */
export async function setFavourite(id: ID, on: boolean) {
  await api(`/products/${id}/favourite`, { method: "POST", auth: "pos", body: { value: on } });
  await patchProducts((p) => (p.id === id ? { ...p, is_favourite: on } : p));
}

/** The order of one category's items, for every till of the business. */
export async function saveOrderOf(ids: ID[]) {
  await api("/products/reorder", { method: "POST", auth: "pos", body: { ids } });
  await patchProducts((p) => (ids.includes(p.id) ? { ...p, sort_order: ids.indexOf(p.id) } : p));
}
