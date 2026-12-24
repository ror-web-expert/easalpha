"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { PiggyBank, RefreshCw, Download } from "lucide-react";
import { downloadCsv } from "@/lib/csv";
import { api } from "@/lib/api";
import type { AgingReport } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { isoDay } from "@/lib/dates";
import { Cards, FilterBar, PageHeader, SearchInput } from "@/components/admin/page";
import { Button, EmptyRow, Input, Loading, SummaryCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui";

// ARFAPOS Customer AR Aging (24 Dec 2026): cards Total Due | Current (0-30) | 31-60 days | 61-90 days | 90+ days, a search over
// khata no, customer or phone, Refresh and Export CSV. The spec's table never loaded (its note), so EasAlpha's own table is kept.

export default function AgingPage() {
  const [asOf, setAsOf] = useState(isoDay());
  const [search, setSearch] = useState("");
  const q = useQuery({ queryKey: ["aging", asOf], queryFn: () => api<AgingReport>("/customers/aging", { query: { as_of: asOf } }) });
  const t = q.data?.totals;
  const needle = search.trim().toLowerCase();
  const rows = (q.data?.rows ?? []).filter(({ customer: c }) => !needle || [c.name, c.phone, c.khata_no].some((v) => v != null && String(v).toLowerCase().includes(needle)));
  const csv = () => downloadCsv(`customer-aging-${asOf}`, [{ header: "Khata No.", key: "k" }, { header: "Customer", key: "n" }, { header: "Phone", key: "p" }, { header: "Current (0-30)", key: "c" }, { header: "31-60 days", key: "a" }, { header: "61-90 days", key: "b" }, { header: "90+ days", key: "o" }, { header: "Total", key: "t" }],
    rows.map(({ customer: c, aging: a }) => ({ k: c.khata_no ?? "", n: c.name, p: c.phone ?? "", c: formatMoney(a.current), a: formatMoney(a["31_60"]), b: formatMoney(a["61_90"]), o: formatMoney(a.over_90), t: formatMoney(a.total) })));
  return (
    <>
      <PageHeader icon={PiggyBank} title="Customer AR Aging" description="Who owes what and for how long. Payments settle the oldest charges first." actions={<>
        <Button variant="secondary" onClick={() => q.refetch()} loading={q.isFetching}><RefreshCw className="h-4 w-4" /> Refresh</Button>
        <Button variant="secondary" onClick={csv} disabled={!rows.length}><Download className="h-4 w-4" /> Export CSV</Button>
      </>} />
      <Cards>
        <SummaryCard label="Total Due" value={formatMoney(t?.total)} sub={`${q.data?.customers_with_due ?? 0} customers`} tone="danger" />
        <SummaryCard label="Current (0-30)" value={formatMoney(t?.current)} tone="success" />
        <SummaryCard label="31-60 days" value={formatMoney(t?.["31_60"])} tone="warning" />
        <SummaryCard label="61-90 days" value={formatMoney(t?.["61_90"])} tone="warning" />
        <SummaryCard label="90+ days" value={formatMoney(t?.over_90)} tone="danger" />
      </Cards>
      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search khata no, customer or phone" />
        <Input type="date" className="w-auto" value={asOf} onChange={(e) => setAsOf(e.target.value)} aria-label="As of" />
      </FilterBar>
      {q.isLoading ? <Loading /> : (
        <Table>
          <THead><tr><TH>Khata No.</TH><TH>Customer</TH><TH>Phone</TH><TH right>Current</TH><TH right>31–60</TH><TH right>61–90</TH><TH right>90+</TH><TH right>Total</TH></tr></THead>
          <TBody>
            {rows.length ? rows.map(({ customer: c, aging: a }) => (
              <TR key={c.id}>
                <TD className="font-mono text-xs text-fg-secondary">{c.khata_no ?? "-"}</TD>
                <TD><Link href={`/admin/customers/${c.id}`} className="font-medium text-primary hover:underline">{c.name}</Link></TD>
                <TD className="text-fg-secondary">{c.phone}</TD>
                <TD right>{formatMoney(a.current)}</TD><TD right>{formatMoney(a["31_60"])}</TD><TD right>{formatMoney(a["61_90"])}</TD>
                <TD right className={a.over_90 ? "text-danger" : ""}>{formatMoney(a.over_90)}</TD>
                <TD right className="font-medium">{formatMoney(a.total)}</TD>
              </TR>
            )) : <EmptyRow colSpan={8}>{needle ? "No customer matches the search." : "Nobody owes anything."}</EmptyRow>}
          </TBody>
        </Table>
      )}
    </>
  );
}
