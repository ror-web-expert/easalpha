"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, ArrowLeft, SlidersHorizontal, Wallet } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import type { ArfaCustomerLedger, Customer, Ledger } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { useDebounced } from "@/lib/hooks";
import { Cards, SearchInput } from "@/components/admin/page";
import { ReportShell, useArfa } from "@/components/admin/report-shell";
import { balanceWords, billLines, entryDay, entryKindLabel, entryKindVariant, ledgerTotalsFrom } from "@/components/admin/customer-accounts-helpers";
import { slugify } from "@/lib/pdf";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, EmptyRow, EmptyState, ErrorState, Loading, Stat, SummaryCard, Table, Tabs, TBody, TD, TH, THead, TR, orderTypeVariant } from "@/components/ui";


export default function CustomerLedgerReportPage() {
  const [search, setSearch] = useState("");
  const dq = useDebounced(search.trim());
  const [picked, setPicked] = useState<Customer | null>(null);
  const [tab, setTab] = useState<"ledger" | "unpaid">("ledger");
  const [page, setPage] = useState(1);
  const PER_PAGE = 15;
  const summary = useArfa<ArfaCustomerLedger>("customer_ledger", null, { q: dq || undefined }, !picked);
  const s = summary.data;
  const ledger = useQuery({ queryKey: ["customer_ledger", picked?.id], queryFn: () => api<Ledger>(`/customers/${picked!.id}/ledger`), enabled: !!picked });
  // The list row carries only name, phone and khata; the statement's credit limit comes from the customer record.
  const record = useQuery({ queryKey: ["customer", picked?.id], queryFn: () => api<Customer>(`/customers/${picked!.id}`), enabled: !!picked });
  const cust = record.data ?? picked;
  const entries = ledger.data?.entries ?? [];
  // Each kind on its own line: opening balances, adjustments and money paid out were counted as charges and refunds and
  // reversals as payments by the sign of the amount, so Charged - Received did not come to the balance.
  const totals = ledgerTotalsFrom(entries);
  const lines = billLines({ brought_forward_minor: 0, totals, entries }).filter((l) => l.key !== "previous");
  const lastPayment = [...entries].filter((e) => e.kind === "payment").sort((a, b) => a.at.localeCompare(b.at)).at(-1);
  const entryDescription = (e: Ledger["entries"][number]) => [entryKindLabel(e.kind, e.amount_minor), e.items ?? e.label ?? e.reason ?? null, e.method_name ?? null].filter(Boolean).join(" · ");
  const debits = entries.reduce((a, e) => a + Math.max(0, e.amount_minor), 0);
  const credits = entries.reduce((a, e) => a + Math.max(0, -e.amount_minor), 0);
  const statusTone = (st: ArfaCustomerLedger["rows"][number]["status"]) => (st === "over_limit" ? "danger" : st === "overdue" ? "warning" : "info");
  const statusLabel = (st: ArfaCustomerLedger["rows"][number]["status"]) => (st === "over_limit" ? "Over limit" : st === "overdue" ? "Overdue" : "Due");
  return (
    <ReportShell icon={BookOpen} title="Customer Ledger" description="Credit account movements: every charge to a customer's account, every payment received against it, and the running balance."
      onRefresh={() => (picked ? ledger.refetch() : summary.refetch())} refreshing={summary.isFetching || ledger.isFetching}
      filters={picked ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Button variant="secondary" size="sm" onClick={() => { setPicked(null); setSearch(""); }}><ArrowLeft className="h-4 w-4" /> Back to Customer Overview</Button>
          <Badge variant="primary">{picked.name}{picked.phone ? ` · ${picked.phone}` : ""}</Badge>
          <Link href={`/admin/customers/${picked.id}#adjust`} className="inline-flex"><Button variant="soft" size="sm"><SlidersHorizontal className="h-4 w-4" /> Adjust</Button></Link>
          <Link href={`/admin/customers/${picked.id}#pay`} className="inline-flex"><Button variant="soft" size="sm"><Wallet className="h-4 w-4" /> Record Payment</Button></Link>
        </div>
      ) : <>
        <Tabs value={tab} onChange={(t) => { setTab(t); setPage(1); }} items={[{ value: "ledger", label: "Customer Ledger", count: s?.rows.length }, { value: "unpaid", label: "Unpaid Orders", count: s?.unpaid.length }]} />
        <SearchInput value={search} onChange={setSearch} placeholder="Search khata no, name or phone" />
      </>}
      exportData={{
        name: picked ? `customer-ledger-${picked.khata_no ?? slugify(picked.name, picked.id.slice(0, 8))}` : tab === "unpaid" ? "unpaid-orders" : "customer-ledger", subtitle: picked ? [picked.name, picked.phone, picked.khata_no ? `Khata ${picked.khata_no}` : null, "All entries"].filter(Boolean).join(" · ") : undefined,
        columns: picked ? [{ header: "DATE", key: "day" }, { header: "DESCRIPTION", key: "kind" }, { header: "ORDER #", key: "ref" }, { header: "COLLECTED BY", key: "by" }, { header: "DEBIT (DR)", key: "debit", align: "right" }, { header: "CREDIT (CR)", key: "credit", align: "right" }, { header: "BALANCE", key: "balance", align: "right" }]
          : tab === "unpaid" ? [{ header: "ORDER #", key: "order" }, { header: "CUSTOMER", key: "customer" }, { header: "PHONE", key: "phone" }, { header: "ORDER DATE", key: "date" }, { header: "DAYS OVERDUE", key: "days", align: "right" }, { header: "ORDER TOTAL", key: "total", align: "right" }, { header: "PAID", key: "paid", align: "right" }, { header: "AMOUNT DUE", key: "due", align: "right" }, { header: "STATUS", key: "status" }]
          : [{ header: "CUSTOMER", key: "customer" }, { header: "PHONE", key: "phone" }, { header: "OUTSTANDING", key: "outstanding", align: "right" }, { header: "STATUS", key: "status" }, { header: "LAST PAYMENT", key: "last" }],
        rows: picked ? entries.map((e) => ({ at: formatDateTime(e.at), day: formatDate(entryDay(e)), kind: entryDescription(e), ref: e.order_label ?? e.number ?? "", by: e.collected_by ?? "", debit: e.amount_minor > 0 ? formatMoney(e.amount_minor) : "", credit: e.amount_minor < 0 ? formatMoney(-e.amount_minor) : "", balance: formatMoney(e.balance_minor) }))
          : tab === "unpaid" ? (s?.unpaid ?? []).map((u) => ({ order: u.order, customer: u.customer ?? "", phone: u.phone ?? "", date: formatDate(u.date), days: u.days_overdue, type: titleCase(u.order_type), total: formatMoney(u.total_minor), paid: formatMoney(u.paid_minor), due: formatMoney(u.due_minor), status: titleCase(u.status) }))
          : (s?.rows ?? []).map((r) => ({ customer: r.customer ?? "", phone: r.phone ?? "", outstanding: formatMoney(r.outstanding_minor), status: statusLabel(r.status), last: r.last_payment_on ? formatDate(r.last_payment_on) : "Never" })),
        footer: ledger.data ? [
          lines.map((l) => `${l.label} ${formatMoney(l.amount_minor)}`).join(" · "),
          `Debits ${formatMoney(debits)} · Credits ${formatMoney(credits)} · Balance ${balanceWords(ledger.data.balance_minor)}`,
          `Aging: current ${formatMoney(ledger.data.aging.current)}, 31-60 ${formatMoney(ledger.data.aging["31_60"])}, 61-90 ${formatMoney(ledger.data.aging["61_90"])}, over 90 ${formatMoney(ledger.data.aging.over_90)}`,
        ] : undefined,
      }}>
      {!picked ? (
        <>
          {summary.error ? <div className="mb-6"><ErrorState message={errorMessage(summary.error)} onRetry={() => summary.refetch()} /></div> : (
            <Cards>
              <SummaryCard label="Total Outstanding" value={formatMoney(s?.cards.outstanding_minor)} sub="Owed on customer accounts" tone="warning" />
              <SummaryCard label="Customers with Due" value={s?.cards.customers_with_due ?? 0} tone="danger" />
              <SummaryCard label="Unpaid Orders" value={s?.cards.unpaid_orders ?? 0} sub="Placed on account, not yet settled" tone="info" />
              <SummaryCard label="Total Customers" value={s?.cards.customers ?? 0} tone="neutral" />
            </Cards>
          )}
          {summary.isLoading ? <Loading /> : tab === "unpaid" ? (
            <Card>
              <CardHeader><CardTitle>Unpaid Orders</CardTitle><span className="text-sm text-fg-secondary">Orders charged to an account that still carry a balance</span></CardHeader>
              <Table>
                <THead><tr><TH>ORDER #</TH><TH>CUSTOMER</TH><TH>PHONE</TH><TH>ORDER DATE</TH><TH right>DAYS OVERDUE</TH><TH right>ORDER TOTAL</TH><TH right>PAID</TH><TH right>AMOUNT DUE</TH><TH>STATUS</TH><TH>ACTION</TH></tr></THead>
                <TBody>{s?.unpaid.length ? s.unpaid.slice((page - 1) * PER_PAGE, page * PER_PAGE).map((u) => (
                  <TR key={u.order_id}><TD className="font-mono">{u.order} <Badge variant={orderTypeVariant(u.order_type)} className="ml-1">{titleCase(u.order_type)}</Badge></TD><TD className="font-medium">{u.customer ?? "-"}</TD><TD className="text-fg-secondary">{u.phone ?? "-"}</TD><TD className="text-fg-secondary">{formatDate(u.date)}</TD><TD right className={u.days_overdue > 30 ? "font-medium text-danger" : u.days_overdue > 0 ? "text-warning" : "text-fg-muted"}>{u.days_overdue}</TD><TD right>{formatMoney(u.total_minor)}</TD><TD right className="text-fg-secondary">{formatMoney(u.paid_minor)}</TD><TD right className="font-medium text-danger">{formatMoney(u.due_minor)}</TD><TD><Badge variant="warning">{titleCase(u.status)}</Badge></TD><TD><Link href={`/admin/orders?q=${encodeURIComponent(u.order)}`} className="inline-flex"><Button size="sm" variant="ghost">View</Button></Link></TD></TR>
                )) : <EmptyRow colSpan={10}>{dq ? "No unpaid order matches" : "No unpaid orders on account"}</EmptyRow>}</TBody>
              </Table>
              {(s?.unpaid.length ?? 0) > PER_PAGE ? (
                <div className="flex items-center justify-between border-t px-4 py-2 text-sm text-fg-secondary">
                  <span>Showing {(page - 1) * PER_PAGE + 1}-{Math.min(page * PER_PAGE, s!.unpaid.length)} of {s!.unpaid.length}</span>
                  <div className="flex gap-1"><Button size="sm" variant="ghost" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>Previous</Button><Button size="sm" variant="ghost" disabled={page * PER_PAGE >= s!.unpaid.length} onClick={() => setPage((p) => p + 1)}>Next</Button></div>
                </div>
              ) : null}
            </Card>
          ) : (
            <Card>
              <CardHeader><CardTitle>Customer Ledger</CardTitle><span className="text-sm text-fg-secondary">{dq ? "Matching customers" : "Customers with a balance"} · View Ledger opens the statement</span></CardHeader>
              <Table>
                <THead><tr><TH>CUSTOMER</TH><TH>PHONE</TH><TH right>OUTSTANDING</TH><TH>STATUS</TH><TH>LAST PAYMENT</TH><TH>ACTION</TH></tr></THead>
                <TBody>{s?.rows.length ? s.rows.map((r) => (
                  <TR key={r.customer_id}>
                    <TD className="font-medium">{r.customer ?? "-"}{r.khata_no ? <span className="ml-2 font-mono text-xs text-fg-muted">Khata {r.khata_no}</span> : null}</TD>
                    <TD className="text-fg-secondary">{r.phone ?? "-"}</TD>
                    <TD right className="font-medium">{formatMoney(r.outstanding_minor)}</TD>
                    <TD><Badge variant={statusTone(r.status)}>{statusLabel(r.status)}</Badge></TD>
                    <TD className="text-fg-secondary">{r.last_payment_on ? formatDate(r.last_payment_on) : "Never"}</TD>
                    <TD><Button size="sm" variant="soft" onClick={() => setPicked({ id: r.customer_id, name: r.customer ?? "Customer", phone: r.phone, khata_no: r.khata_no } as Customer)}><BookOpen className="h-4 w-4" /> View Ledger</Button></TD>
                  </TR>
                )) : <EmptyRow colSpan={6}>{dq ? "No customer matches" : "No customer owes anything"}</EmptyRow>}</TBody>
              </Table>
            </Card>
          )}
        </>
      ) : ledger.error ? <ErrorState message={errorMessage(ledger.error)} onRetry={() => ledger.refetch()} /> : ledger.isLoading || !ledger.data ? <Loading /> : (
        <>
          <Cards>
            <SummaryCard label="Net Outstanding" value={formatMoney(Math.abs(ledger.data.balance_minor))} sub={ledger.data.balance_minor > 0 ? "To Receive" : ledger.data.balance_minor < 0 ? "In credit" : "Settled"} tone={ledger.data.balance_minor > 0 ? "danger" : "success"} />
            <SummaryCard label="Credit Limit" value={cust?.credit_limit_minor != null ? formatMoney(cust.credit_limit_minor) : record.isLoading ? "…" : "None"} sub={picked.khata_no ? `Khata ${picked.khata_no}` : ""} tone="neutral" />
            <SummaryCard label="Last Payment" value={lastPayment ? formatMoney(-lastPayment.amount_minor) : "-"} sub={lastPayment ? `${formatDate(entryDay(lastPayment))}${lastPayment.collected_by ? ` · ${lastPayment.collected_by}` : ""}` : "No payment yet"} tone="success" />
            <SummaryCard label="Charged" value={formatMoney(totals.charges_minor)} sub={`${entries.filter((e) => e.kind === "charge").length} orders on account`} tone="warning" />
            <SummaryCard label="Received" value={formatMoney(totals.payments_minor)} sub={[`${entries.filter((e) => e.kind === "payment").length} payments`, ...lines.slice(2).map((l) => `${l.label} ${formatMoney(l.amount_minor)}`)].join(" · ")} tone="info" />
          </Cards>
          <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
            {entries.length ? (
              <Table>
                <THead><tr><TH>DATE</TH><TH>DESCRIPTION</TH><TH>ORDER #</TH><TH>COLLECTED BY</TH><TH right>DEBIT (DR)</TH><TH right>CREDIT (CR)</TH><TH right>BALANCE</TH></tr></THead>
                <TBody>{entries.map((e, i) => (
                  <TR key={`${e.ref}-${i}`}>
                    <TD className="whitespace-nowrap text-fg-secondary" title={formatDateTime(e.at)}>{formatDate(entryDay(e))}</TD>
                    <TD><Badge variant={entryKindVariant(e.kind)}>{entryKindLabel(e.kind, e.amount_minor)}</Badge>{e.items || e.label || e.reason ? <span className="ml-2 text-xs text-fg-secondary">{e.items ?? e.label ?? e.reason}</span> : null}{e.method_name ? <span className="ml-2 text-xs text-fg-muted">{e.method_name}</span> : null}{e.reference ? <span className="ml-1 text-xs text-fg-muted">{e.reference}</span> : null}</TD>
                    <TD className="font-mono text-fg-secondary">{e.order_label ?? e.number ?? "-"}</TD>
                    <TD className="text-fg-secondary">{e.collected_by ?? "-"}</TD>
                    <TD right className={e.amount_minor > 0 ? "text-danger" : "text-fg-muted"}>{e.amount_minor > 0 ? formatMoney(e.amount_minor) : "-"}</TD>
                    <TD right className={e.amount_minor < 0 ? "text-success" : "text-fg-muted"}>{e.amount_minor < 0 ? formatMoney(-e.amount_minor) : "-"}</TD>
                    <TD right className="font-medium">{formatMoney(e.balance_minor)}</TD>
                  </TR>
                ))}</TBody>
              </Table>
            ) : <EmptyState title="No account movements" hint="This customer has never been charged on account or paid against one." />}
            <Card className="h-fit">
              <CardHeader><CardTitle>Aging</CardTitle></CardHeader>
              <CardBody>
                <Stat label="Current (0 to 30 days)" value={formatMoney(ledger.data.aging.current)} />
                <Stat label="31 to 60 days" value={formatMoney(ledger.data.aging["31_60"])} />
                <Stat label="61 to 90 days" value={formatMoney(ledger.data.aging["61_90"])} />
                <Stat label="Over 90 days" value={formatMoney(ledger.data.aging.over_90)} tone={ledger.data.aging.over_90 ? "danger" : undefined} />
                <Stat label="Total due" value={formatMoney(ledger.data.aging.total)} className="border-t font-medium" />
                <p className="mt-3 text-xs text-fg-secondary">Open the <Link href={`/admin/customers/${picked.id}`} className="text-primary hover:underline">customer record</Link> to receive a payment.</p>
              </CardBody>
            </Card>
          </div>
        </>
      )}
    </ReportShell>
  );
}
