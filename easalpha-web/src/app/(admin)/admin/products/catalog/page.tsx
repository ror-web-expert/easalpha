"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArchiveRestore, BookOpen, Download, FileJson, FileText, Hash, LayoutGrid, List, Move, Package, Plus, SlidersHorizontal, Star, Trash2, TrendingUp } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import type { Category, Menu, Page, Product } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { usePagedList, useDebounced, useLocalState } from "@/lib/hooks";
import { toast } from "@/store/toast";
import { FilterBar, LoadMore, PageHeader, SearchInput } from "@/components/admin/page";
import { useAction, useList, useRemove, useSave } from "@/components/admin/crud";
import { exportTablePdf } from "@/lib/pdf";
import { DisplaySettingsDialog, ImportMenuDialog, ProductCodesDialog, downloadMenu, useDisplaySettings } from "@/components/admin/catalog-dialogs";
import { DragHandle, SortableList, SortableRow } from "@/components/admin/catalog-sortable";
import { bySavedOrder, discountLabel } from "@/components/admin/catalog-helpers";
import { marginLabel, marginTone, type CatalogView } from "@/components/admin/catalog-grid-helpers";
import { CategoryBanner, CategoryChips, ProductGrid, TileImage } from "@/components/admin/catalog-grid";
import { ProductAnalysisDialog } from "@/components/admin/product-analysis";
import { MenuStart } from "@/components/admin/menu-start";
import { Badge, Button, Checkbox, ConfirmDialog, Dialog, EmptyRow, EmptyState, Field, Input, Loading, OverflowMenu, Select, Table, Tabs, TBody, TD, TH, THead, TR } from "@/components/ui";
import { cn } from "@/lib/utils";

type Panel = "import" | "display" | "codes" | "category" | null;
type FavTab = "favorites" | "all";

/** Every product of the business, page by page, for the Download Menu PDF (the list on screen is one page). */
async function allProducts(query: Record<string, string>): Promise<Product[]> {
  const rows: Product[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 50; i++) {
    const page = await api<Page<Product>>("/products", { query: { ...query, limit: 200, cursor } });
    rows.push(...page.data);
    if (!page.next_cursor) break;
    cursor = page.next_cursor;
  }
  return rows;
}

export default function ProductsPage() {
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [cat, setCat] = useState("");
  const [fav, setFav] = useState(false);
  // SPEC Menu selector: one menu's categories and products; blank = every menu.
  const [menuId, setMenuId] = useState("");
  const menus = useList<Menu>("menus", "/menus");
  const [newCat, setNewCat] = useState({ name: "", menu_id: "" });
  const saveCat = useSave<{ name: string; menu_id?: string }>(["categories"], () => "/categories", { onSuccess: () => { setPanel(null); setNewCat({ name: "", menu_id: "" }); }, success: "Category added" });
  // Grid reads like the menu board (photos, category chips); List is the working table. The choice is remembered on this browser.
  const [view, setView] = useLocalState<CatalogView>("catalog.view", "grid");
  const [analyse, setAnalyse] = useState<Product | null>(null);
  const [del, setDel] = useState<Product | null>(null);
  const display = useDisplaySettings();
  // SPEC Display Settings: show_inactive is the default for "Include inactive"; the checkbox overrides it for this visit.
  const [inactiveOverride, setInactiveOverride] = useState<boolean | null>(null);
  const inactive = inactiveOverride ?? display.data.show_inactive;
  const [arrange, setArrange] = useState(false);
  // Archived products on their own, each with Restore (S8: the archive dialog promised a way back that did not exist).
  const [archived, setArchived] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [downloading, setDownloading] = useState(false);
  const cats = useList<Category>("categories", "/categories", { menu_id: menuId });
  const list = usePagedList<Product>(["products"], "/products", { q: dq, category_id: cat, menu_id: menuId, favourites: fav ? "true" : "", include_inactive: inactive ? "true" : "", archived: archived ? "true" : "" }, { enabled: !arrange });
  const favM = useAction<{ id: string; value: boolean }>(["products"], ({ id, value }) => api(`/products/${id}/favourite`, { method: "POST", body: { value } }));
  // Archive, not delete: past orders keep the product; it leaves the till on the next sync (the same action as the product page).
  const remove = useRemove(["products"], (pid: string) => `/products/${pid}`, "Product archived");
  const restore = useAction<string>(["products", "categories"], (pid) => api(`/products/${pid}/restore`, { method: "POST" }), "Product restored: it is back on the till at the next sync");
  const catName = (id: string) => cats.data?.find((c) => c.id === id)?.name ?? "-";
  const total = useMemo(() => (cats.data ?? []).reduce((s, c) => s + (c.product_count ?? 0), 0), [cats.data]);
  const current = cat ? cats.data?.find((c) => c.id === cat) : undefined;
  const grid = view === "grid" && !arrange;
  // A business with no products at all, nothing filtered: say how to start (S7) instead of "No products here".
  const startHere = !list.isLoading && !list.rows.length && !dq && !cat && !fav && !archived && total === 0 ? <MenuStart hasCategories={!!cats.data?.length} onImport={() => setPanel("import")} /> : null;
  // Review 4.4: a column that is empty on every visible row only takes width away from the name.
  const showSku = list.rows.some((p) => p.sku || p.pct_code);
  const showVariants = list.rows.some((p) => p.variants?.length);
  const showMargin = list.rows.some((p) => p.cost);
  const toggleFav = (p: Product) => favM.mutate({ id: p.id, value: !p.is_favourite });
  const download = async () => {
    setDownloading(true);
    try { await downloadMenu(); toast.success("Menu downloaded"); }
    catch (e) { toast.error("Download failed", errorMessage(e)); }
    finally { setDownloading(false); }
  };
  // SPEC Download Menu: the menu as a PDF, one section per category, in the order the till shows.
  const downloadPdf = async () => {
    setDownloading(true);
    try {
      const rows = await allProducts({ menu_id: menuId, include_inactive: inactive ? "true" : "" });
      if (!rows.length) { toast.error("Nothing to download", "No products in this menu yet."); return; }
      const menuName = menuId ? menus.data?.find((m) => m.id === menuId)?.name : undefined;
      const order = new Map((cats.data ?? []).map((c, i) => [c.id, i]));
      const sorted = [...rows].sort((a, b) => (order.get(a.category_id) ?? 999) - (order.get(b.category_id) ?? 999) || a.sort_order - b.sort_order || a.name.localeCompare(b.name));
      const columns = [{ header: "Product", key: "name" }, { header: "Urdu", key: "name_ur" }, { header: "Category", key: "category" }, { header: "Sizes", key: "sizes" }, { header: "Price", key: "price", align: "right" as const }, { header: "Status", key: "status" }];
      exportTablePdf({ title: menuName ? `${menuName} menu` : "Menu", subtitle: `${sorted.length} products`, columns, filename: `menu-${new Date().toISOString().slice(0, 10)}.pdf`,
        rows: sorted.map((p) => ({ name: p.name, name_ur: p.name_ur ?? "", category: catName(p.category_id), sizes: p.variants?.length ? p.variants.map((v) => `${v.name} ${formatMoney(v.price_minor)}`).join(", ") : "", price: formatMoney(p.base_price_minor), status: p.archived_at ? "Archived" : p.active ? (p.show_online ? "Active" : "Till only") : "Inactive" })) });
      toast.success("Menu PDF downloaded");
    } catch (e) { toast.error("Download failed", errorMessage(e)); }
    finally { setDownloading(false); }
  };
  const favTab: FavTab = fav ? "favorites" : "all";
  return (
    <>
      <PageHeader icon={Package} title="Product Catalog" description="Menu items by category with photo cards, favourites and arrange mode. Grid reads like the menu; List is for checking codes and prices." actions={<>
        {/* SPEC buttons in order: Section Recipes | Download Menu | Import JSON | Add Category | Arrange | Add Product (Edit and Delete sit on each card). EasAlpha's extras follow in More. */}
        <Link href="/admin/inventory/recipes"><Button variant="secondary"><BookOpen className="h-4 w-4" /> Section Recipes</Button></Link>
        <Button variant="secondary" onClick={downloadPdf} loading={downloading} title="The menu as a PDF, in till order"><FileText className="h-4 w-4" /> Download Menu</Button>
        <Button variant="secondary" onClick={() => setPanel("import")}><FileJson className="h-4 w-4" /> Import JSON</Button>
        <Button variant="secondary" onClick={() => setPanel("category")}><Plus className="h-4 w-4" /> Add Category</Button>
        <Button variant={arrange ? "soft" : "secondary"} aria-pressed={arrange} disabled={archived} onClick={() => setArrange(!arrange)} title="Drag products into order within a category"><Move className="h-4 w-4" /> Arrange</Button>
        <Link href="/admin/products/catalog/new"><Button><Plus className="h-4 w-4" /> Add Product</Button></Link>
        <OverflowMenu items={[
          { label: "Download JSON", icon: Download, hint: "Every product as a file you can re-import", onSelect: download, disabled: downloading },
          { label: "Display settings", icon: SlidersHorizontal, hint: "Images, prices and inactive products", onSelect: () => setPanel("display") },
          { label: "Product codes", icon: Hash, hint: "SKUs and tax codes in bulk", onSelect: () => setPanel("codes") },
        ]} />
      </>} />
      {/* SPEC filters in order: Menu selector | Search products or categories | Category chips with counts | Favorites | All Products | Grid or list view */}
      <FilterBar>
        <Select className="w-auto" value={menuId} onChange={(e) => { setMenuId(e.target.value); setCat(""); }} aria-label="Menu"><option value="">All menus</option>{menus.data?.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>
        <SearchInput value={q} onChange={setQ} placeholder="Search products or categories" />
        <Checkbox label="Include inactive" checked={inactive} onChange={(e) => setInactiveOverride(e.target.checked)} disabled={archived} />
        <Checkbox label="Archived" checked={archived} onChange={(e) => { setArchived(e.target.checked); if (e.target.checked) setArrange(false); }} />
        {cats.data?.length ? <CategoryChips className="basis-full" cats={dq ? cats.data.filter((c) => c.id === cat || c.name.toLowerCase().includes(dq.toLowerCase())) : cats.data} value={cat} onChange={setCat} /> : null}
        <Tabs<FavTab> value={favTab} onChange={(v) => setFav(v === "favorites")} items={[
          { value: "favorites", label: <span className="flex items-center gap-1.5"><Star className="h-4 w-4 fill-accent text-accent" /> Favorites</span> },
          { value: "all", label: "All Products", count: total },
        ]} />
        {arrange ? <span className="flex items-center gap-1 text-xs text-fg-muted"><Move className="h-3.5 w-3.5" /> {cat ? "Drag rows by the grip; the order saves on drop." : "Choose a category to arrange its products."}</span> : null}
        <Tabs<CatalogView> value={view} onChange={setView} className="ml-auto" items={[
          { value: "grid", label: <span className="flex items-center gap-1.5"><LayoutGrid className="h-4 w-4" /> Grid</span> },
          { value: "list", label: <span className="flex items-center gap-1.5"><List className="h-4 w-4" /> List</span> },
        ]} />
      </FilterBar>
      {grid && current ? <CategoryBanner category={current} /> : null}
      {arrange ? (
        cat ? <ArrangeList key={`${cat}:${inactive}`} categoryId={cat} includeInactive={inactive} showImages={display.data.images} /> : <EmptyState icon={Move} title="Pick a category" hint="Products are arranged inside their category, the same order the till and the website show." />
      ) : list.isLoading ? <Loading /> : grid ? (
        <ProductGrid rows={list.rows} catName={catName} showPrices={display.data.show_prices} onFav={toggleFav} onAnalyse={setAnalyse} onRemove={setDel} onRestore={(p) => restore.mutate(p.id)}
          empty={startHere ?? (archived ? <EmptyState icon={ArchiveRestore} title="No archived products" hint="Products you archive wait here; Restore puts one back on the till and the website." /> : undefined)} />
      ) : startHere ? (
        startHere
      ) : (
        <Table>
          <THead><tr><TH></TH><TH>Name</TH><TH>Category</TH>{showSku ? <TH>SKU</TH> : null}{showVariants ? <TH>Variants</TH> : null}<TH>Status</TH><TH right>Price</TH>{showMargin ? <TH right>Margin</TH> : null}<TH></TH></tr></THead>
          <TBody>
            {list.rows.length ? list.rows.map((p) => (
              <TR key={p.id}>
                <TD className="w-10"><button onClick={() => toggleFav(p)} aria-label={p.is_favourite ? "Remove from favourites" : "Add to favourites"}><Star className={cn("h-4 w-4", p.is_favourite ? "fill-accent text-accent" : "text-fg-muted")} /></button></TD>
                <TD>
                  <span className="flex items-center gap-3">
                    {display.data.images ? <Thumb src={p.image_key} name={p.name} /> : null}
                    <span><Link href={`/admin/products/catalog/${p.id}`} className="font-medium text-primary hover:underline">{p.name}</Link>{p.name_ur ? <span className="ml-2 text-fg-muted">{p.name_ur}</span> : null}</span>
                  </span>
                </TD>
                <TD className="text-fg-secondary">{catName(p.category_id)}</TD>
                {showSku ? <TD className="font-mono text-xs text-fg-secondary">{p.sku ?? "-"}{p.pct_code ? <span className="ml-2 text-fg-muted">PCT {p.pct_code}</span> : null}</TD> : null}
                {showVariants ? <TD className="text-fg-secondary">{p.variants?.length ? p.variants.map((v) => v.name).join(", ") : "-"}</TD> : null}
                <TD><ProductStatus active={p.active} online={p.show_online} archived={!!p.archived_at} /></TD>
                <TD right className="font-medium">{display.data.show_prices ? formatMoney(p.base_price_minor) : "-"}{discountLabel(p.discount_value, p.discount_type) ? <Badge variant="accent" className="ml-2">{discountLabel(p.discount_value, p.discount_type)} off</Badge> : null}</TD>
                {showMargin ? <TD right>{marginLabel(p.cost) ? <Badge variant={marginTone(p.cost) ?? "neutral"}>{marginLabel(p.cost)}</Badge> : <span className="text-fg-muted">-</span>}</TD> : null}
                <TD className="w-24"><span className="flex items-center justify-end"><Button variant="ghost" size="icon-sm" onClick={() => setAnalyse(p)} aria-label={`Analysis for ${p.name}`} title="Product analysis"><TrendingUp className="h-4 w-4" /></Button>{p.archived_at
                  ? <Button variant="ghost" size="icon-sm" onClick={() => restore.mutate(p.id)} aria-label={`Restore ${p.name}`} title="Restore: back on the till and the website"><ArchiveRestore className="h-4 w-4" /></Button>
                  : <Button variant="ghost" size="icon-sm" className="text-danger hover:bg-danger-soft" onClick={() => setDel(p)} aria-label={`Archive ${p.name}`} title="Archive (delete)"><Trash2 className="h-4 w-4" /></Button>}</span></TD>
              </TR>
            )) : <EmptyRow colSpan={6 + (showSku ? 1 : 0) + (showVariants ? 1 : 0) + (showMargin ? 1 : 0)} icon={Package} action={<Link href="/admin/products/catalog/new"><Button size="sm"><Plus className="h-4 w-4" /> Add Product</Button></Link>}>{archived ? "No archived products. Products you archive wait here until you restore them." : dq || cat || fav ? "No products match these filters. Clear the search or pick another category." : "No products yet. Add your first item, or import a menu from Menu tools."}</EmptyRow>}
          </TBody>
        </Table>
      )}
      {!arrange ? <LoadMore cursor={list.nextCursor} onLoad={() => list.fetchNextPage()} loading={list.isFetchingNextPage} /> : null}
      <ImportMenuDialog open={panel === "import"} onClose={() => setPanel(null)} />
      <Dialog open={panel === "category"} onClose={() => setPanel(null)} title="Add Category" size="sm" description="A category groups products on the till and the website. Pictures, Urdu names and stations are set on the Categories page."
        footer={<><Button variant="secondary" onClick={() => setPanel(null)}>Cancel</Button><Button loading={saveCat.isPending} disabled={!newCat.name.trim()} onClick={() => saveCat.mutate({ name: newCat.name.trim(), menu_id: newCat.menu_id || menuId || undefined })}>Save</Button></>}>
        <div className="space-y-3">
          <Field label="Name"><Input value={newCat.name} onChange={(e) => setNewCat({ ...newCat, name: e.target.value })} autoFocus placeholder="Starters, Karahi, Drinks" /></Field>
          <Field label="Menu" hint={newCat.menu_id || menuId ? undefined : "Goes into the default menu"}><Select value={newCat.menu_id || menuId} onChange={(e) => setNewCat({ ...newCat, menu_id: e.target.value })}><option value="">Default menu</option>{menus.data?.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
        </div>
      </Dialog>
      <DisplaySettingsDialog open={panel === "display"} onClose={() => setPanel(null)} />
      <ProductCodesDialog open={panel === "codes"} onClose={() => setPanel(null)} />
      <ProductAnalysisDialog productId={analyse?.id ?? null} open={!!analyse} onClose={() => setAnalyse(null)} />
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} onConfirm={() => del && remove.mutate(del.id, { onSuccess: () => setDel(null) })} title={`Archive ${del?.name ?? "this product"}?`} description="It leaves the till on the next sync; past orders and reports keep it, and so do its barcodes. Tick Archived above to find it again and restore it." confirmLabel="Archive" destructive loading={remove.isPending} />
    </>
  );
}

/** One status pill per product (review 4.4): whether it sells, and where. */
function ProductStatus({ active, online, archived }: { active: boolean; online?: boolean; archived?: boolean }) {
  if (archived) return <Badge variant="warning">Archived</Badge>;
  if (!active) return <Badge>Inactive</Badge>;
  return <Badge variant="success" title={online ? "Sells at the till and on the website" : "Sells at the till only"}>{online ? "Active · Online" : "Active · Till only"}</Badge>;
}

/** The list's small picture: the photo, or the same coloured initials tile the grid uses. */
function Thumb({ src, name }: { src: string | null; name: string }) {
  return <TileImage src={src} name={name} className="h-9 w-9 shrink-0 rounded-md border [&>span]:text-xs" />;
}

/** SPEC Arrange mode for products: every product of one category, drag-and-drop, saved with POST /products/reorder on drop. */
function ArrangeList({ categoryId, includeInactive, showImages }: { categoryId: string; includeInactive: boolean; showImages: boolean }) {
  // GET /products comes newest first whatever order is saved, so the list is put in the saved order here, the one the
  // till shows. 29 Dec 2026 review: it was shown as it came, so the screen opened in the reverse of the till's order
  // and each drop saved creation order with one move, undoing the drop before it.
  const all = useQuery({ queryKey: ["products", "arrange", categoryId, includeInactive], queryFn: () => api<Page<Product>>("/products", { query: { category_id: categoryId, include_inactive: includeInactive ? "true" : "", limit: 200 } }), select: (r) => bySavedOrder(r.data) });
  const reorder = useAction<string[]>(["products"], (ids) => api("/products/reorder", { method: "POST", body: { ids } }), "Order saved");
  const [ordered, setOrdered] = useState<Product[] | null>(null);
  const rows = ordered ?? all.data ?? [];
  // A dropped order stays on screen until the saved list has come back; a save that fails goes back to the saved order
  // at once. Dropped as soon as the save answered, the list showed the order from before the drop until the refetch
  // landed, and a drag begun in that moment sent the old order with one move.
  const landed = all.dataUpdatedAt;
  useEffect(() => { if (!reorder.isPending) setOrdered(null); }, [landed]); // eslint-disable-line react-hooks/exhaustive-deps
  const onDrop = (next: Product[]) => { setOrdered(next); reorder.mutate(next.map((p) => p.id), { onError: () => setOrdered(null) }); };
  if (all.isLoading) return <Loading />;
  return (
    <Table>
      <THead><tr><TH></TH><TH>#</TH><TH>Name</TH><TH>Variants</TH><TH>Status</TH><TH right>Price</TH></tr></THead>
      <TBody>
        {rows.length ? (
          <SortableList items={rows} getId={(p) => p.id} onReorder={onDrop} disabled={reorder.isPending}>
            {(p, i, handle) => (
              <SortableRow key={p.id} handle={handle}>
                <TD className="w-10"><DragHandle handle={handle} /></TD>
                <TD className="w-10 text-fg-muted tabular">{i + 1}</TD>
                <TD><span className="flex items-center gap-3">{showImages ? <Thumb src={p.image_key} name={p.name} /> : null}<span className="font-medium">{p.name}</span></span></TD>
                <TD className="text-fg-secondary">{p.variants?.length ? p.variants.map((v) => v.name).join(", ") : "-"}</TD>
                <TD><ProductStatus active={p.active} online={p.show_online} /></TD>
                <TD right className="font-medium">{formatMoney(p.base_price_minor)}</TD>
              </SortableRow>
            )}
          </SortableList>
        ) : <EmptyRow colSpan={6}>No products in this category.</EmptyRow>}
      </TBody>
    </Table>
  );
}
