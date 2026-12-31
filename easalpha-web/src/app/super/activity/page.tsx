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
import { formatMoney } from "@/lib/money";
import { useDebounced } from "@/lib/hooks";

type By = "stores" | "super";

const PLAIN: Record<string, string> = { create: "Added", update: "Changed", delete: "Deleted", cancel: "Cancelled", void: "Voided", refund: "Refunded" };

/** The item and its price or total when the record holds one: "Zinger Burger · Rs 450". */
export function activityDetails(a: Pick<SuperActivityRow, "before" | "after">): string {
  const note = auditNotes(a);
  const row = !a.before !== !a.after ? (a.after ?? a.before)! : {};
  const amount = ["base_price_minor", "price_minor", "total_minor", "amount_minor"].map((k) => row[k]).find((v): v is number => typeof v === "number" && v > 0);
  if (amount === undefined) return note;
  return note.startsWith("Changed ") ? formatMoney(amount, "PKR") : `${note} · ${formatMoney(amount, "PKR")}`;
}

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
  const [section, setSection] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const [view, setView] = useState<SuperActivityRow | null>(null);
  const q = useDebounced(search);
  const options = useQuery({ queryKey: superKey("activity", "options"), queryFn: () => sapi<SuperActivityOptions>("/super/activity/options"), staleTime: 5 * 60_000 });
  const query = { by, business_id: businessId, action_name: action, table_name: section, from, to, q };
  const list = useInfiniteQuery({
    queryKey: superKey("activity", query),
    queryFn: ({ pageParam }) => sapi<Page<SuperActivityRow>>("/super/activity", { query: { ...query, cursor: pageParam, limit: 50 } }),
    initialPageParam: "" as string,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
  const rows = list.data?.pages.flatMap((p) => p.data) ?? [];
  const labels = options.data?.action_labels;
  const did = (a: string) => PLAIN[a] ?? actionLabel(a, labels);
  const who = (a: SuperActivityRow) => a.user_name ?? "System";
  const pickStore = (id: string) => router.replace(id ? `/super/activity?business_id=${id}` : "/super/activity");
  const filtered = !!(businessId || action || section || from || to || search);

  return (
    <>
      <SuperPageHeader title="Activity" description={`What was added, changed, cancelled and deleted in the last ${options.data?.days ?? 30} days.`}
        actions={<Button variant="secondary" onClick={() => void list.refetch()} loading={list.isRefetching}><RefreshCw className="h-4 w-4" /> Refresh</Button>} />
      <Tabs value={by} onChange={(v) => { setBy(v); setAction(""); setSection(""); }} items={[{ value: "stores", label: "Stores" }, { value: "super", label: "Super admin" }]} className="mb-4" />
      <FilterBar>
        <Select className="w-auto max-w-64" value={businessId} onChange={(e) => pickStore(e.target.value)} aria-label="Store">
          <option value="">All stores</option>
          {(options.data?.businesses ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </Select>
        <Select className="w-auto max-w-56" value={action} onChange={(e) => setAction(e.target.value)} aria-label="Action">
          <option value="">All actions</option>
          {(options.data?.actions ?? []).map((a) => <option key={a} value={a}>{did(a)}</option>)}
        </Select>
        <Select className="w-auto max-w-56" value={section} onChange={(e) => setSection(e.target.value)} aria-label="Section">
          <option value="">All sections</option>
          {(options.data?.sections ?? []).map((x) => <option key={x.table} value={x.table}>{x.label}</option>)}
        </Select>
        <Input type="date" className="w-40" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
        <Input type="date" className="w-40" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
        <SearchInput value={search} onChange={setSearch} placeholder="Search a name, number or value" />
        {filtered ? <Button variant="ghost" size="sm" onClick={() => { setAction(""); setSection(""); setFrom(""); setTo(""); setSearch(""); pickStore(""); }}>Clear filters</Button> : null}
      </FilterBar>
      <ErrorNote error={list.error} />
      <Table compact>
        <THead><tr><TH>Date and time</TH><TH>Store</TH><TH>Location</TH><TH>{by === "super" ? "Super admin" : "Done by"}</TH><TH>Action performed</TH><TH>Section</TH><TH>Item or details</TH><TH>Approved by</TH></tr></THead>
        <TBody>
          {list.isLoading ? <tr><td colSpan={8}><Loading /></td></tr> : rows.length === 0 ? <EmptyRow colSpan={8}>{filtered ? "No activity matches these filters" : "No activity yet"}</EmptyRow> : rows.map((a) => (
            <TR key={a.id} onClick={() => setView(a)}>
              <TD className="whitespace-nowrap text-fg-secondary">{formatDateTime(a.occurred_at)}</TD>
              <TD className="font-medium">{a.business?.name ?? <span className="font-normal text-fg-muted">Owner panel</span>}</TD>
              <TD>{a.branch_name ?? <span className="text-fg-muted">-</span>}{a.device_name ? <span className="block text-xs text-fg-muted">{a.device_name}</span> : null}</TD>
              <TD>{who(a)}</TD>
              <TD><Badge variant={actionVariant(a.action)}>{did(a.action)}</Badge></TD>
              <TD>{a.entity ?? (a.table_name ? entityLabel(a.table_name) : "-")}</TD>
              <TD className="max-w-xs truncate" title={activityDetails(a)}>{activityDetails(a)}</TD>
              <TD className="text-fg-secondary">{a.approved_by_name ?? "-"}</TD>
            </TR>
          ))}
        </TBody>
      </Table>
      <LoadMore cursor={list.hasNextPage ? "more" : null} onLoad={() => list.fetchNextPage()} loading={list.isFetchingNextPage} />
      <Dialog open={!!view} onClose={() => setView(null)} title={view ? `${did(view.action)}${view.entity ? ` · ${view.entity}` : ""}` : ""} description={view ? `${view.business?.name ?? "Owner panel"} · ${who(view)} · ${formatDateTime(view.occurred_at)}` : ""}>
        <p className="mb-3 text-sm text-fg-secondary">{view ? [`Location: ${view.branch_name ?? "not recorded"}`, view.device_name ? `Device: ${view.device_name}` : null, `IP address: ${view.ip ?? "not recorded"}`].filter(Boolean).join(" · ") : ""}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {(["before", "after"] as const).map((k) => (
            <div key={k}><div className="mb-1 text-sm font-semibold text-fg-secondary">{k === "before" ? "Before" : "After"}</div><pre className="max-h-80 overflow-auto rounded-md bg-muted p-3 text-xs">{view?.[k] ? JSON.stringify(view[k], null, 2) : "Nothing"}</pre></div>
          ))}
        </div>
      </Dialog>
    </>
  );
}
