"use client";
// Deduction Health to the ARFAPOS spec (docs/ARFAPOS-ADMIN-SPEC-2026-12-23.md): checks that sales take stock out the
// way they should. Cards Orders | Completed | Orders needing a look; filters Date | Check an order by number; tabs
// Problems, Audit (every order), Unit check; buttons Check again | Advanced tester | Run now | Check | Why? | Retry
// deduction; problem list ORDER | TYPE | TIME | AMOUNT | actions. EasAlpha's safety-net card and status buckets stay.
import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, Play, RotateCw, Search, HelpCircle, FlaskConical, RefreshCw } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import type { DeductionAudit, DeductionHealth, DeductionHealthBucket, DeductionHealthOrder, OrdersPage, RecipeFlag, SafetyNetRunResult } from "@/lib/types";
import type { InvDeductionSummary } from "@/lib/types-inventory-reports";
import { formatDate, formatDateTime, formatTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { rangeLabel } from "@/lib/pdf";
import { formatSignedQty } from "@/lib/units";
import { titleCase } from "@/lib/utils";
import { usePagedList } from "@/lib/hooks";
import { useList } from "@/components/admin/crud";
import { toast } from "@/store/toast";
import { Cards, DateRangePicker, FilterBar, LoadMore, PageHeader, type DateRange, useBusinessToday } from "@/components/admin/page";
import { AUDIT_STATUSES, auditStatusVariant } from "@/components/admin/purchasing";
import { ledgerKindVariant } from "@/components/admin/stock";
import { specStatusVariant } from "@/components/admin/order-helpers";
import { HEALTH_BUCKETS, healthBucketLabel, healthBucketTone, healthProblemCount, parseOrderLookup, safetyNetSentence, safetyNetTriggerLabel } from "@/components/admin/stockreport-helpers";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, Dialog, EmptyRow, Input, KeyValue, Loading, Select, SummaryCard, Table, Tabs, TBody, TD, TH, THead, TR } from "@/components/ui";

const HINTS: Record<string, string> = Object.fromEntries(HEALTH_BUCKETS.map((b) => [b.value, b.hint]));
const HEALTH_KEYS = ["deduction_health", "deduction_audits", "stock_levels", "stock_ledger", "inv_deduction_summary", "recipe_flags"];
type Tab = "problems" | "audit" | "units";
const TABS: { value: Tab; label: string }[] = [{ value: "problems", label: "Problems" }, { value: "audit", label: "Audit (every order)" }, { value: "units", label: "Unit check" }];

export default function DeductionHealthPage() {
  return <Suspense fallback={<Loading />}><DeductionHealthScreen /></Suspense>;
}

function DeductionHealthScreen() {
  const qc = useQueryClient();
  const params = useSearchParams();
  const today = useBusinessToday();
  const [range, setRange] = useState<DateRange | null>(null);
  const r = range ?? { from: today, to: today };
  const [tab, setTab] = useState<Tab>(params.get("tab") === "units" ? "units" : "problems");
  const [bucket, setBucket] = useState<DeductionHealthBucket | "">("");
  const [lookup, setLookup] = useState("");
  const [tester, setTester] = useState(false);
  const [checkedId, setCheckedId] = useState<string | null>(null);
  const health = useQuery({ queryKey: ["deduction_health"], queryFn: () => api<DeductionHealth>("/stock/deduction_health"), refetchInterval: 60_000 });
  const summary = useQuery({ queryKey: ["inv_deduction_summary", r], queryFn: () => api<InvDeductionSummary>("/inventory_reports/deduction_summary", { query: { from: r.from, to: r.to } }) });
  const flags = useList<RecipeFlag>("recipe_flags", "/recipes/flags", {}, tab === "units");
  const auditStatus = bucket && (AUDIT_STATUSES as string[]).includes(bucket) ? bucket : "";
  const list = usePagedList<DeductionAudit>(["deduction_audits"], "/stock/deduction_audits", { status: auditStatus, business_day: r.from === r.to ? r.from : "" }, { enabled: tab === "audit" && bucket !== "never_ran" });
  const invalidate = () => HEALTH_KEYS.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

  const run = useMutation({
    mutationFn: () => api<SafetyNetRunResult>("/stock/safety_net/run", { method: "POST", body: {} }),
    onSuccess: (res) => {
      invalidate();
      if (res.detail?.reason) toast.info("Safety net did not run", res.detail.reason);
      else (res.errors ? toast.error : toast.success)("Safety net ran", `${res.checked} checked, ${res.deducted} deducted${res.errors ? `, ${res.errors} errors` : ""}`);
    },
    onError: (e) => toast.error("Could not run the safety net", errorMessage(e)),
  });
  const retry = useMutation({
    mutationFn: (orderId: string) => api<DeductionHealthOrder>(`/stock/deduction_health/${orderId}/retry`, { method: "POST", body: {} }),
    onSuccess: (res) => {
      invalidate();
      qc.setQueryData(["deduction_health_order", res.order.id], res);
      const latest = res.audits[0];
      (latest && (latest.status === "ok" || latest.status === "partial") ? toast.success : toast.info)(`Retried ${res.order.label}`, latest ? `${titleCase(latest.status)}: ${latest.entries} movements. ${HINTS[latest.status] ?? ""}` : "No audit written");
    },
    onError: (e) => toast.error("Retry failed", errorMessage(e)),
  });
  const check = useMutation({
    mutationFn: async (input: string) => {
      const parsed = parseOrderLookup(input);
      if (!parsed) throw new Error("Type an order serial or id");
      if ("id" in parsed) return parsed.id;
      const page = await api<OrdersPage>("/orders", { query: { q: String(parsed.serial), limit: 1 } });
      const found = page.data[0];
      if (!found) throw new Error(`No order with serial ${parsed.serial}`);
      return found.id;
    },
    onSuccess: (id) => { setCheckedId(id); setTester(false); },
    onError: (e) => toast.error("Order not found", errorMessage(e)),
  });

  const h = health.data;
  const s = summary.data;
  const sn = h?.safety_net;
  const problems = healthProblemCount(h?.buckets);
  const pick = (b: DeductionHealthBucket) => { setBucket((cur) => (cur === b ? "" : b)); setTab("audit"); };
  const checkForm = (
    <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); check.mutate(lookup); }}>
      <div className="relative w-full sm:w-72">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-fg-secondary" />
        <Input className="pl-10 font-mono" value={lookup} onChange={(e) => setLookup(e.target.value)} placeholder="Check an order by number" aria-label="Check an order by number" />
      </div>
      <Button type="submit" variant="secondary" loading={check.isPending} disabled={!lookup.trim()}>Check</Button>
    </form>
  );
  return (
    <>
      <PageHeader icon={ShieldCheck} title="Deduction Health" description="Checks that sales take stock out the way they should: is the safety net running, which orders never deducted, and every stock movement written for any one order."
        actions={<>
          <Button variant="outline" onClick={() => { invalidate(); health.refetch(); summary.refetch(); }} loading={health.isFetching && !health.isLoading}><RefreshCw className="h-4 w-4" /> Check again</Button>
          <Button variant="secondary" onClick={() => setTester(true)}><FlaskConical className="h-4 w-4" /> Advanced tester</Button>
          <Button onClick={() => run.mutate()} loading={run.isPending} disabled={!sn?.enabled} title={sn?.enabled ? "Sweep completed orders whose stock never moved" : "Deduction on sale is off"}><Play className="h-4 w-4" /> Run now</Button>
        </>} />
      <Cards>
        <SummaryCard label="Orders" value={s?.orders ?? 0} sub={rangeLabel(r.from, r.to)} tone="info" />
        <SummaryCard label="Completed" value={s?.completed ?? 0} sub="Paid or closed; only these deduct stock" tone="success" />
        <SummaryCard label="Orders needing a look" value={s?.needing_look ?? 0} sub={s ? `${s.never_deducted} never deducted, ${s.flagged_audits} audits with a problem` : undefined} tone={s?.needing_look ? "danger" : "neutral"} />
      </Cards>
      <Cards>
        {HEALTH_BUCKETS.map((b) => {
          const n = h?.buckets[b.value] ?? 0;
          const active = bucket === b.value;
          return (
            <button key={b.value} type="button" onClick={() => pick(b.value)} aria-pressed={active} title={b.hint} className={`rounded-xl text-left ${active ? "ring-2 ring-primary" : ""}`}>
              <SummaryCard label={b.label} value={n} sub={b.sub} tone={n ? healthBucketTone(b.value) : "neutral"} className="h-full" />
            </button>
          );
        })}
      </Cards>
      <FilterBar>
        <DateRangePicker value={r} onChange={setRange} />
        {checkForm}
        <Tabs value={tab} onChange={setTab} items={[TABS[0], { ...TABS[1], count: problems || undefined }, { ...TABS[2], count: flags.data?.length || undefined }]} />
      </FilterBar>

      {tab === "problems" ? (
        <Card className="mb-6">
          <CardHeader><CardTitle>Problem orders</CardTitle><span className="text-sm text-fg-secondary">Completed orders whose deduction never ran, newest first</span></CardHeader>
          <Table>
            <THead><tr><TH>ORDER</TH><TH>TYPE</TH><TH>TIME</TH><TH right>AMOUNT</TH><TH right>Actions</TH><TH>Day</TH><TH>Status</TH></tr></THead>
            <TBody>
              {health.isLoading ? <EmptyRow colSpan={7}>Loading…</EmptyRow> : h?.problem_orders.length ? h.problem_orders.map((o) => (
                <TR key={o.id}>
                  <TD><button type="button" className="font-mono font-medium text-primary hover:underline" onClick={() => setCheckedId(o.id)}>{o.label}</button></TD>
                  <TD className="text-fg-secondary">{titleCase(o.order_type)}</TD>
                  <TD className="whitespace-nowrap text-fg-secondary">{formatDateTime(o.closed_at ?? o.paid_at)}</TD>
                  <TD right>{formatMoney(o.total_minor)}</TD>
                  <TD right className="whitespace-nowrap">
                    <Button size="sm" variant="ghost" onClick={() => setCheckedId(o.id)}><HelpCircle className="h-4 w-4" /> Why?</Button>
                    <Button size="sm" variant="secondary" className="ml-1" onClick={() => retry.mutate(o.id)} loading={retry.isPending && retry.variables === o.id}><RotateCw className="h-4 w-4" /> Retry deduction</Button>
                  </TD>
                  <TD className="text-fg-secondary">{formatDate(o.business_day)}</TD>
                  <TD><Badge variant={specStatusVariant(o.spec_status)}>{titleCase(o.spec_status)}</Badge></TD>
                </TR>
              )) : <EmptyRow colSpan={7}>Every completed order has moved stock. Nothing to retry.</EmptyRow>}
            </TBody>
          </Table>
        </Card>
      ) : tab === "audit" ? (
        <>
          <FilterBar>
            <Select className="w-auto" value={auditStatus} onChange={(e) => setBucket(e.target.value as DeductionHealthBucket | "")} aria-label="Status"><option value="">Any status</option>{AUDIT_STATUSES.map((st) => <option key={st} value={st}>{titleCase(st)}</option>)}</Select>
            {bucket ? <span className="text-sm text-fg-secondary">filtered to {healthBucketLabel(bucket)}</span> : null}
            {r.from !== r.to ? <span className="text-xs text-fg-muted">Audits list one day at a time; pick a single day to narrow them.</span> : null}
            {bucket ? <Button variant="ghost" size="sm" onClick={() => setBucket("")}>Clear</Button> : null}
          </FilterBar>
          {bucket === "never_ran" ? (
            <p className="rounded-xl border bg-card px-4 py-6 text-center text-sm text-fg-secondary">Orders that never ran have no audit yet. They are the problem orders; Retry deduction or Run now writes one.</p>
          ) : list.isLoading ? <Loading /> : (
            <Table>
              <THead><tr><TH>ORDER</TH><TH>Day</TH><TH>Status</TH><TH right>Entries</TH><TH>Detail</TH><TH>Checked</TH><TH right>Actions</TH></tr></THead>
              <TBody>
                {list.rows.length ? list.rows.map((a) => {
                  const missing = a.detail?.missing ?? [];
                  return (
                    <TR key={a.id}>
                      <TD><button type="button" className="font-mono font-medium text-primary hover:underline" onClick={() => setCheckedId(a.order_id)}>{a.order_label}</button></TD>
                      <TD className="text-fg-secondary">{formatDate(a.business_day)}</TD>
                      <TD><Badge variant={auditStatusVariant(a.status)} title={HINTS[a.status]}>{titleCase(a.status)}</Badge></TD>
                      <TD right>{a.entries}</TD>
                      <TD className="text-sm text-fg-secondary">
                        {missing.length ? <span>No recipe: <span className="text-fg">{missing.join(", ")}</span></span> : a.detail?.error ? <span className="text-danger">{String(a.detail.error)}</span> : HINTS[a.status] ?? ""}
                        {missing.length ? <Link href="/admin/inventory/recipes" className="ml-2 text-xs text-primary hover:underline">Add recipes</Link> : null}
                      </TD>
                      <TD className="whitespace-nowrap text-fg-secondary">{formatDateTime(a.checked_at)}</TD>
                      <TD right className="whitespace-nowrap">
                        <Button size="sm" variant="ghost" onClick={() => setCheckedId(a.order_id)}><HelpCircle className="h-4 w-4" /> Why?</Button>
                        {a.status === "missing" || a.status === "partial" || a.status === "error" || a.status === "skipped" ? <Button size="sm" variant="ghost" onClick={() => retry.mutate(a.order_id)} loading={retry.isPending && retry.variables === a.order_id}><RotateCw className="h-4 w-4" /> Retry deduction</Button> : null}
                      </TD>
                    </TR>
                  );
                }) : <EmptyRow colSpan={7}>No audits match.</EmptyRow>}
              </TBody>
            </Table>
          )}
          {bucket !== "never_ran" ? <LoadMore cursor={list.nextCursor} onLoad={() => list.fetchNextPage()} loading={list.isFetchingNextPage} /> : null}
        </>
      ) : (
        <Card className="mb-6">
          <CardHeader><CardTitle>Unit check</CardTitle><span className="text-sm text-fg-secondary">Recipe lines that use far more of an ingredient than other recipes do, usually a unit typed wrong</span></CardHeader>
          {flags.isLoading ? <Loading /> : (
            <Table>
              <THead><tr><TH>RECIPE</TH><TH>INGREDIENT</TH><TH right>THIS RECIPE</TH><TH right>TYPICAL</TH><TH>WHAT TO CHECK</TH></tr></THead>
              <TBody>
                {flags.data?.length ? flags.data.map((f) => (
                  <TR key={`${f.recipe_id}-${f.stock_item_id}`}>
                    <TD><Link href={`/admin/inventory/recipes/${f.recipe_id}`} className="font-medium text-primary hover:underline">{f.recipe}</Link></TD>
                    <TD><Link href={`/admin/inventory/items/${f.stock_item_id}`} className="text-primary hover:underline">{f.item}</Link></TD>
                    <TD right className="font-medium text-danger">{formatSignedQty(f.quantity, f.unit).replace(/^\+/, "")}</TD>
                    <TD right className="text-fg-secondary">{formatSignedQty(f.typical, f.unit).replace(/^\+/, "")}</TD>
                    <TD className="max-w-md text-sm text-fg-secondary">{f.message}</TD>
                  </TR>
                )) : <EmptyRow colSpan={5}>Every recipe&apos;s units look consistent.</EmptyRow>}
              </TBody>
            </Table>
          )}
        </Card>
      )}

      <Card className="mb-6">
        <CardHeader>
          <div className="flex items-center gap-3">
            <CardTitle>Safety net</CardTitle>
            {sn ? <Badge variant={!sn.enabled ? "neutral" : sn.running ? "success" : "warning"}>{!sn.enabled ? "Deduction off" : sn.running ? "Running" : "Not running"}</Badge> : null}
            {sn?.pending ? <Badge variant="warning">{sn.pending} pending</Badge> : null}
          </div>
        </CardHeader>
        <CardBody className="grid gap-4 text-sm md:grid-cols-2">
          <div>
            <div className="font-medium">{safetyNetSentence(sn)}</div>
            <p className="mt-1 text-fg-secondary">The till deducts once, at completion. If that call is lost, this job sweeps every {sn?.interval_minutes ?? 10} minutes, finds completed orders from the last {sn?.lookback_days ?? 14} days whose stock never moved and deducts them dated to the day the order was sold, never twice.</p>
          </div>
          <KeyValue items={[
            { label: "Last run", value: sn?.last_run_at ? `${formatDateTime(sn.last_run_at)}${sn.last_trigger ? ` · ${safetyNetTriggerLabel(sn.last_trigger)}` : ""}` : "Never" },
            { label: "Checked / deducted / errors", value: sn?.last_run_at ? `${sn.last_checked ?? 0} / ${sn.last_deducted ?? 0} / ${sn.last_errors ?? 0}` : "-" },
            { label: "Next run", value: sn?.next_run_at ? formatTime(sn.next_run_at) : sn?.enabled ? "On the next sweep" : "Deduction on sale is off" },
            { label: "Pending orders", value: sn?.pending ?? 0 },
          ]} />
        </CardBody>
      </Card>

      <Dialog open={tester} onClose={() => setTester(false)} title="Advanced tester" description="Look up any order by serial, #number or id and see every audit and stock movement written for it; then retry its deduction if it needs one.">
        <div className="space-y-3 pb-2">
          {checkForm}
          <p className="text-xs text-fg-muted">A retry can never deduct twice: lines already in step stay as they are, and a line that found no recipe when it was checked is tried again.</p>
        </div>
      </Dialog>
      <OrderCheckDialog orderId={checkedId} onClose={() => setCheckedId(null)} onRetry={(id) => retry.mutate(id)} retrying={retry.isPending} />
    </>
  );
}

function OrderCheckDialog({ orderId, onClose, onRetry, retrying }: { orderId: string | null; onClose: () => void; onRetry: (id: string) => void; retrying: boolean }) {
  const q = useQuery({ queryKey: ["deduction_health_order", orderId], queryFn: () => api<DeductionHealthOrder>(`/stock/deduction_health/${orderId}`), enabled: !!orderId });
  const d = q.data;
  const o = d?.order;
  const canRetry = o?.spec_status === "completed";
  return (
    <Dialog open={!!orderId} onClose={onClose} size="xl" title={o ? `Order ${o.label}` : "Checking order"} description={o ? `${formatDate(o.business_day)} · ${titleCase(o.order_type)} · ${formatMoney(o.total_minor)}` : undefined}
      footer={<>
        {o ? <Link href={`/admin/orders?q=${encodeURIComponent(o.label)}`}><Button variant="secondary">Open in Orders</Button></Link> : null}
        <Button onClick={() => o && onRetry(o.id)} loading={retrying} disabled={!canRetry} title={canRetry ? "Run the deduction again; it can never double-deduct" : "Only a completed order deducts stock"}><RotateCw className="h-4 w-4" /> Retry deduction</Button>
      </>}>
      {q.isLoading ? <Loading /> : q.isError ? <p className="py-6 text-center text-sm text-danger">{errorMessage(q.error)}</p> : d && o ? (
        <div className="space-y-5 pb-2">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge variant={specStatusVariant(o.spec_status)}>{titleCase(o.spec_status)}</Badge>
            <Badge variant={d.stock_deducted_at ? "success" : "danger"}>{d.stock_deducted_at ? `Stock deducted ${formatDateTime(d.stock_deducted_at)}` : "Stock not deducted"}</Badge>
            <span className="text-fg-secondary">{o.item_count} items · completed {formatDateTime(o.closed_at ?? o.paid_at) || "-"}</span>
          </div>
          <section>
            <h3 className="mb-2 text-sm font-medium">Why: audits</h3>
            <Table>
              <THead><tr><TH>Status</TH><TH right>Entries</TH><TH>Detail</TH><TH>Checked</TH></tr></THead>
              <TBody>
                {d.audits.length ? d.audits.map((a) => (
                  <TR key={a.id}>
                    <TD><Badge variant={auditStatusVariant(a.status)}>{titleCase(a.status)}</Badge></TD>
                    <TD right>{a.entries}</TD>
                    <TD className="text-sm text-fg-secondary">{a.detail?.missing?.length ? `No recipe: ${a.detail.missing.join(", ")}` : a.detail?.error ? <span className="text-danger">{String(a.detail.error)}</span> : HINTS[a.status] ?? ""}</TD>
                    <TD className="whitespace-nowrap text-fg-secondary">{formatDateTime(a.checked_at)}</TD>
                  </TR>
                )) : <EmptyRow colSpan={4}>The deduction never ran for this order.</EmptyRow>}
              </TBody>
            </Table>
          </section>
          <section>
            <h3 className="mb-2 text-sm font-medium">Stock movements</h3>
            <Table>
              <THead><tr><TH>When</TH><TH>Kind</TH><TH>Item</TH><TH>Section</TH><TH right>Change</TH><TH right>Before → after</TH><TH right>Value</TH></tr></THead>
              <TBody>
                {d.movements.length ? d.movements.map((e) => (
                  <TR key={e.id}>
                    <TD className="whitespace-nowrap text-fg-secondary">{formatDateTime(e.occurred_at)}</TD>
                    <TD><Badge variant={ledgerKindVariant(e.kind)}>{titleCase(e.kind)}</Badge></TD>
                    <TD className="font-medium">{e.item_name}</TD>
                    <TD className="text-fg-secondary">{e.section_name ?? "-"}</TD>
                    <TD right className={Number(e.quantity) < 0 ? "text-danger" : "text-success"}>{formatSignedQty(e.quantity, e.unit_code)}</TD>
                    <TD right className="whitespace-nowrap text-fg-secondary">{formatSignedQty(e.before_qty, e.unit_code).replace(/^\+/, "")} → {formatSignedQty(e.after_qty, e.unit_code).replace(/^\+/, "")}</TD>
                    <TD right>{formatMoney(e.value_minor)}</TD>
                  </TR>
                )) : <EmptyRow colSpan={7}>No stock movement was written for this order.</EmptyRow>}
              </TBody>
            </Table>
          </section>
        </div>
      ) : null}
    </Dialog>
  );
}
