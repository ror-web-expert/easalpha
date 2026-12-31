"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Landmark, Plus, ArrowLeftRight, ArrowDownToLine, ArrowUpFromLine, SlidersHorizontal, ShieldCheck, RotateCcw, BookOpen, CreditCard } from "lucide-react";
import { api } from "@/lib/api";
import type { AccountEntry, PaymentAccount } from "@/lib/types";
import type { AccountVerify } from "@/lib/types-finance";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { usePagedList } from "@/lib/hooks";
import { Cards, LoadMore, PageHeader } from "@/components/admin/page";
import { useAction, useSave } from "@/components/admin/crud";
import { Badge, Button, Card, CardBody, ConfirmDialog, Dialog, EmptyRow, Field, Input, KeyValue, Loading, MoneyInput, Select, SummaryCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui";

// ARFAPOS Payment Accounts (24 Dec 2026): Total Balance (All Accounts) and one card per account; Payment Methods,
// Transfer, Deposit, Withdraw, Add Entry (a signed adjustment), Verify (the stored balance against the ledger's sum),
// Reset (an adjustment that brings the balance to zero), New Account and Ledger (the Combined Ledger on the account).
type AdjustKind = "deposit" | "withdrawal" | "adjustment";
const ADJUST_TITLE: Record<AdjustKind, string> = { deposit: "Deposit into", withdrawal: "Withdraw from", adjustment: "Add entry to" };

export default function AccountsPage() {
  const q = useQuery({ queryKey: ["payment_accounts"], queryFn: () => api<{ data: PaymentAccount[]; total_balance_minor: number }>("/payment_accounts") });
  const [sel, setSel] = useState<string | null>(null);
  const entries = usePagedList<AccountEntry>(["account_entries", sel], `/payment_accounts/${sel}/entries`, {}, { enabled: !!sel });
  const [create, setCreate] = useState<{ name: string; kind: string; bank_name: string; account_no: string; opening_balance_minor: number } | null>(null);
  const [transfer, setTransfer] = useState<{ to_account_id: string; amount_minor: number; note: string } | null>(null);
  const [adjust, setAdjust] = useState<{ kind: AdjustKind; amount_minor: number; note: string } | null>(null);
  const [verify, setVerify] = useState<AccountVerify | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [reset, setReset] = useState(false);
  const createM = useSave<NonNullable<typeof create>>(["payment_accounts"], () => "/payment_accounts", { onSuccess: () => setCreate(null), success: "Account created" });
  const transferM = useAction<NonNullable<typeof transfer>>(["payment_accounts", "account_entries", "account_ledger"], (b) => api(`/payment_accounts/${sel}/transfer`, { method: "POST", body: b }), "Transferred");
  const adjustM = useAction<NonNullable<typeof adjust>>(["payment_accounts", "account_entries", "account_ledger"], (b) => api(`/payment_accounts/${sel}/adjust`, { method: "POST", body: b }), "Posted");
  const accounts = q.data?.data ?? [];
  const cur = accounts.find((a) => a.id === sel);
  const needs = !cur ? "Pick an account first" : undefined;
  const runVerify = async () => {
    if (!cur) return;
    setVerifying(true);
    try { setVerify(await api<AccountVerify>(`/payment_accounts/${cur.id}/verify`)); } finally { setVerifying(false); }
  };
  const startReset = () => { setReset(false); if (cur) setAdjust({ kind: "adjustment", amount_minor: -cur.current_balance_minor, note: `Reset ${cur.name} to zero` }); };
  return (
    <>
      <PageHeader icon={Landmark} title="Payment Accounts" description="Cash drawers, bank and wallet accounts. Every payment posts an entry." actions={<>
        <Link href="/admin/settings/payment-methods"><Button variant="secondary"><CreditCard className="h-4 w-4" /> Payment Methods</Button></Link>
        <Button variant="secondary" disabled={!cur || !cur.active} title={needs} onClick={() => setTransfer({ to_account_id: accounts.find((a) => a.id !== sel && a.active)?.id ?? "", amount_minor: 0, note: "" })}><ArrowLeftRight className="h-4 w-4" /> Transfer</Button>
        <Button variant="secondary" disabled={!cur || !cur.active} title={needs} onClick={() => setAdjust({ kind: "deposit", amount_minor: 0, note: "" })}><ArrowDownToLine className="h-4 w-4" /> Deposit</Button>
        <Button variant="secondary" disabled={!cur || !cur.active} title={needs} onClick={() => setAdjust({ kind: "withdrawal", amount_minor: 0, note: "" })}><ArrowUpFromLine className="h-4 w-4" /> Withdraw</Button>
        <Button variant="secondary" disabled={!cur || !cur.active} title={needs} onClick={() => setAdjust({ kind: "adjustment", amount_minor: 0, note: "" })}><SlidersHorizontal className="h-4 w-4" /> Add Entry</Button>
        <Button variant="secondary" disabled={!cur} title={needs} onClick={runVerify} loading={verifying}><ShieldCheck className="h-4 w-4" /> Verify</Button>
        <Button variant="secondary" disabled={!cur || !cur.active || !cur.current_balance_minor} title={!cur ? needs : !cur.current_balance_minor ? "Balance is already zero" : undefined} onClick={() => setReset(true)}><RotateCcw className="h-4 w-4" /> Reset</Button>
        <Button onClick={() => setCreate({ name: "", kind: "bank", bank_name: "", account_no: "", opening_balance_minor: 0 })}><Plus className="h-4 w-4" /> New Account</Button>
        <Link href={cur ? `/admin/finance/combined-ledger?payment_account=${cur.id}` : "/admin/finance/combined-ledger"}><Button variant="secondary"><BookOpen className="h-4 w-4" /> Ledger</Button></Link>
      </>} />
      <Cards>
        <SummaryCard label="Total Balance (All Accounts)" value={formatMoney(q.data?.total_balance_minor)} sub={`${accounts.length} accounts, till drawers not included`} icon={Landmark} tone="success" />
        {accounts.map((a) => <SummaryCard key={a.id} label={a.name} value={formatMoney(a.current_balance_minor)} sub={`${titleCase(a.kind)}${a.active ? "" : " · inactive"}`} icon={Landmark} tone={a.current_balance_minor < 0 ? "danger" : sel === a.id ? "primary" : "neutral"} />)}
      </Cards>
      {q.isLoading ? <Loading /> : (
        <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
          <Card>
            <CardBody className="space-y-1 p-2">
              {accounts.map((a) => (
                <button key={a.id} onClick={() => setSel(a.id)} className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm hover:bg-muted ${sel === a.id ? "bg-primary-soft" : ""}`} aria-pressed={sel === a.id}>
                  <span><span className="font-medium">{a.name}</span><span className="block text-xs text-fg-muted">{titleCase(a.kind)}{a.bank_name ? ` · ${a.bank_name}` : ""}{!a.active ? " · inactive" : ""}</span></span>
                  <span className="font-medium tabular">{formatMoney(a.current_balance_minor)}</span>
                </button>
              ))}
              {!accounts.length ? <p className="p-3 text-sm text-fg-muted">No accounts yet.</p> : null}
            </CardBody>
          </Card>
          <div>
            {cur ? (
              <>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div><span className="text-lg font-semibold">{cur.name}</span> <Badge>{titleCase(cur.kind)}</Badge> {cur.is_default ? <Badge variant="primary">default</Badge> : null}</div>
                  <span className="text-sm text-fg-secondary">Balance <span className="font-medium tabular text-fg">{formatMoney(cur.current_balance_minor)}</span></span>
                </div>
                <Table>
                  <THead><tr><TH>When</TH><TH>Kind</TH><TH>Description</TH><TH right>Amount</TH></tr></THead>
                  <TBody>
                    {entries.rows.length ? entries.rows.map((e) => (
                      <TR key={e.id}><TD className="text-fg-secondary">{formatDateTime(e.occurred_at)}</TD><TD><Badge>{titleCase(e.kind)}</Badge></TD><TD>{e.description}</TD><TD right className={e.amount_minor < 0 ? "text-danger" : "text-success"}>{formatMoney(e.amount_minor)}</TD></TR>
                    )) : <EmptyRow colSpan={4}>{entries.isLoading ? "Loading…" : "No entries"}</EmptyRow>}
                  </TBody>
                </Table>
                <LoadMore cursor={entries.nextCursor} onLoad={() => entries.fetchNextPage()} loading={entries.isFetchingNextPage} />
              </>
            ) : <p className="py-10 text-center text-sm text-fg-muted">Pick an account to see its entries and use Transfer, Deposit, Withdraw, Add Entry, Verify, Reset and Ledger on it.</p>}
          </div>
        </div>
      )}
      <Dialog open={!!create} onClose={() => setCreate(null)} title="New account" size="sm" footer={<><Button variant="secondary" onClick={() => setCreate(null)}>Cancel</Button><Button loading={createM.isPending} disabled={!create?.name} onClick={() => create && createM.mutate(create)}>Create</Button></>}>
        {create ? <div className="space-y-3">
          <Field label="Name"><Input value={create.name} onChange={(e) => setCreate({ ...create, name: e.target.value })} autoFocus /></Field>
          <Field label="Kind"><Select value={create.kind} onChange={(e) => setCreate({ ...create, kind: e.target.value })}>{["bank", "wallet", "cash", "safe", "custom"].map((k) => <option key={k} value={k}>{titleCase(k)}</option>)}</Select></Field>
          <Field label="Bank"><Input value={create.bank_name} onChange={(e) => setCreate({ ...create, bank_name: e.target.value })} /></Field>
          <Field label="Account no"><Input value={create.account_no} onChange={(e) => setCreate({ ...create, account_no: e.target.value })} /></Field>
          <Field label="Opening balance"><MoneyInput value={create.opening_balance_minor} onChange={(v) => setCreate({ ...create, opening_balance_minor: v })} /></Field>
        </div> : null}
      </Dialog>
      <Dialog open={!!transfer} onClose={() => setTransfer(null)} title={`Transfer from ${cur?.name}`} size="sm" footer={<><Button variant="secondary" onClick={() => setTransfer(null)}>Cancel</Button><Button loading={transferM.isPending} disabled={!transfer?.to_account_id || !transfer?.amount_minor} onClick={() => transfer && transferM.mutate(transfer, { onSuccess: () => setTransfer(null) })}>Transfer</Button></>}>
        {transfer ? <div className="space-y-3">
          <Field label="To account"><Select value={transfer.to_account_id} onChange={(e) => setTransfer({ ...transfer, to_account_id: e.target.value })}>{accounts.filter((a) => a.id !== sel && a.active).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
          <Field label="Amount"><MoneyInput value={transfer.amount_minor} onChange={(v) => setTransfer({ ...transfer, amount_minor: v })} /></Field>
          <Field label="Note"><Input value={transfer.note} onChange={(e) => setTransfer({ ...transfer, note: e.target.value })} /></Field>
        </div> : null}
      </Dialog>
      <Dialog open={!!adjust} onClose={() => setAdjust(null)} title={adjust ? `${ADJUST_TITLE[adjust.kind]} ${cur?.name}` : ""} description={adjust?.kind === "adjustment" ? "A signed entry: a negative amount takes money out." : undefined} size="sm" footer={<><Button variant="secondary" onClick={() => setAdjust(null)}>Cancel</Button><Button loading={adjustM.isPending} disabled={!adjust?.note || !adjust?.amount_minor} onClick={() => adjust && adjustM.mutate(adjust, { onSuccess: () => setAdjust(null) })}>Post</Button></>}>
        {adjust ? <div className="space-y-3">
          <Field label="Kind"><Select value={adjust.kind} onChange={(e) => setAdjust({ ...adjust, kind: e.target.value as AdjustKind })}><option value="deposit">Deposit</option><option value="withdrawal">Withdrawal</option><option value="adjustment">Adjustment (signed)</option></Select></Field>
          <Field label="Amount"><MoneyInput value={adjust.amount_minor} onChange={(v) => setAdjust({ ...adjust, amount_minor: v })} /></Field>
          <Field label="Note (required)"><Input value={adjust.note} onChange={(e) => setAdjust({ ...adjust, note: e.target.value })} /></Field>
        </div> : null}
      </Dialog>
      <Dialog open={!!verify} onClose={() => setVerify(null)} title={`Verify ${verify?.account.name}`} description="The stored balance against the sum of every ledger entry on the account." size="sm" footer={<Button variant="secondary" onClick={() => setVerify(null)}>Close</Button>}>
        {verify ? <div className="space-y-3">
          {verify.ok ? <Badge variant="success">Balance matches the ledger</Badge> : <Badge variant="danger">Balance differs from the ledger</Badge>}
          <KeyValue items={[
            { label: "Stored balance", value: formatMoney(verify.current_balance_minor) }, { label: "Ledger sum", value: formatMoney(verify.ledger_sum_minor) },
            { label: "Difference", value: <span className={verify.difference_minor ? "text-danger" : ""}>{formatMoney(verify.difference_minor)}</span> }, { label: "Entries", value: verify.entries },
            { label: "Checked", value: formatDateTime(verify.checked_at) },
          ]} />
          {!verify.ok ? <p className="text-sm text-fg-secondary">Post an Add Entry for the difference with a note saying why, so the books show the correction.</p> : null}
        </div> : null}
      </Dialog>
      <ConfirmDialog open={reset} onClose={() => setReset(false)} onConfirm={startReset} title={`Reset ${cur?.name} to zero?`} description={cur ? `Opens an adjustment of ${formatMoney(-cur.current_balance_minor)} so the balance becomes zero. The entry stays in the ledger with your note.` : undefined} confirmLabel="Continue" destructive />
    </>
  );
}
