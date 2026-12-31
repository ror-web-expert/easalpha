"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, RefreshCw, RotateCcw, ScrollText } from "lucide-react";
import type { AuditInsights, AuditLog } from "@/lib/types";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/dates";
import { usePagedList, useDebounced } from "@/lib/hooks";
import { toast } from "@/store/toast";
import { Cards, LoadMore, PageHeader, useBusinessToday } from "@/components/admin/page";
import { downloadFile } from "@/components/admin/phase3";
import { AuditFilterBar, actionLabel, actionVariant, auditNotes, auditQuery, entityLabel, useAuditOptions, type AuditFilters } from "@/components/admin/audit-filters";
import { AuditInsightsPanel } from "@/components/admin/audit-insights";
import { Badge, Button, Dialog, EmptyRow, Loading, SummaryCard, Table, Tabs, TBody, TD, TH, THead, TR } from "@/components/ui";

type Tab = "log" | "insights";

// ARFAPOS Audit Logs (24 Dec 2026): card Result count; tabs Activity Log, Search Insights; filters Search | Period |
// Actor | Action | Entity; buttons Export CSV | Refresh | Reset; table WHEN | ACTOR | ACTION | ENTITY | IDENTIFIER | NOTES
// with EasAlpha's APPROVED BY and IP after. Notes name what changed (the keys that differ between before and after).
export default function AuditLogsPage() {
  const today = useBusinessToday();
  const blank = (): AuditFilters => ({ range: { from: today, to: today }, userId: "", action: "", table: "", recordId: "", q: "" });
  const [tab, setTab] = useState<Tab>("log");
  const [filters, setFilters] = useState<AuditFilters>(blank);
  const [exporting, setExporting] = useState(false);
  const qc = useQueryClient();
  const q = useDebounced(filters.q ?? "");
  const recordId = useDebounced(filters.recordId);
  const query = auditQuery({ ...filters, q, recordId });
  // The Result count comes from the insights summary over the same filters: one count query, no rows loaded twice.
  const count = useQuery({ queryKey: ["audit_logs", "insights", query], queryFn: () => api<AuditInsights>("/audit_logs/insights", { query }) });
  const exportCsv = async () => {
    setExporting(true);
    try { await downloadFile("/exports/audit_logs.csv", { from: filters.range.from, to: filters.range.to }, `audit_logs_${filters.range.from}_${filters.range.to}.csv`); }
    catch (e) { toast.error("Export failed", errorMessage(e)); }
    finally { setExporting(false); }
  };
  return (
    <>
      <PageHeader icon={ScrollText} title="Audit Logs" description="What your team created, changed and deleted in this store. Nothing here can be edited."
        actions={<>
          <Button variant="success-outline" onClick={exportCsv} loading={exporting}><Download className="h-4 w-4" /> Export CSV</Button>
          <Button variant="secondary" onClick={() => qc.invalidateQueries({ queryKey: ["audit_logs"] })}><RefreshCw className="h-4 w-4" /> Refresh</Button>
          <Button variant="secondary" onClick={() => setFilters(blank())}><RotateCcw className="h-4 w-4" /> Reset</Button>
        </>} />
      <Cards>
        <SummaryCard label="Result count" value={count.data ? count.data.total.toLocaleString() : count.isLoading ? "..." : "-"} sub="Entries matching the filters" />
        <SummaryCard label="Distinct actors" value={count.data?.by_actor.length ?? "-"} sub="People who made changes" tone="info" />
        <SummaryCard label="Distinct entities" value={count.data ? Object.keys(count.data.by_entity).length : "-"} sub="Tables touched" tone="neutral" />
      </Cards>
      <Tabs value={tab} onChange={setTab} items={[{ value: "log", label: "Activity Log" }, { value: "insights", label: "Search Insights" }]} className="mb-4" />
      <AuditFilterBar value={filters} onChange={setFilters} showRecord={tab === "log"} showSearch />
      {tab === "log" ? <AuditLogTable filters={{ ...filters, q, recordId }} /> : <AuditInsightsPanel filters={{ ...filters, q }} />}
    </>
  );
}

function AuditLogTable({ filters }: { filters: AuditFilters }) {
  const list = usePagedList<AuditLog>(["audit_logs"], "/audit_logs", auditQuery(filters));
  const [view, setView] = useState<AuditLog | null>(null);
  const { labels } = useAuditOptions();
  if (list.isLoading) return <Loading />;
  return (
    <>
      <Table>
        <THead><tr><TH>WHEN</TH><TH>ACTOR</TH><TH>ACTION</TH><TH>ENTITY</TH><TH>IDENTIFIER</TH><TH>NOTES</TH><TH>APPROVED BY</TH><TH>IP</TH></tr></THead>
        <TBody>
          {list.rows.length ? list.rows.map((a) => (
            <TR key={a.id} onClick={() => setView(a)}>
              <TD className="whitespace-nowrap text-fg-secondary">{formatDateTime(a.occurred_at)}</TD>
              <TD>{a.user_name ?? (a.user_id ? a.user_id.slice(0, 8) : "System")}</TD>
              <TD><Badge variant={actionVariant(a.action)}>{actionLabel(a.action, labels)}</Badge></TD>
              <TD className="text-xs">{a.entity ?? (a.table_name ? entityLabel(a.table_name) : "-")}</TD>
              <TD className="font-mono text-xs text-fg-muted">{a.record_id ? a.record_id.slice(0, 8) : "-"}</TD>
              <TD className="max-w-xs truncate text-xs text-fg-secondary" title={auditNotes(a)}>{auditNotes(a)}</TD>
              <TD className="text-fg-secondary">{a.approved_by_name ?? (a.approved_by_user_id ? a.approved_by_user_id.slice(0, 8) : "-")}</TD>
              <TD className="text-xs text-fg-muted">{a.ip ?? "-"}</TD>
            </TR>
          )) : <EmptyRow colSpan={8}>No audit entries match these filters.</EmptyRow>}
        </TBody>
      </Table>
      <LoadMore cursor={list.nextCursor} onLoad={() => list.fetchNextPage()} loading={list.isFetchingNextPage} />
      <Dialog open={!!view} onClose={() => setView(null)} title={`${view ? actionLabel(view.action, labels) : ""} · ${view?.entity ?? (view?.table_name ? entityLabel(view.table_name) : "")}`} description={`${formatDateTime(view?.occurred_at)}${view?.user_name ? ` · ${view.user_name}` : ""}${view?.record_id ? ` · ${view.record_id}` : ""}`} size="lg">
        <div className="grid gap-3 sm:grid-cols-2">
          <div><div className="mb-1 text-xs font-semibold uppercase text-fg-secondary">Before</div><pre className="max-h-80 overflow-auto rounded-md bg-muted p-3 text-xs">{JSON.stringify(view?.before ?? null, null, 2)}</pre></div>
          <div><div className="mb-1 text-xs font-semibold uppercase text-fg-secondary">After</div><pre className="max-h-80 overflow-auto rounded-md bg-muted p-3 text-xs">{JSON.stringify(view?.after ?? null, null, 2)}</pre></div>
        </div>
      </Dialog>
    </>
  );
}
