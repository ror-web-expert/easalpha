"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, BookOpen, Gauge, Landmark, Receipt, RefreshCw, ShoppingBag, Truck } from "lucide-react";
import { api } from "@/lib/api";
import type { FinanceDashboard } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { Cards, FilterBar, PageHeader, useBusinessToday } from "@/components/admin/page";
import { Badge, Button, Card, CardHeader, CardTitle, EmptyRow, ErrorState, Input, SummaryCard, SummaryCardSkeleton, Table, TBody, TD, TH, THead, TR } from "@/components/ui";

// ARFAPOS Finance Dashboard (24 Dec 2026): Total Balance (All Accounts), Today In, Today Out, the four movement
// counts, one card per account; Manage Accounts, Refresh and View All; Recent Activity with the balance after each line.
export default function FinanceDashboardPage() {
  // Today is the branch's business day. 29 Dec 2026 review: the browser's calendar date was used, so after midnight
  // Today In and Today Out read Rs 0 for a day that had not started.
  const today = useBusinessToday();
  const [day, setDay] = useState(today);
  const q = useQuery({ queryKey: ["finance_dashboard", day], queryFn: () => api<FinanceDashboard>("/finance/dashboard", { query: { business_day: day } }) });
  const d = q.data;
  return (
    <>
      <PageHeader icon={Gauge} title="Finance Dashboard" description="Money across every payment account. Every order, expense, supplier payment and transfer posts here." actions={<>
        <Link href="/admin/finance/payment-accounts"><Button variant="secondary"><Landmark className="h-4 w-4" /> Manage Accounts</Button></Link>
        <Button variant="outline" onClick={() => q.refetch()} loading={q.isFetching && !q.isLoading}><RefreshCw className="h-4 w-4" /> Refresh</Button>
        <Link href="/admin/finance/combined-ledger"><Button variant="secondary"><BookOpen className="h-4 w-4" /> View All</Button></Link>
      </>} />
      <FilterBar>
        <label className="flex items-center gap-2 text-sm text-fg-secondary">Business day<Input type="date" className="w-auto" value={day} max={today} onChange={(e) => setDay(e.target.value || today)} aria-label="Business day" /></label>
        {day !== today ? <Button variant="ghost" size="sm" onClick={() => setDay(today)}>Today</Button> : null}
      </FilterBar>
      {q.isLoading ? (
        <>
          <Cards><SummaryCardSkeleton size="large" /><SummaryCardSkeleton size="large" /><SummaryCardSkeleton size="large" /></Cards>
          <Cards className="-mt-2"><SummaryCardSkeleton size="compact" /><SummaryCardSkeleton size="compact" /><SummaryCardSkeleton size="compact" /><SummaryCardSkeleton size="compact" /></Cards>
        </>
      ) : q.isError || !d ? <ErrorState message="Could not load the dashboard" onRetry={() => q.refetch()} /> : (
        <>
          <Cards>
            <SummaryCard size="hero" label="Total Balance (All Accounts)" value={formatMoney(d.total_balance_minor)} sub={`${d.accounts.length} active accounts, till drawers not included`} icon={Landmark} tone="primary" />
            <SummaryCard size="large" label="Today In" value={formatMoney(d.today_in_minor)} sub={formatDate(d.business_day)} icon={ArrowDownToLine} tone="success" />
            <SummaryCard size="large" label="Today Out" value={formatMoney(d.today_out_minor)} sub={formatDate(d.business_day)} icon={ArrowUpFromLine} tone="danger" />
          </Cards>
          <Cards className="-mt-2">
            <SummaryCard size="compact" label="Orders" value={d.counts.orders} sub="Payments and refunds" icon={ShoppingBag} tone="neutral" />
            <SummaryCard size="compact" label="Expenses" value={d.counts.expenses} sub="Paid out of an account" icon={Receipt} tone="neutral" />
            <SummaryCard size="compact" label="Supplier Pays" value={d.counts.supplier_payments} sub="Against purchase bills" icon={Truck} tone="neutral" />
            <SummaryCard size="compact" label="Transfers" value={d.counts.transfers} sub="Between accounts" icon={ArrowLeftRight} tone="neutral" />
          </Cards>
          {d.accounts.length ? (
            <Cards className="-mt-2">
              {d.accounts.map((a) => <SummaryCard key={a.id} size="compact" label={a.name} value={formatMoney(a.balance_minor)} sub={titleCase(a.kind)} icon={Landmark} tone={a.balance_minor < 0 ? "danger" : "info"} />)}
            </Cards>
          ) : null}
          <Card>
            <CardHeader><CardTitle>Recent Activity</CardTitle><span className="text-sm text-fg-secondary">Last {d.recent.length} movements</span></CardHeader>
            <Table className="rounded-none border-0">
              <THead><tr><TH>Description</TH><TH>Account</TH><TH>Date</TH><TH right>Amount</TH><TH right>Balance</TH><TH>Kind</TH></tr></THead>
              <TBody>
                {d.recent.length ? d.recent.map((r) => (
                  <TR key={r.id}>
                    <TD className="min-w-[14rem] whitespace-normal">{r.description ?? "-"}</TD>
                    <TD className="font-medium">{r.account}</TD>
                    <TD className="whitespace-nowrap text-fg-secondary">{formatDateTime(r.at)}</TD>
                    <TD right className={r.amount_minor < 0 ? "text-danger" : "text-success"}>{formatMoney(r.amount_minor)}</TD>
                    <TD right>{formatMoney(r.balance_after_minor)}</TD>
                    <TD><Badge>{titleCase(r.kind)}</Badge></TD>
                  </TR>
                )) : <EmptyRow colSpan={6}>No money has moved through an account yet. Orders, expenses and transfers post here as they happen.</EmptyRow>}
              </TBody>
            </Table>
          </Card>
        </>
      )}
    </>
  );
}
