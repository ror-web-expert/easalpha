"use client";
// ARFAPOS spec "Tables Management": cards Total Tables | Available | Occupied | Total Capacity (+ Maintenance); filters Search |
// Status | Location | Grid or list view; buttons Add Table | Export | Edit | Delete; table card Number | Name | Status | Seats |
// Location. EasAlpha's floor plan editor stays as the third view.
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Armchair, Download, Grid3X3, LayoutGrid, List, Map, MapPin, Pencil, Plus, Save, SlidersHorizontal, Trash2 } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import type { DiningTable, Floor } from "@/lib/types";
import { cn, titleCase } from "@/lib/utils";
import { downloadCsv } from "@/lib/csv";
import { useLocalState } from "@/lib/hooks";
import { Cards, FilterBar, PageHeader, SearchInput } from "@/components/admin/page";
import { useRemove, useSave } from "@/components/admin/crud";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, ConfirmDialog, Dialog, EmptyRow, EmptyState, Field, Input, Loading, Select, SummaryCard, Table, Tabs, TBody, TD, TH, THead, TR, tableStatusVariant } from "@/components/ui";
import { toast } from "@/store/toast";
import { FloorPlanEditor } from "@/components/admin/floor-plan-editor";
import { DEFAULT_SIZE, autoArrange, firstFreeSpot } from "@/components/admin/floor-plan";

interface TableForm { id?: string; code: string; name: string; seats: number; floor_id: string; location: string; status?: string }
// SPEC table statuses: Available, Occupied, Reserved or Maintenance (bill_requested is set by the QR flow).
const TABLE_STATUSES = ["available", "occupied", "reserved", "bill_requested", "maintenance"];
type Pos = { x: number; y: number; w: number; h: number };
type View = "grid" | "list" | "plan";
const FILTER_STATUSES = ["available", "occupied", "reserved", "maintenance"];

export default function TablesPage() {
  const qc = useQueryClient();
  const floors = useQuery({ queryKey: ["floors"], queryFn: () => api<{ data: Floor[]; unassigned: DiningTable[] }>("/tables/floors") });
  const tables = useQuery({ queryKey: ["tables"], queryFn: () => api<{ data: DiningTable[]; summary: { total: number; available: number; occupied: number; seats: number } }>("/tables") });
  const [floorId, setFloorId] = useState<string>("");
  const [positions, setPositions] = useState<Record<string, Pos>>({});
  const [dirty, setDirty] = useState(false);
  const [form, setForm] = useState<TableForm | null>(null);
  const [floorName, setFloorName] = useState<string | null>(null);
  const [del, setDel] = useState<DiningTable | null>(null);
  const [saving, setSaving] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  // Tables saved without a position used to stack at the top-left corner, so only the last one showed on the plan.
  // They now wait in a "Not placed yet" tray until placed (or arranged) and saved.
  const [placedLocally, setPlacedLocally] = useState<Set<string>>(new Set());
  const [view, setView] = useLocalState<View>("tables.view", "grid");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [location, setLocation] = useState("");
  const saveTable = useSave<TableForm>(["tables", "floors"], (f) => (f.id ? `/tables/${f.id}` : "/tables"), { onSuccess: () => setForm(null) });
  const saveFloor = useSave<{ name: string }>(["floors"], () => "/tables/floors", { onSuccess: () => setFloorName(null), success: "Floor added" });
  const removeTable = useRemove(["tables", "floors"], (id) => `/tables/${id}`);
  const all = useMemo(() => tables.data?.data ?? [], [tables.data]);
  const floorList = useMemo(() => floors.data?.data ?? [], [floors.data]);
  useEffect(() => { if (!floorId && floorList.length) setFloorId(floorList[0].id); }, [floorList, floorId]);
  useEffect(() => {
    const p: Record<string, Pos> = {};
    all.forEach((t) => { if (t.position) p[t.id] = { x: t.position.x ?? 0, y: t.position.y ?? 0, w: t.position.w ?? 2, h: t.position.h ?? 2 }; });
    setPositions(p); setDirty(false); setPlacedLocally(new Set());
  }, [tables.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = all.filter((t) => (floorId === "none" ? !t.floor_id : t.floor_id === floorId));
  const placed = shown.filter((t) => positions[t.id]);
  const unplaced = shown.filter((t) => !positions[t.id]);
  const placeOne = (id: string) => { setPositions((p) => ({ ...p, [id]: firstFreeSpot(placed.map((t) => p[t.id]).filter(Boolean)) })); setPlacedLocally((s) => new Set(s).add(id)); setDirty(true); };
  const arrangeAll = () => {
    const rects = autoArrange(shown.map((t) => positions[t.id] ?? DEFAULT_SIZE));
    setPositions((p) => { const n = { ...p }; shown.forEach((t, i) => { n[t.id] = rects[i]; }); return n; });
    setPlacedLocally(new Set(shown.map((t) => t.id))); setDirty(true);
  };
  const saveLayout = async () => {
    setSaving(true);
    try {
      await api("/tables/layout", { method: "PUT", body: { tables: placed.map((t) => ({ id: t.id, position: positions[t.id], floor_id: t.floor_id })) } });
      toast.success("Layout saved"); setDirty(false); qc.invalidateQueries({ queryKey: ["tables"] });
    } catch (e) { toast.error("Could not save layout", errorMessage(e)); }
    finally { setSaving(false); }
  };
  const setPos = (id: string, k: keyof Pos, v: number) => { setPositions((p) => ({ ...p, [id]: { ...p[id], [k]: v } })); setDirty(true); };
  const s = tables.data?.summary;
  const locations = useMemo(() => Array.from(new Set(all.map((t) => t.location).filter((l): l is string => !!l))).sort(), [all]);
  const floorLabel = (id: string | null) => floorList.find((f) => f.id === id)?.name ?? "";
  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase();
    return all.filter((t) => (!status || t.status === status) && (!location || t.location === location) && (!n || t.code.toLowerCase().includes(n) || (t.name ?? "").toLowerCase().includes(n) || (t.location ?? "").toLowerCase().includes(n)));
  }, [all, q, status, location]);
  const editForm = (t: DiningTable): TableForm => ({ id: t.id, code: t.code, name: t.name ?? "", seats: t.seats, floor_id: t.floor_id ?? "", location: t.location ?? "", status: t.status });
  const exportCsv = () => downloadCsv(`tables-${new Date().toISOString().slice(0, 10)}.csv`, [{ header: "Number", key: "code" }, { header: "Name", key: "name" }, { header: "Status", key: "status" }, { header: "Seats", key: "seats" }, { header: "Location", key: "location" }, { header: "Floor", key: "floor" }],
    filtered.map((t) => ({ code: t.code, name: t.name ?? "", status: titleCase(t.status), seats: t.seats, location: t.location ?? "", floor: floorLabel(t.floor_id) })));
  const rowButtons = (t: DiningTable) => (
    <>
      <Button variant="ghost" size="icon-sm" onClick={() => setForm(editForm(t))} aria-label="Edit" title="Edit"><Pencil className="h-4 w-4" /></Button>
      <Button variant="ghost" size="icon-sm" onClick={() => setDel(t)} aria-label="Delete" title="Delete"><Trash2 className="h-4 w-4 text-danger" /></Button>
    </>
  );
  return (
    <>
      <PageHeader icon={Grid3X3} title="Tables Management" description="Restaurant tables and seating. The floor plan view positions tables on a grid; the till shows that plan for dine-in." actions={<>
        <Button onClick={() => setForm({ code: "", name: "", seats: 4, floor_id: floorId === "none" ? "" : floorId, location: "" })}><Plus className="h-4 w-4" /> Add Table</Button>
        <Button variant="secondary" onClick={exportCsv} disabled={!filtered.length}><Download className="h-4 w-4" /> Export</Button>
        <Button variant="secondary" onClick={() => setFloorName("")}><Plus className="h-4 w-4" /> Floor</Button>
        {view === "plan" ? <span title={dirty ? "Save the new positions" : "Nothing to save yet: drag a table, resize it or place one first"}><Button onClick={saveLayout} loading={saving} disabled={!dirty}><Save className="h-4 w-4" /> {dirty ? "Save layout" : "Layout saved"}</Button></span> : null}
      </>} />
      <Cards>
        <SummaryCard label="Total Tables" value={s?.total ?? 0} sub={`${floorList.length} ${floorList.length === 1 ? "floor" : "floors"}`} />
        <SummaryCard label="Available" value={s?.available ?? 0} tone="success" />
        <SummaryCard label="Occupied" value={s?.occupied ?? 0} tone="warning" />
        <SummaryCard label="Total Capacity" value={s?.seats ?? 0} sub="seats" tone="info" />
        <SummaryCard label="Maintenance" value={all.filter((t) => t.status === "maintenance").length} sub="Out of service" tone="neutral" />
      </Cards>
      <FilterBar>
        <SearchInput value={q} onChange={setQ} placeholder="Search" />
        <Select className="w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">All statuses</option>{FILTER_STATUSES.map((st) => <option key={st} value={st}>{titleCase(st)}</option>)}</Select>
        <Select className="w-auto" value={location} onChange={(e) => setLocation(e.target.value)} aria-label="Location"><option value="">All locations</option>{locations.map((l) => <option key={l} value={l}>{l}</option>)}</Select>
        <Tabs<View> value={view} onChange={setView} className="ml-auto" items={[
          { value: "grid", label: <span className="flex items-center gap-1.5"><LayoutGrid className="h-4 w-4" /> Grid</span> },
          { value: "list", label: <span className="flex items-center gap-1.5"><List className="h-4 w-4" /> List</span> },
          { value: "plan", label: <span className="flex items-center gap-1.5"><Map className="h-4 w-4" /> Floor plan</span> },
        ]} />
      </FilterBar>
      {tables.isLoading ? <Loading /> : view === "grid" ? (
        filtered.length ? (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
            {filtered.map((t) => (
              <div key={t.id} className={cn("flex flex-col rounded-2xl border bg-card p-4 transition-shadow hover:shadow-[var(--shadow-pop)]", t.status === "maintenance" && "opacity-80")}>
                <div className="flex items-start justify-between gap-2">
                  <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-primary-soft text-base font-bold text-primary-ink">{t.code}</div>
                  <Badge variant={tableStatusVariant(t.status)}>{titleCase(t.status)}</Badge>
                </div>
                <h3 className="mt-3 truncate text-[15px] font-semibold text-heading">{t.name || `Table ${t.code}`}</h3>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-secondary">
                  <span className="flex items-center gap-1"><Armchair className="h-3.5 w-3.5" /> {t.seats} seats</span>
                  <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> {t.location || floorLabel(t.floor_id) || "No location"}</span>
                </div>
                <div className="mt-3 flex items-center justify-end border-t pt-1.5">{rowButtons(t)}</div>
              </div>
            ))}
          </div>
        ) : <EmptyState icon={Grid3X3} title={all.length ? "No tables match" : "No tables yet"} hint={all.length ? "Clear the search or pick another status or location." : "Add a table with Add Table; the floor plan view places it for the till."} />
      ) : view === "list" ? (
        <Table>
          <THead><tr><TH>Number</TH><TH>Name</TH><TH>Status</TH><TH right>Seats</TH><TH>Location</TH><TH>Floor</TH><TH right>Actions</TH></tr></THead>
          <TBody>
            {filtered.length ? filtered.map((t) => (
              <TR key={t.id}>
                <TD className="font-semibold">{t.code}</TD>
                <TD>{t.name ?? "-"}</TD>
                <TD><Badge variant={tableStatusVariant(t.status)}>{titleCase(t.status)}</Badge></TD>
                <TD right>{t.seats}</TD>
                <TD className="text-fg-secondary">{t.location ?? "-"}</TD>
                <TD className="text-fg-secondary">{floorLabel(t.floor_id) || "-"}</TD>
                <TD right className="whitespace-nowrap">{rowButtons(t)}</TD>
              </TR>
            )) : <EmptyRow colSpan={7} icon={Grid3X3}>{all.length ? "No tables match these filters." : "No tables yet. Add one with Add Table."}</EmptyRow>}
          </TBody>
        </Table>
      ) : floors.isLoading ? <Loading /> : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-fg-secondary">
            <span>Legend:</span>
            {TABLE_STATUSES.map((st) => <Badge key={st} variant={tableStatusVariant(st)}>{titleCase(st)}</Badge>)}
            <span className="ml-auto">{floorList.length} {floorList.length === 1 ? "floor" : "floors"}</span>
          </div>
          <Tabs value={floorId} onChange={setFloorId} items={[...floorList.map((f) => ({ value: f.id, label: f.name, count: all.filter((t) => t.floor_id === f.id).length })), { value: "none", label: "Unassigned", count: all.filter((t) => !t.floor_id).length }]} className="mb-4 w-fit" />
          <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
            <Card>
              <CardHeader>
                <CardTitle>Floor plan</CardTitle>
                <div className="flex items-center gap-2">
                  <span className="hidden text-xs text-fg-muted sm:inline">Drag to move · drag the corner to resize</span>
                  {shown.length ? <Button variant="secondary" size="sm" onClick={arrangeAll}><LayoutGrid className="h-4 w-4" /> Auto arrange</Button> : null}
                <Button variant="secondary" size="sm" onClick={() => setForm({ code: "", name: "", seats: 4, floor_id: floorId === "none" ? "" : floorId, location: "" })}><Plus className="h-4 w-4" /> Table</Button>
                </div>
              </CardHeader>
              <CardBody className="space-y-3">
                {unplaced.length ? (
                  <div className="rounded-lg border border-dashed border-warning bg-warning-soft/40 p-3">
                    <div className="mb-2 text-sm font-medium text-warning-ink">Not placed yet ({unplaced.length})</div>
                    <div className="flex flex-wrap gap-2">
                      {unplaced.map((t) => <button key={t.id} type="button" onClick={() => placeOne(t.id)} className="inline-flex min-h-10 items-center gap-1.5 rounded-md border border-dashed bg-card px-3 text-sm font-medium hover:border-primary"><Plus className="h-3.5 w-3.5" /> Place {t.code}</button>)}
                    </div>
                  </div>
                ) : null}
                {shown.length ? <FloorPlanEditor tables={placed} positions={positions} onChange={(id, r) => { setPositions((p) => ({ ...p, [id]: r })); setDirty(true); }} />
                  : <div className="rounded-lg border bg-muted/40 py-10 text-center text-sm text-fg-muted">No tables on this floor. Add one with + Table.</div>}
                {placedLocally.size ? <p className="text-xs text-fg-muted">Placed tables are saved when you press Save layout.</p> : null}
              </CardBody>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Tables</CardTitle>
                <Button variant="ghost" size="sm" onClick={() => setAdvanced((a) => !a)} aria-expanded={advanced}><SlidersHorizontal className="h-4 w-4" /> {advanced ? "Hide positions" : "Advanced"}</Button>
              </CardHeader>
              <CardBody className="space-y-3">
                {shown.map((t) => {
                  const p = positions[t.id];
                  return (
                    <div key={t.id} className="rounded-md border p-2">
                      <div className="flex items-center justify-between">
                        <button className="text-sm font-semibold text-primary hover:underline" onClick={() => setForm(editForm(t))}>{t.code}{t.name ? ` · ${t.name}` : ""}</button>
                        <Button variant="ghost" size="icon-sm" onClick={() => setDel(t)} aria-label="Remove"><Trash2 className="h-4 w-4 text-danger" /></Button>
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 text-xs text-fg-muted">{t.seats} seats · <Badge variant={tableStatusVariant(t.status)}>{titleCase(t.status)}</Badge>{!p ? <Badge variant="warning">not placed</Badge> : null}</div>
                      {advanced && p ? (
                        <div className="mt-2 grid grid-cols-4 gap-1">
                          {([["x", "Column"], ["y", "Row"], ["w", "Width"], ["h", "Height"]] as const).map(([k, label]) => (
                            <label key={k} className="text-[11px] text-fg-muted">{label}<Input type="number" min={k === "w" || k === "h" ? 1 : 0} className="h-8 px-2 text-xs" value={p[k] + (k === "x" || k === "y" ? 1 : 0)} onChange={(e) => setPos(t.id, k, Math.max(k === "w" || k === "h" ? 1 : 0, Number(e.target.value) - (k === "x" || k === "y" ? 1 : 0)))} /></label>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
                {!shown.length ? <p className="text-sm text-fg-muted">Add a table to this floor.</p> : null}
              </CardBody>
            </Card>
          </div>
        </>
      )}
      <Dialog open={!!form} onClose={() => setForm(null)} title={form?.id ? "Edit table" : "Add Table"} size="sm"
        footer={<><Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button><Button loading={saveTable.isPending} disabled={!form?.code} onClick={() => form && saveTable.mutate({ ...form, floor_id: form.floor_id || (null as unknown as string) })}>Save</Button></>}>
        {form ? (
          <div className="space-y-3">
            <Field label="Code" hint="Short, e.g. T1, A4"><Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} autoFocus /></Field>
            <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Seats"><Input type="number" min={1} value={form.seats} onChange={(e) => setForm({ ...form, seats: Number(e.target.value) })} /></Field>
            <Field label="Floor"><Select value={form.floor_id} onChange={(e) => setForm({ ...form, floor_id: e.target.value })}><option value="">Unassigned</option>{floorList.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</Select></Field>
            <Field label="Location"><Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="Window, terrace…" /></Field>
            {form.id ? <Field label="Status" hint="Maintenance takes the table out of service on the till and the QR menu"><Select value={form.status ?? "available"} onChange={(e) => setForm({ ...form, status: e.target.value })}>{TABLE_STATUSES.map((st) => <option key={st} value={st}>{titleCase(st)}</option>)}</Select></Field> : null}
          </div>
        ) : null}
      </Dialog>
      <Dialog open={floorName !== null} onClose={() => setFloorName(null)} title="New floor" size="sm" footer={<><Button variant="secondary" onClick={() => setFloorName(null)}>Cancel</Button><Button loading={saveFloor.isPending} disabled={!floorName} onClick={() => saveFloor.mutate({ name: floorName! })}>Add</Button></>}>
        <Field label="Name"><Input value={floorName ?? ""} onChange={(e) => setFloorName(e.target.value)} placeholder="Ground, Rooftop, Family hall" autoFocus /></Field>
      </Dialog>
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} onConfirm={() => { if (del) removeTable.mutate(del.id, { onSuccess: () => setDel(null) }); }} title={`Delete table ${del?.code}?`} description="A table with an open order cannot be deleted." confirmLabel="Delete" destructive loading={removeTable.isPending} />
    </>
  );
}
