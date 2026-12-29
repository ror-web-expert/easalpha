"use client";
// SPEC "Purchasing, suppliers and expenses" > Expenses: category and subcategory, payment method and source (till or
// admin) filters with a date range; total, average, count and category count; PDF and CSV export; categories managed
// from the same screen (Categories button). Overheads and cost per order are kept as extras from the earlier build.
// ARFAPOS spec "Expense Management" (24 Dec 2026): cards Total Expenses | Avg Expense | Total Count | Categories; filters
// Search expenses | Date | Filters | View switch (list, document, chart); buttons Export PDF | Export CSV | Categories | Add Expense.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Banknote, Plus, Ban, Gauge, Download, FileText, SlidersHorizontal, List, ScrollText, BarChart3, LayoutGrid, ArrowLeft } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import type { Expense, ExpenseSummary, PaymentMethod } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { cn, titleCase } from "@/lib/utils";
import { usePagedList, useDebounced } from "@/lib/hooks";
import { exportTablePdf } from "@/lib/pdf";
import { Cards, DateRangePicker, FilterBar, LoadMore, PageHeader, SearchInput, useBusinessToday, type DateRange } from "@/components/admin/page";
import { BarsChart } from "@/components/charts/charts";
import { useAuthStore } from "@/store/auth";
import { useList, useSave } from "@/components/admin/crud";
import { CategoryOptions, useExpenseCategories } from "@/components/admin/delivery";
import { downloadFile } from "@/components/admin/phase3";
import { ExpenseCategoriesManager } from "@/components/admin/expenses-categories";
import { EXPENSE_SOURCES, pdfRow, sourceLabel, splitCategory, subcategoriesOf, totalsFooter } from "@/components/admin/expenses-helpers";
import { useApproval } from "@/components/approval";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, Checkbox, Dialog, EmptyRow, Field, Input, Loading, MoneyInput, Select, SummaryCard, Table, Tabs, TBody, TD, TH, THead, TR, Textarea } from "@/components/ui";
import { expenseTotals, statementLabels } from "@/components/admin/expenses-helpers";
import { toast } from "@/store/toast";

interface Form { category_id: string; amount_minor: number; method_code: string; spent_on: string; paid_to: string; note: string }
type Tab = "expenses" | "categories";
type View = "list" | "document" | "chart";
const PDF_COLUMNS = [
  { header: "Expense", key: "label" }, { header: "Date", key: "spent_on" }, { header: "Category", key: "category" }, { header: "Sub-category", key: "subcategory" },
  { header: "Method", key: "method" }, { header: "Source", key: "source" }, { header: "Paid to", key: "paid_to" }, { header: "Note", key: "note" },
  { header: "Amount", key: "amount", align: "right" as const }, { header: "Status", key: "status" },
];

export default function ExpensesPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>("expenses");
  const [view, setView] = useState<View>("list");
  // SPEC Filters: the category, method and source selects fold away until asked for.
  const [moreFilters, setMoreFilters] = useState(false);
  const today = useBusinessToday();
  const [range, setRange] = useState<DateRange>({ from: today, to: today });
  const businessName = useAuthStore((st) => st.session?.business?.name ?? "");
  const [category, setCategory] = useState("");
  const [subcategory, setSubcategory] = useState("");
  const [method, setMethod] = useState("");
  const [source, setSource] = useState("");
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [voided, setVoided] = useState(false);
  const cats = useExpenseCategories();
  const methods = useList<PaymentMethod>("payment_methods", "/payment_methods");
  const subcategories = useMemo(() => subcategoriesOf(cats.data, category), [cats.data, category]);
  // The subcategory filter only lists children of the chosen category; changing the category clears it.
  useEffect(() => { setSubcategory(""); }, [category]);
  const filters = { from: range.from, to: range.to, category_id: category, subcategory_id: subcategory, method_code: method, source, q: dq, include_voided: voided ? "true" : "" };
  const list = usePagedList<Expense>(["expenses"], "/expenses", filters, { enabled: tab === "expenses" });
  const summary = useQuery({ queryKey: ["expenses_summary", range], queryFn: () => api<ExpenseSummary>("/expenses/summary", { query: { from: range.from, to: range.to } }) });
  const [form, setForm] = useState<Form | null>(null);
  const [voidTarget, setVoidTarget] = useState<Expense | null>(null);
  const [reason, setReason] = useState("");
  const [voiding, setVoiding] = useState(false);
  const [exporting, setExporting] = useState(false);
  const { run, dialog } = useApproval();
  const save = useSave<Form>(["expenses", "expenses_summary", "accounts"], () => "/expenses", { onSuccess: () => setForm(null), success: "Expense recorded" });
  const payMethods = useMemo(() => methods.data?.filter((m) => m.active && m.kind !== "khata" && !m.internal) ?? [], [methods.data]); // internal methods move no money
  const filterMethods = useMemo(() => (methods.data ?? []).filter((m) => m.kind !== "khata").sort((a, b) => a.sort_order - b.sort_order), [methods.data]);
  useEffect(() => { if (form && !form.method_code && payMethods.length) setForm({ ...form, method_code: payMethods.find((m) => m.kind === "cash")?.code ?? payMethods[0].code }); }, [form, payMethods]);
  const doVoid = async () => {
    if (!voidTarget) return;
    setVoiding(true);
    try {
      await run((pin) => api(`/expenses/${voidTarget.id}/void`, { method: "POST", body: { reason, approver_pin: pin } }), `Void ${voidTarget.label} (${formatMoney(voidTarget.amount_minor)})`);
      toast.success("Expense voided", "The amount was reversed on the account");
      setVoidTarget(null); setReason("");
      qc.invalidateQueries({ queryKey: ["expenses"] }); qc.invalidateQueries({ queryKey: ["expenses_summary"] });
    } catch (e) { if (!(e instanceof Error && e.message === "Approval cancelled")) toast.error("Could not void", e instanceof Error ? e.message : undefined); }
    finally { setVoiding(false); }
  };
  // SPEC: CSV from the API with the same filters; PDF built in the browser from the rows on screen plus a totals footer.
  const exportCsv = async () => {
    setExporting(true);
    try { await downloadFile("/expenses/export", filters, `expenses-${range.from}-${range.to}.csv`); }
    catch (e) { toast.error("Export failed", errorMessage(e)); }
    finally { setExporting(false); }
  };
  const exportPdf = () => {
    const parts = [`${formatDate(range.from)} to ${formatDate(range.to)}`];
    if (category) parts.push(`Category: ${cats.data?.find((c) => c.id === category)?.name ?? ""}${subcategory ? ` / ${subcategories.find((c) => c.id === subcategory)?.name ?? ""}` : ""}`);
    if (method) parts.push(`Method: ${filterMethods.find((m) => m.code === method)?.name ?? titleCase(method)}`);
    if (source) parts.push(`Source: ${sourceLabel(source)}`);
    parts.push(`${list.rows.length} rows${list.nextCursor ? " loaded so far (load more to include the rest)" : ""}`);
    exportTablePdf({ title: "Expenses", subtitle: parts.join("  |  "), columns: PDF_COLUMNS, rows: list.rows.map((e) => pdfRow(e)), footer: totalsFooter(list.rows), filename: `expenses-${range.from}-${range.to}.pdf`, landscape: true });
  };
  const s = summary.data;
  const filtersOn = [category, method, source, voided ? "v" : ""].filter(Boolean).length;
  const byCategory = useMemo(() => (s?.by_category ?? []).map((r) => ({ category: r.category, amount: r.amount_minor })), [s]);
  const docTotals = expenseTotals(list.rows);
  // The statement is headed with the whole period, so while pages are still to be loaded its total is named for
  // what it is: the rows so far (29 Dec 2026 review).
  const docLabels = statementLabels(docTotals, !!list.nextCursor);
  return (
    <>
      <PageHeader icon={Banknote} title="Expense Management" description="Expense entry and analysis with list, document and chart views. Spending by category and sub-category, entered at the till or here; voiding reverses the amount on the payment account." actions={<>
        <Button variant="danger-outline" onClick={exportPdf} disabled={!list.rows.length}><FileText className="h-4 w-4" /> Export PDF</Button>
        <Button variant="success-outline" onClick={exportCsv} loading={exporting}><Download className="h-4 w-4" /> Export CSV</Button>
        <Button variant={tab === "categories" ? "soft" : "secondary"} aria-pressed={tab === "categories"} onClick={() => setTab(tab === "categories" ? "expenses" : "categories")}><LayoutGrid className="h-4 w-4" /> Categories{cats.data?.length ? <span className="text-xs opacity-70">{cats.data.length}</span> : null}</Button>
        {/* Spent on starts as the business day, like the page's own range and totals. 29 Dec 2026 review: it was the browser's calendar date, so an expense entered after midnight was filed under tomorrow and missing from today. */}
        <Button onClick={() => setForm({ category_id: "", amount_minor: 0, method_code: "", spent_on: today, paid_to: "", note: "" })}><Plus className="h-4 w-4" /> Add Expense</Button>
        <Link href="/admin/expenses/overheads"><Button variant="secondary"><Gauge className="h-4 w-4" /> Overheads</Button></Link>
      </>} />
      {tab === "categories" ? (
        <>
          <Button variant="ghost" size="sm" className="mb-3" onClick={() => setTab("expenses")}><ArrowLeft className="h-4 w-4" /> Back to expenses</Button>
          <ExpenseCategoriesManager />
        </>
      ) : (
        <>
          <Cards>
            <SummaryCard label="Total Expenses" value={formatMoney(s?.total_minor)} sub={`${formatDate(range.from)} to ${formatDate(range.to)} · ${s?.days ?? 0} days`} tone="danger" />
            <SummaryCard label="Avg Expense" value={formatMoney(s?.average_minor ?? (s && s.count ? Math.round(s.total_minor / s.count) : 0))} sub="per expense" tone="info" />
            <SummaryCard label="Total Count" value={s?.count ?? 0} sub="expenses in the period" tone="neutral" />
            <SummaryCard label="Categories" value={s?.category_count ?? s?.by_category.length ?? 0} sub={`${s?.subcategory_count ?? s?.by_subcategory.length ?? 0} sub-categories used`} tone="primary" />
          </Cards>
          <Cards>
            <SummaryCard label="Overheads allocated" value={formatMoney(s?.overheads_minor)} sub={`${s?.overheads.length ?? 0} overheads for this period`} tone="warning" />
            <SummaryCard label="Paid orders" value={s?.paid_orders ?? 0} tone="neutral" />
            <SummaryCard label="Cost per order" value={s?.cost_per_order_minor != null ? formatMoney(s.cost_per_order_minor) : "-"} sub="(expenses + overheads) / paid orders" tone="info" />
          </Cards>
          <FilterBar>
            <SearchInput value={q} onChange={setQ} placeholder="Search expenses" />
            <DateRangePicker value={range} onChange={setRange} />
            <Button variant={moreFilters ? "soft" : "secondary"} size="sm" aria-pressed={moreFilters} aria-expanded={moreFilters} onClick={() => setMoreFilters((v) => !v)}><SlidersHorizontal className="h-4 w-4" /> Filters{filtersOn ? <span className="text-xs opacity-70">{filtersOn}</span> : null}</Button>
            <Tabs<View> value={view} onChange={setView} className="ml-auto" items={[
              { value: "list", label: <span className="flex items-center gap-1.5"><List className="h-4 w-4" /> List</span> },
              { value: "document", label: <span className="flex items-center gap-1.5"><ScrollText className="h-4 w-4" /> Document</span> },
              { value: "chart", label: <span className="flex items-center gap-1.5"><BarChart3 className="h-4 w-4" /> Chart</span> },
            ]} />
            {moreFilters ? (
              <div className="flex basis-full flex-wrap items-center gap-3 rounded-xl border bg-muted/40 p-3">
                <Select className="w-auto" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category"><option value="">All categories</option>{cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
                <Select className="w-auto" value={subcategory} onChange={(e) => setSubcategory(e.target.value)} disabled={!subcategories.length} aria-label="Sub-category"><option value="">{category ? (subcategories.length ? "All sub-categories" : "No sub-categories") : "Sub-category"}</option>{subcategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
                <Select className="w-auto" value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Payment method"><option value="">Any method</option>{filterMethods.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}</Select>
                <Select className="w-auto" value={source} onChange={(e) => setSource(e.target.value)} aria-label="Source"><option value="">Any source</option>{EXPENSE_SOURCES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
                <Checkbox label="Include voided" checked={voided} onChange={(e) => setVoided(e.target.checked)} />
                {filtersOn ? <Button variant="ghost" size="sm" onClick={() => { setCategory(""); setMethod(""); setSource(""); setVoided(false); }}>Clear</Button> : null}
              </div>
            ) : null}
          </FilterBar>
          {view === "document" ? (
            // SPEC document view: a statement to read or print, the same rows as the list with totals underneath.
            <Card className="mx-auto max-w-4xl">
              <CardBody className="space-y-4 p-6">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
                  <div>
                    <div className="text-lg font-bold text-heading">{businessName || "Expense statement"}</div>
                    <div className="text-sm text-fg-secondary">Expense statement · {formatDate(range.from)} to {formatDate(range.to)}</div>
                  </div>
                  <div className="text-right text-sm">
                    <div className="text-xs text-fg-muted">{docLabels.heading}</div>
                    <div className="text-xl font-bold text-heading tabular">{formatMoney(docTotals.total_minor)}</div>
                    <div className="text-xs text-fg-muted">{docLabels.count}</div>
                  </div>
                </div>
                {list.isLoading ? <Loading /> : (
                  <table className="w-full text-sm">
                    <thead><tr className="border-b text-left text-xs uppercase tracking-wide text-fg-muted"><th className="py-2">Date</th><th className="py-2">Expense</th><th className="py-2">Category</th><th className="py-2">Paid to</th><th className="py-2">Method</th><th className="py-2 text-right">Amount</th></tr></thead>
                    <tbody>
                      {list.rows.length ? list.rows.map((e) => (
                        <tr key={e.id} className={cn("border-b border-dashed last:border-0", e.voided_at && "text-fg-muted line-through")}>
                          <td className="py-1.5">{formatDate(e.spent_on)}</td><td className="py-1.5 font-mono text-xs">{e.label}</td><td className="py-1.5">{e.category}</td><td className="py-1.5">{e.paid_to ?? "-"}</td><td className="py-1.5">{e.method_code ? titleCase(e.method_code) : "-"}</td><td className="py-1.5 text-right tabular">{formatMoney(e.amount_minor)}</td>
                        </tr>
                      )) : <tr><td colSpan={6} className="py-8 text-center text-fg-muted">No expenses match these filters.</td></tr>}
                    </tbody>
                    <tfoot><tr className="border-t-2 font-semibold"><td colSpan={5} className="py-2">{docLabels.row}</td><td className="py-2 text-right tabular">{formatMoney(docTotals.total_minor)}</td></tr></tfoot>
                  </table>
                )}
                <LoadMore cursor={list.nextCursor} onLoad={() => list.fetchNextPage()} loading={list.isFetchingNextPage} />
                <div className="flex justify-end"><Button variant="secondary" size="sm" onClick={exportPdf} disabled={!list.rows.length}><FileText className="h-4 w-4" /> Print / PDF</Button></div>
              </CardBody>
            </Card>
          ) : view === "chart" ? (
            <Card className="mb-5">
              <CardHeader><CardTitle>Spending by category</CardTitle><span className="text-xs text-fg-muted">{formatDate(range.from)} to {formatDate(range.to)}</span></CardHeader>
              <CardBody><BarsChart data={byCategory} x="category" series={[{ key: "amount", label: "Amount", money: true }]} money height={280} empty="Nothing spent in this range yet" /></CardBody>
            </Card>
          ) : list.isLoading ? <Loading /> : (
            <Table>
              <THead><tr><TH>Expense</TH><TH>Date</TH><TH>Category</TH><TH>Sub-category</TH><TH>Method</TH><TH>Source</TH><TH>Paid to</TH><TH>Note</TH><TH right>Amount</TH><TH right>Actions</TH></tr></THead>
              <TBody>
                {list.rows.length ? list.rows.map((e) => {
                  const c = splitCategory(e.category);
                  return (
                    <TR key={e.id} className={e.voided_at ? "opacity-60" : ""}>
                      <TD><span className="font-mono text-xs">{e.label}</span>{e.voided_at ? <Badge variant="danger" className="ml-2">voided</Badge> : null}</TD>
                      <TD className="text-fg-secondary">{formatDate(e.spent_on)}</TD>
                      <TD>{c.category}</TD>
                      <TD className="text-fg-secondary">{c.subcategory ?? "-"}</TD>
                      <TD className="text-fg-secondary">{e.method_code ? titleCase(e.method_code) : "-"}</TD>
                      <TD><Badge variant={e.source === "till" ? "info" : "neutral"}>{sourceLabel(e.source)}</Badge></TD>
                      <TD className="text-fg-secondary">{e.paid_to ?? "-"}</TD>
                      <TD className="max-w-xs truncate text-xs text-fg-muted" title={e.note ?? undefined}>{e.note ?? "-"}</TD>
                      <TD right className={e.voided_at ? "line-through" : "font-medium"}>{formatMoney(e.amount_minor)}</TD>
                      <TD right>{!e.voided_at ? <Button variant="ghost" size="icon-sm" onClick={() => { setVoidTarget(e); setReason(""); }} aria-label="Void"><Ban className="h-4 w-4 text-danger" /></Button> : <span className="text-xs text-fg-muted">{e.void_reason}</span>}</TD>
                    </TR>
                  );
                }) : <EmptyRow colSpan={10}>No expenses match these filters.</EmptyRow>}
              </TBody>
            </Table>
          )}
          {view === "list" ? <LoadMore cursor={list.nextCursor} onLoad={() => list.fetchNextPage()} loading={list.isFetchingNextPage} /> : null}
          <div className={cn("grid gap-4 lg:grid-cols-2", view === "document" ? "mt-5 print:hidden" : "mt-5")}>
            <Card>
              <CardHeader><CardTitle>By category</CardTitle><span className="text-xs text-fg-muted">{formatDate(range.from)} to {formatDate(range.to)}</span></CardHeader>
              <CardBody className="p-0">
                <table className="w-full text-sm">
                  <THead><tr><TH>Category</TH><TH right>Count</TH><TH right>Amount</TH></tr></THead>
                  <TBody>
                    {s?.by_subcategory.length ? s.by_subcategory.map((r) => <TR key={r.category}><TD>{r.category}</TD><TD right>{r.count}</TD><TD right className="font-medium">{formatMoney(r.amount_minor)}</TD></TR>) : <EmptyRow colSpan={3}>Nothing spent yet.</EmptyRow>}
                    {s?.overheads.length ? s.overheads.map((o) => <TR key={o.id} className="text-fg-secondary"><TD>{o.name} <Badge className="ml-1">overhead · {o.basis.replace("_", " ")}</Badge></TD><TD right>-</TD><TD right>{formatMoney(o.allocated_minor)}</TD></TR>) : null}
                  </TBody>
                </table>
              </CardBody>
            </Card>
            <Card>
              <CardHeader><CardTitle>By method and source</CardTitle></CardHeader>
              <CardBody className="p-0">
                <table className="w-full text-sm">
                  <THead><tr><TH>Method</TH><TH right>Count</TH><TH right>Amount</TH></tr></THead>
                  <TBody>
                    {s?.by_method.length ? s.by_method.map((r) => <TR key={r.method}><TD>{r.method === "none" ? "No account (rider float)" : titleCase(r.method)}</TD><TD right>{r.count}</TD><TD right className="font-medium">{formatMoney(r.amount_minor)}</TD></TR>) : <EmptyRow colSpan={3}>Nothing spent yet.</EmptyRow>}
                    {s && Object.keys(s.by_source).length ? <TR className="text-fg-secondary"><TD colSpan={3} className="text-xs">By source: {Object.entries(s.by_source).map(([k, v]) => `${sourceLabel(k)} ${formatMoney(v)}`).join(" · ")}</TD></TR> : null}
                  </TBody>
                </table>
              </CardBody>
            </Card>
          </div>
        </>
      )}
      <Dialog open={!!form} onClose={() => setForm(null)} title="Add Expense" description="Posts to the payment account of the chosen method on the same day. Source: Admin."
        footer={<><Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button><Button loading={save.isPending} disabled={!form?.category_id || !form?.amount_minor || !form?.method_code} onClick={() => form && save.mutate({ ...form, paid_to: form.paid_to || (null as unknown as string), note: form.note || (null as unknown as string) })}>Save</Button></>}>
        {form ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Category / sub-category" className="sm:col-span-2"><Select value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })} autoFocus><option value="">Choose…</option><CategoryOptions categories={cats.data} /></Select></Field>
            <Field label="Amount"><MoneyInput value={form.amount_minor} onChange={(v) => setForm({ ...form, amount_minor: v })} /></Field>
            <Field label="Paid from"><Select value={form.method_code} onChange={(e) => setForm({ ...form, method_code: e.target.value })}>{payMethods.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}</Select></Field>
            <Field label="Spent on"><Input type="date" value={form.spent_on} onChange={(e) => setForm({ ...form, spent_on: e.target.value })} /></Field>
            <Field label="Paid to"><Input value={form.paid_to} onChange={(e) => setForm({ ...form, paid_to: e.target.value })} placeholder="Supplier, SSGC, staff name" /></Field>
            <Field label="Note" className="sm:col-span-2"><Textarea value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
          </div>
        ) : null}
      </Dialog>
      <Dialog open={!!voidTarget} onClose={() => setVoidTarget(null)} title={`Void ${voidTarget?.label}?`} description={voidTarget ? `${voidTarget.category} · ${formatMoney(voidTarget.amount_minor)}. The amount is reversed on the account; a manager PIN may be needed.` : undefined} size="sm"
        footer={<><Button variant="secondary" onClick={() => setVoidTarget(null)}>Cancel</Button><Button variant="destructive" loading={voiding} disabled={!reason.trim()} onClick={doVoid}>Void expense</Button></>}>
        <Field label="Reason"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Duplicate, wrong amount…" autoFocus /></Field>
      </Dialog>
      {dialog}
    </>
  );
}
