"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useSuperApi, superKey } from "@/components/super/api";
import { ErrorNote, SuperPageHeader } from "@/components/super/shell";
import { actionLabel, actionVariant, auditNotes, entityLabel } from "@/components/admin/audit-filters";
import { FilterBar, LoadMore, SearchInput } from "@/components/admin/page";
import type { Page, SuperActivityOptions, SuperActivityRow } from "@/lib/types";
import { Badge, Button, Dialog, EmptyRow, Input, Loading, Select, Table, Tabs, TBody, TD, TH, THead, TR } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { useDebounced } from "@/lib/hooks";

type By = "stores" | "super";

// The owner panel's Activity page (31 Dec 2026): what every store did in the last 30 days, or one store, and what the
// super admins did. A store sees only its own rows, without the super admins', under Settings, Audit Logs.
export default function SuperActivityPage() {
  return <Suspense fallback={<Loading />}><ActivityScreen /></Suspense>;
}

function ActivityScreen() {
  const sapi = useSuperApi();
  const router = useRouter();
  const businessId = useSearchParams().get("business_id") ?? "";
  const [by, setBy] = useState<By>("stores");
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const [view, setView] = useState<SuperActivityRow | null>(null);
  const q = useDebounced(search);
  const options = useQuery({ queryKey: superKey("activity", "options"), queryFn: () => sapi<SuperActivityOptions>("/super/activity/options"), staleTime: 5 * 60_000 });
  const query = { by, business_id: businessId, action_name: action, from, to, q };
  const list = useInfiniteQuery({
    queryKey: superKey("activity", query),
    queryFn: ({ pageParam }) => sapi<Page<SuperActivityRow>>("/super/activity", { query: { ...query, cursor: pageParam, limit: 50 } }),
    initialPageParam: "" as string,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
  const rows = list.data?.pages.flatMap((p) => p.data) ?? [];
  const labels = options.data?.action_labels;
  const who = (a: SuperActivityRow) => a.user_name ?? "System";
  const pickStore = (id: string) => router.replace(id ? `/super/activity?business_id=${id}` : "/super/activity");
  const filtered = !!(businessId || action || from || to || search);

  return (
    <>
      <SuperPageHeader title="Activity" description={`What was added, changed, cancelled and deleted in the last ${options.data?.days ?? 30} days.`}
        actions={<Button variant="secondary" onClick={() => void list.refetch()} loading={list.isRefetching}><RefreshCw className="h-4 w-4" /> Refresh</Button>} />
      <Tabs value={by} onChange={setBy} items={[{ value: "stores", label: "Stores" }, { value: "super", label: "Super admin" }]} className="mb-4" />
      <FilterBar>
        <Select className="w-auto max-w-64" value={businessId} onChange={(e) => pickStore(e.target.value)} aria-label="Store">
          <option value="">All stores</option>
          {(options.data?.businesses ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </Select>
        <Select className="w-auto max-w-56" value={action} onChange={(e) => setAction(e.target.value)} aria-label="Action">
          <option value="">All actions</option>
          {(options.data?.actions ?? []).map((a) => <option key={a} value={a}>{actionLabel(a, labels)}</option>)}
        </Select>
        <Input type="date" className="w-40" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
        <Input type="date" className="w-40" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
        <SearchInput value={search} onChange={setSearch} placeholder="Search a name, number or value" />
        {filtered ? <Button variant="ghost" size="sm" onClick={() => { setAction(""); setFrom(""); setTo(""); setSearch(""); pickStore(""); }}>Clear filters</Button> : null}
      </FilterBar>
      <ErrorNote error={list.error} />
      <Table compact>
        <THead><tr><TH>When</TH><TH>Store</TH><TH>{by === "super" ? "Super admin" : "Who"}</TH><TH>Action</TH><TH>What</TH><TH>Details</TH><TH>Approved by</TH></tr></THead>
        <TBody>
          {list.isLoading ? <tr><td colSpan={7}><Loading /></td></tr> : rows.length === 0 ? <EmptyRow colSpan={7}>{filtered ? "No activity matches these filters" : "No activity yet"}</EmptyRow> : rows.map((a) => (
            <TR key={a.id} onClick={() => setView(a)}>
              <TD className="whitespace-nowrap text-fg-secondary">{formatDateTime(a.occurred_at)}</TD>
              <TD className="font-medium">{a.business?.name ?? <span className="font-normal text-fg-muted">Owner panel</span>}</TD>
              <TD>{who(a)}</TD>
              <TD><Badge variant={actionVariant(a.action)}>{actionLabel(a.action, labels)}</Badge></TD>
              <TD>{a.entity ?? (a.table_name ? entityLabel(a.table_name) : "-")}</TD>
              <TD className="max-w-xs truncate text-xs text-fg-secondary" title={auditNotes(a)}>{auditNotes(a)}</TD>
              <TD className="text-fg-secondary">{a.approved_by_name ?? "-"}</TD>
            </TR>
          ))}
        </TBody>
      </Table>
      <LoadMore cursor={list.hasNextPage ? "more" : null} onLoad={() => list.fetchNextPage()} loading={list.isFetchingNextPage} />
      <Dialog open={!!view} onClose={() => setView(null)} title={view ? `${actionLabel(view.action, labels)}${view.entity ? ` · ${view.entity}` : ""}` : ""} description={view ? `${view.business?.name ?? "Owner panel"} · ${who(view)} · ${formatDateTime(view.occurred_at)}` : ""}>
        <div className="grid gap-3 sm:grid-cols-2">
          {(["before", "after"] as const).map((k) => (
            <div key={k}><div className="mb-1 text-sm font-semibold text-fg-secondary">{k === "before" ? "Before" : "After"}</div><pre className="max-h-80 overflow-auto rounded-md bg-muted p-3 text-xs">{view?.[k] ? JSON.stringify(view[k], null, 2) : "Nothing"}</pre></div>
          ))}
        </div>
      </Dialog>
    </>
  );
}
