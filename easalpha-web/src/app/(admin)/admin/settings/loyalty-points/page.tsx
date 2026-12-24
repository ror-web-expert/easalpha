"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Star, BarChart3, Plus, Pencil, Trash2, Download, Gift } from "lucide-react";
import { api } from "@/lib/api";
import type { LoyaltyRedemptionOptionRef, LoyaltySettings } from "@/lib/types";
import type { LoyaltyCustomerRow, LoyaltyHistoryRow, LoyaltyOverview } from "@/lib/types-settings-web";
import { formatMoney, majorToMinor, minorToMajor } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { usePagedList, useDebounced } from "@/lib/hooks";
import { downloadCsv } from "@/lib/csv";
import { Cards, FilterBar, LoadMore, PageHeader, SearchInput } from "@/components/admin/page";
import { useAction, useRemove, useSave } from "@/components/admin/crud";
import { Badge, Button, ConfirmDialog, Dialog, EmptyRow, Field, Input, Loading, Select, SummaryCard, Switch, Table, TBody, TD, TH, THead, TR, Tabs } from "@/components/ui";
import { ReadOnly } from "@/components/admin/read-only";

// ARFAPOS Settings > Loyalty Points (24 Dec 2026): cards Active Rules | Customers with Points | Total Points Issued |
// Total Points Redeemed; tabs Loyalty Rules, Customer Points, Points History, Redemption Options; Search and Rule status;
// Points report and Create Rule. EasAlpha has two rules (earning and the birthday offer): Create Rule opens the one
// that is still off, Edit opens either.

type Tab = "rules" | "customers" | "history" | "options";
type RuleId = "earn" | "birthday";
interface Form { enabled: boolean; rupees_per_point: string; point_value: string; min_redeem: string; max_redeem_percent: string; birthday_percent: string; birthday_days: string }
interface OptionForm { id?: string; name: string; points: string; kind: "fixed" | "percent" | "free_item"; value: string; product_id: string; active: boolean }
const truthy = (v: unknown) => v === true || v === "true" || v === 1 || v === "1";
const blankOption: OptionForm = { name: "", points: "100", kind: "fixed", value: "100", product_id: "", active: true };
const MOVEMENTS = [{ value: "", label: "All movements" }, { value: "earned", label: "Earned" }, { value: "redeemed", label: "Redeemed" }, { value: "adjusted", label: "Adjusted" }, { value: "reversed", label: "Reversed" }];
const kindVariant = (k: string) => (k === "earn" ? "success" : k === "redeem" ? "info" : k === "adjust" ? "warning" : "neutral");

export default function LoyaltyPage() {
  const [tab, setTab] = useState<Tab>("rules");
  const [search, setSearch] = useState("");
  const [ruleStatus, setRuleStatus] = useState("");
  const [movement, setMovement] = useState("");
  const dq = useDebounced(search, 300);
  const q = useQuery({ queryKey: ["loyalty_settings"], queryFn: () => api<LoyaltySettings>("/loyalty/settings") });
  const overview = useQuery({ queryKey: ["loyalty_overview"], queryFn: () => api<LoyaltyOverview>("/loyalty/overview") });
  const [f, setF] = useState<Form | null>(null);
  useEffect(() => {
    if (!q.data || f) return;
    const s = q.data;
    setF({ enabled: truthy(s.loyalty_enabled), rupees_per_point: String(s.loyalty_rupees_per_point ?? 100), point_value: minorToMajor(Number(s.loyalty_point_value_minor ?? 100)), min_redeem: String(s.loyalty_min_redeem_points ?? 100), max_redeem_percent: String(s.loyalty_max_redeem_percent ?? 50), birthday_percent: String(s.birthday_discount_percent ?? 10), birthday_days: String(s.birthday_offer_days ?? 7) });
  }, [q.data, f]);
  const save = useSave<Record<string, unknown>, LoyaltySettings>(["loyalty_settings", "loyalty_overview"], () => "/loyalty/settings", { method: "PATCH", success: "Loyalty rule saved" });
  const [editing, setEditing] = useState<RuleId | null>(null);
  const customers = usePagedList<LoyaltyCustomerRow>(["loyalty_customers"], "/loyalty/customers", { q: dq || undefined }, { enabled: tab === "customers" });
  const history = usePagedList<LoyaltyHistoryRow>(["loyalty_history"], "/loyalty/history", { movement: movement || undefined, q: dq || undefined }, { enabled: tab === "history" });
  const options = useQuery({ queryKey: ["loyalty_redemption_options"], queryFn: () => api<{ data: LoyaltyRedemptionOptionRef[] }>("/loyalty/redemption_options"), select: (r) => r.data, enabled: tab === "options" });
  const [optForm, setOptForm] = useState<OptionForm | null>(null);
  const [delOpt, setDelOpt] = useState<LoyaltyRedemptionOptionRef | null>(null);
  const saveOpt = useSave<Record<string, unknown>>(["loyalty_redemption_options", "loyalty_overview"], (o) => (o.id ? `/loyalty/redemption_options/${o.id}` : "/loyalty/redemption_options"), { onSuccess: () => setOptForm(null) });
  const removeOpt = useRemove(["loyalty_redemption_options", "loyalty_overview"], (id) => `/loyalty/redemption_options/${id}`, "Option removed");
  const toggleOpt = useAction<{ id: string; active: boolean }>(["loyalty_redemption_options", "loyalty_overview"], ({ id, active }) => api(`/loyalty/redemption_options/${id}`, { method: "PATCH", body: { active } }), "Saved");

  const rules = useMemo(() => {
    if (!f) return [];
    const pv = majorToMinor(f.point_value);
    const rpp = Math.max(1, Number(f.rupees_per_point) || 1);
    const list = [
      { id: "earn" as RuleId, name: "Earn points on paid orders", detail: `1 point per Rs ${rpp} spent, a point worth ${formatMoney(pv)}; redeem from ${f.min_redeem} points, up to ${f.max_redeem_percent}% of a bill`, on: f.enabled },
      { id: "birthday" as RuleId, name: "Birthday offer", detail: `${f.birthday_percent || 0}% one-use coupon by WhatsApp, valid ${f.birthday_days || 0} days`, on: Number(f.birthday_percent) > 0 },
    ];
    return list.filter((r) => (ruleStatus === "on" ? r.on : ruleStatus === "off" ? !r.on : true)).filter((r) => !dq || r.name.toLowerCase().includes(dq.toLowerCase()));
  }, [f, ruleStatus, dq]);

  if (q.isLoading || !f) return <Loading />;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF({ ...f, [k]: v });
  const pv = majorToMinor(f.point_value);
  const submit = () => save.mutate({ id: "x", loyalty_enabled: f.enabled, loyalty_rupees_per_point: Number(f.rupees_per_point) || 100, loyalty_point_value_minor: pv, loyalty_min_redeem_points: Number(f.min_redeem) || 0, loyalty_max_redeem_percent: Number(f.max_redeem_percent) || 0, birthday_discount_percent: Number(f.birthday_percent) || 0, birthday_offer_days: Number(f.birthday_days) || 0 }, { onSuccess: () => setEditing(null) });
  const createRule = () => setEditing(!f.enabled ? "earn" : Number(f.birthday_percent) > 0 ? "earn" : "birthday");
  const o = overview.data;
  const exportHistory = () => downloadCsv("points-history", [{ header: "Date", key: "at" }, { header: "Customer", key: "customer" }, { header: "Movement", key: "kind" }, { header: "Points", key: "points" }, { header: "Balance", key: "balance_after" }, { header: "Order", key: "order" }, { header: "Note", key: "note" }, { header: "By", key: "by" }],
    history.rows.map((r) => ({ ...r, at: formatDateTime(r.at), kind: titleCase(r.kind) })));
  return (
    <ReadOnly>
      <PageHeader icon={Star} title="Loyalty Points" description="Loyalty rules, customer points and redemptions. Points are earned on paid orders for named customers and redeemed as a discount before payment."
        actions={<>
          <Link href="/admin/reports/loyalty-points" className="inline-flex h-10 items-center gap-2 rounded-full border border-primary px-5 text-sm font-medium text-primary hover:bg-primary-soft"><BarChart3 className="h-4 w-4" /> Points report</Link>
          <Button onClick={createRule}><Plus className="h-4 w-4" /> Create Rule</Button>
        </>} />
      <Cards>
        <SummaryCard label="Active Rules" value={o?.active_rules ?? 0} sub={`${o?.redemption_options ?? 0} redemption options`} tone="primary" />
        <SummaryCard label="Customers with Points" value={o?.customers_with_points ?? 0} sub={`${(o?.outstanding ?? 0).toLocaleString()} points outstanding`} tone="info" />
        <SummaryCard label="Total Points Issued" value={(o?.issued ?? 0).toLocaleString()} tone="success" />
        <SummaryCard label="Total Points Redeemed" value={(o?.redeemed ?? 0).toLocaleString()} sub={o?.issued ? `${Math.round(((o.redeemed ?? 0) * 100) / o.issued)}% of issued` : undefined} tone="warning" />
      </Cards>
      <Tabs value={tab} onChange={setTab} className="mb-4" items={[{ value: "rules", label: "Loyalty Rules" }, { value: "customers", label: "Customer Points" }, { value: "history", label: "Points History" }, { value: "options", label: "Redemption Options", count: options.data?.length }]} />
      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder={tab === "rules" ? "Search rules" : "Search customer, phone or khata no"} />
        {tab === "rules" ? <Select className="w-auto" value={ruleStatus} onChange={(e) => setRuleStatus(e.target.value)} aria-label="Rule status"><option value="">Rule status: all</option><option value="on">On</option><option value="off">Off</option></Select> : null}
        {tab === "history" ? <>
          <Select className="w-auto" value={movement} onChange={(e) => setMovement(e.target.value)} aria-label="Movement">{MOVEMENTS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</Select>
          <Button variant="secondary" size="sm" onClick={exportHistory} disabled={!history.rows.length}><Download className="h-4 w-4" /> Export</Button>
        </> : null}
        {tab === "options" ? <Button size="sm" onClick={() => setOptForm(blankOption)}><Plus className="h-4 w-4" /> Add Option</Button> : null}
      </FilterBar>

      {tab === "rules" ? (
        <Table>
          <THead><tr><TH>RULE</TH><TH>HOW IT WORKS</TH><TH>STATUS</TH><TH right>ACTIONS</TH></tr></THead>
          <TBody>
            {rules.length ? rules.map((r) => (
              <TR key={r.id}>
                <TD className="font-medium">{r.name}</TD>
                <TD className="text-fg-secondary">{r.detail}</TD>
                <TD>{r.on ? <Badge variant="success">on</Badge> : <Badge>off</Badge>}</TD>
                <TD right className="whitespace-nowrap">
                  <div className="flex items-center justify-end gap-2">
                    <Switch checked={r.on} onChange={(v) => { if (r.id === "earn") { set("enabled", v); save.mutate({ id: "x", loyalty_enabled: v }); } else setEditing("birthday"); }} label="" />
                    <Button variant="ghost" size="icon-sm" aria-label="Edit rule" onClick={() => setEditing(r.id)}><Pencil className="h-4 w-4" /></Button>
                  </div>
                </TD>
              </TR>
            )) : <EmptyRow colSpan={4}>No rule matches.</EmptyRow>}
          </TBody>
        </Table>
      ) : null}

      {tab === "customers" ? (
        <>
          {customers.isLoading ? <Loading /> : (
            <Table>
              <THead><tr><TH>CUSTOMER</TH><TH>PHONE</TH><TH right>POINTS</TH><TH right>VALUE</TH><TH right>EARNED ALL TIME</TH><TH>LAST MOVEMENT</TH></tr></THead>
              <TBody>
                {customers.rows.length ? customers.rows.map((c) => (
                  <TR key={c.id}>
                    <TD className="font-medium">{c.name}{c.khata_no ? <span className="ml-2 font-mono text-xs text-fg-muted">#{c.khata_no}</span> : null}</TD>
                    <TD className="text-fg-secondary">{c.phone ?? "-"}</TD>
                    <TD right className="font-medium">{c.points.toLocaleString()}</TD>
                    <TD right>{formatMoney(c.value_minor)}</TD>
                    <TD right className="text-fg-secondary">{c.earned_total.toLocaleString()}</TD>
                    <TD className="text-fg-secondary">{c.last_movement_at ? formatDateTime(c.last_movement_at) : "-"}</TD>
                  </TR>
                )) : <EmptyRow colSpan={6}>No customer holds points{dq ? " matching this search" : ""}.</EmptyRow>}
              </TBody>
            </Table>
          )}
          <LoadMore cursor={customers.nextCursor} onLoad={() => customers.fetchNextPage()} loading={customers.isFetchingNextPage} />
        </>
      ) : null}

      {tab === "history" ? (
        <>
          {history.isLoading ? <Loading /> : (
            <Table>
              <THead><tr><TH>DATE</TH><TH>CUSTOMER</TH><TH>MOVEMENT</TH><TH right>POINTS</TH><TH right>BALANCE</TH><TH>ORDER</TH><TH>NOTE</TH><TH>BY</TH></tr></THead>
              <TBody>
                {history.rows.length ? history.rows.map((t) => (
                  <TR key={t.id}>
                    <TD className="text-fg-secondary">{formatDateTime(t.at)}</TD>
                    <TD>{t.customer ?? "-"}</TD>
                    <TD><Badge variant={kindVariant(t.kind)}>{t.kind}</Badge></TD>
                    <TD right className={t.points < 0 ? "text-danger" : "text-success"}>{t.points > 0 ? "+" : ""}{t.points.toLocaleString()}</TD>
                    <TD right>{t.balance_after.toLocaleString()}</TD>
                    <TD className="font-mono text-xs">{t.order ?? "-"}</TD>
                    <TD className="max-w-xs truncate text-fg-secondary" title={t.note ?? undefined}>{t.note ?? "-"}</TD>
                    <TD className="text-fg-secondary">{t.by ?? "-"}</TD>
                  </TR>
                )) : <EmptyRow colSpan={8}>No points movement yet.</EmptyRow>}
              </TBody>
            </Table>
          )}
          <LoadMore cursor={history.nextCursor} onLoad={() => history.fetchNextPage()} loading={history.isFetchingNextPage} />
        </>
      ) : null}

      {tab === "options" ? (
        options.isLoading ? <Loading /> : (
          <Table>
            <THead><tr><TH>OPTION</TH><TH right>POINTS</TH><TH>REWARD</TH><TH>STATUS</TH><TH right>ACTIONS</TH></tr></THead>
            <TBody>
              {options.data?.length ? options.data.map((x) => (
                <TR key={x.id}>
                  <TD className="font-medium">{x.name}</TD>
                  <TD right>{x.points.toLocaleString()}</TD>
                  <TD className="text-fg-secondary">{x.kind === "percent" ? `${x.value}% off` : x.kind === "free_item" ? `Free ${x.product_name ?? "item"}` : `${formatMoney(Math.round(x.value * 100))} off`}</TD>
                  <TD>{x.active ? <Badge variant="success">active</Badge> : <Badge>inactive</Badge>}</TD>
                  <TD right className="whitespace-nowrap">
                    <div className="flex items-center justify-end gap-2">
                    <Switch checked={x.active} onChange={(v) => toggleOpt.mutate({ id: x.id, active: v })} label="" />
                    <Button variant="ghost" size="icon-sm" aria-label="Edit option" onClick={() => setOptForm({ id: x.id, name: x.name, points: String(x.points), kind: x.kind as OptionForm["kind"], value: String(x.value), product_id: x.product_id ?? "", active: x.active })}><Pencil className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="icon-sm" aria-label="Remove option" onClick={() => setDelOpt(x)}><Trash2 className="h-4 w-4 text-danger" /></Button>
                    </div>
                  </TD>
                </TR>
              )) : <EmptyRow colSpan={5} icon={Gift} action={<Button size="sm" onClick={() => setOptForm(blankOption)}><Plus className="h-4 w-4" /> Add Option</Button>}>No redemption options yet. Customers can still redeem points as a discount at the till.</EmptyRow>}
            </TBody>
          </Table>
        )
      ) : null}

      <Dialog open={!!editing} onClose={() => setEditing(null)} title={editing === "birthday" ? "Birthday offer rule" : "Earn points rule"} size="md"
        footer={<><Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button><Button loading={save.isPending} onClick={submit}>Save rule</Button></>}>
        {editing === "earn" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><Switch checked={f.enabled} onChange={(v) => set("enabled", v)} label={f.enabled ? "Rule is on" : "Rule is off"} /></div>
            <Field label="Rupees spent per point" hint="Rs 100 per point means a Rs 2,000 bill earns 20 points"><Input type="number" min={1} className="tabular" value={f.rupees_per_point} onChange={(e) => set("rupees_per_point", e.target.value)} /></Field>
            <Field label="Value of one point (Rs)" hint="What a point is worth when redeemed"><Input type="number" min={0} step="any" className="tabular" value={f.point_value} onChange={(e) => set("point_value", e.target.value)} /></Field>
            <Field label="Minimum points to redeem"><Input type="number" min={0} className="tabular" value={f.min_redeem} onChange={(e) => set("min_redeem", e.target.value)} /></Field>
            <Field label="Max % of a bill paid with points" hint="Caps how much of the subtotal points can cover"><Input type="number" min={0} max={100} className="tabular" value={f.max_redeem_percent} onChange={(e) => set("max_redeem_percent", e.target.value)} /></Field>
            <p className="rounded-md bg-muted px-3 py-2 text-xs text-fg-secondary sm:col-span-2">Example: a Rs 2,000 bill earns <span className="font-medium text-fg">{Math.floor(2000 / Math.max(1, Number(f.rupees_per_point) || 1))} points</span>, worth <span className="font-medium text-fg">{formatMoney(Math.floor(2000 / Math.max(1, Number(f.rupees_per_point) || 1)) * pv)}</span> on a later visit. Walk-in and staff-meal orders never earn points.</p>
          </div>
        ) : editing === "birthday" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Discount %" hint="0% turns the birthday offer off"><Input type="number" min={0} max={100} className="tabular" value={f.birthday_percent} onChange={(e) => set("birthday_percent", e.target.value)} /></Field>
            <Field label="Valid for (days)"><Input type="number" min={1} className="tabular" value={f.birthday_days} onChange={(e) => set("birthday_days", e.target.value)} /></Field>
            <p className="rounded-md bg-muted px-3 py-2 text-xs text-fg-secondary sm:col-span-2">On their birthday, every opted-in customer with a birthday on file gets a {f.birthday_percent || 0}% one-use coupon by WhatsApp, valid {f.birthday_days || 0} days.</p>
          </div>
        ) : null}
      </Dialog>

      <Dialog open={!!optForm} onClose={() => setOptForm(null)} title={optForm?.id ? "Edit redemption option" : "Add Option"} size="md"
        footer={<><Button variant="secondary" onClick={() => setOptForm(null)}>Cancel</Button><Button loading={saveOpt.isPending} disabled={!optForm?.name || !Number(optForm?.points) || (optForm?.kind !== "free_item" && !Number(optForm?.value)) || (optForm?.kind === "free_item" && !optForm.product_id)}
          onClick={() => optForm && saveOpt.mutate({ id: optForm.id, name: optForm.name, points: Number(optForm.points), kind: optForm.kind, value: optForm.kind === "free_item" ? 0 : Number(optForm.value), product_id: optForm.kind === "free_item" ? optForm.product_id : null, active: optForm.active })}>Save</Button></>}>
        {optForm ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" className="sm:col-span-2"><Input value={optForm.name} onChange={(e) => setOptForm({ ...optForm, name: e.target.value })} placeholder="Rs 100 off" autoFocus /></Field>
            <Field label="Points needed"><Input type="number" min={1} className="tabular" value={optForm.points} onChange={(e) => setOptForm({ ...optForm, points: e.target.value })} /></Field>
            <Field label="Reward"><Select value={optForm.kind} onChange={(e) => setOptForm({ ...optForm, kind: e.target.value as OptionForm["kind"] })}><option value="fixed">Rupees off</option><option value="percent">Percent off</option><option value="free_item">Free item</option></Select></Field>
            {optForm.kind === "free_item" ? <ProductField value={optForm.product_id} onChange={(v) => setOptForm({ ...optForm, product_id: v })} /> : <Field label={optForm.kind === "percent" ? "Percent" : "Rupees"}><Input type="number" min={0} step="any" className="tabular" value={optForm.value} onChange={(e) => setOptForm({ ...optForm, value: e.target.value })} /></Field>}
            <div className="flex items-end"><Switch checked={optForm.active} onChange={(v) => setOptForm({ ...optForm, active: v })} label="Active" /></div>
          </div>
        ) : null}
      </Dialog>
      <ConfirmDialog open={!!delOpt} onClose={() => setDelOpt(null)} title="Remove this option?" description={delOpt ? `${delOpt.name} stops showing at the till. Past redemptions keep their discount.` : undefined} confirmLabel="Remove" destructive loading={removeOpt.isPending}
        onConfirm={() => delOpt && removeOpt.mutate(delOpt.id, { onSuccess: () => setDelOpt(null) })} />
    </ReadOnly>
  );
}

function ProductField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const catalog = useQuery({ queryKey: ["catalog"], queryFn: () => api<{ products: { id: string; name: string }[] }>("/catalog") });
  return (
    <Field label="Free item">
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{catalog.isLoading ? "Loading products" : "Pick a product"}</option>
        {(catalog.data?.products ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </Select>
    </Field>
  );
}
