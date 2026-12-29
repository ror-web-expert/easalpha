"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Vault, ArrowDownToLine, ArrowUpFromLine, Fuel, SlidersHorizontal, HandCoins, FileDown, Bike, Landmark } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import type { Rider, RiderMovementKind, RiderSettlement, RiderStatement, SettlementPreview } from "@/lib/types";
import type { RiderSummary } from "@/lib/types-people";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { exportTablePdf, rangeLabel, slugify } from "@/lib/pdf";
import { useCan } from "@/store/auth";
import { Cards, DateRangePicker, FilterBar, PageHeader, SearchInput, useBusinessToday, type DateRange } from "@/components/admin/page";
import { CategoryOptions, MOVEMENT_LABELS, movementVariant, useExpenseCategories, useRiders } from "@/components/admin/delivery";
import { RIDER_PERMS, lifetimeRemaining, movementDelta, vaultStatementPdf } from "@/components/admin/riders-helpers";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, Checkbox, Dialog, EmptyRow, EmptyState, Field, Input, Loading, MoneyInput, Select, Stat, SummaryCard, Switch, Table, TBody, TD, TH, THead, TR, Textarea } from "@/components/ui";
import { toast } from "@/store/toast";

// ARFAPOS Rider Vault (24 Dec 2026): cards Out With Riders | Issued | Returned | Spent | Adjustment | what the chosen rider holds
// (then EasAlpha's Open deliveries and Movements shown); Date | Search riders | Show riders holding nothing; Manage Riders | Adjust |
// Spend | Return | Issue Cash | Accounts, with EasAlpha's PDF and Settle after. The totals come from GET /riders/summary for the dates.
type MoveKind = Exclude<RiderMovementKind, "settle">;
interface MoveForm { kind: MoveKind; amount_minor: number; reason: string; category_id: string }
const MOVES: { kind: MoveKind; label: string; icon: typeof ArrowDownToLine; hint: string; cta: string }[] = [
  { kind: "issue", label: "Issue", icon: ArrowDownToLine, hint: "Company cash goes into the rider's hands (change float, fuel money).", cta: "Issue float" },
  { kind: "return", label: "Return", icon: ArrowUpFromLine, hint: "The rider hands float back without settling deliveries.", cta: "Take back" },
  { kind: "spend", label: "Spend", icon: Fuel, hint: "The rider spent from the float on the road. Recorded as an expense.", cta: "Record spend" },
  { kind: "adjust", label: "Adjust", icon: SlidersHorizontal, hint: "Correct the balance. Use a negative amount to reduce it.", cta: "Adjust" },
];

export default function RiderVaultPage() {
  const can = useCan();
  const qc = useQueryClient();
  // include_inactive: cash a switched-off rider still holds is the company's, so the rider stays here to return or
  // settle it and stays in Out With Riders (29 Dec 2026 review: such a rider left this page with the cash).
  const riders = useRiders({ include_inactive: "true" });
  const [riderId, setRiderId] = useState("");
  const today = useBusinessToday();
  const [range, setRange] = useState<DateRange>({ from: today, to: today });
  const [q, setQ] = useState("");
  const [showEmpty, setShowEmpty] = useState(false);
  const [move, setMove] = useState<MoveForm | null>(null);
  const [settling, setSettling] = useState(false);
  const [busy, setBusy] = useState(false);
  const cats = useExpenseCategories();
  const everyone = useMemo(() => riders.data ?? [], [riders.data]);
  const holding = useMemo(() => everyone.filter((r) => r.float_minor !== 0), [everyone]);
  // The pick list hides riders holding nothing unless asked for; when nobody holds cash it shows everyone.
  const needle = q.trim().toLowerCase();
  const all = useMemo(() => (showEmpty || !holding.length ? everyone : holding).filter((r) => !needle || r.name.toLowerCase().includes(needle) || (r.phone ?? "").includes(needle)), [everyone, holding, showEmpty, needle]);
  useEffect(() => { if ((!riderId || !all.some((r) => r.id === riderId)) && all.length) setRiderId(all.find((r) => r.float_minor > 0)?.id ?? all[0].id); }, [all, riderId]);
  const rider = all.find((r) => r.id === riderId);
  const summary = useQuery({ queryKey: ["rider_summary", range], enabled: !!(range.from && range.to), queryFn: () => api<RiderSummary>("/riders/summary", { query: { from: range.from, to: range.to } }) });
  const vault = summary.data?.cards;
  const statement = useQuery({ queryKey: ["rider_statement", riderId, range], enabled: !!riderId, queryFn: () => api<RiderStatement>(`/riders/${riderId}/statement`, { query: { from: range.from && range.to ? range.from : "", to: range.from && range.to ? range.to : "" } }) });
  const refresh = () => ["riders", "rider", "rider_statement", "rider_preview", "rider_settlements", "expenses", "accounts"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const canMove = can(...RIDER_PERMS.vault);
  const doMove = async () => {
    if (!move || !riderId) return;
    setBusy(true);
    try {
      await api(`/riders/${riderId}/float`, { method: "POST", body: { kind: move.kind, amount_minor: move.amount_minor, reason: move.reason || undefined, category_id: move.kind === "spend" && move.category_id ? move.category_id : undefined } });
      toast.success(`${MOVEMENT_LABELS[move.kind]} ${formatMoney(Math.abs(move.amount_minor))}`); setMove(null); refresh();
    } catch (e) { toast.error("Could not move cash", errorMessage(e)); }
    finally { setBusy(false); }
  };
  const rows = statement.data?.rows ?? [];
  const totalFloat = everyone.reduce((a, r) => a + r.float_minor, 0);
  const openMove = (kind: MoveKind) => setMove({ kind, amount_minor: 0, reason: "", category_id: "" });
  const ranged = !!(range.from && range.to);
  const opening = statement.data?.opening_minor ?? 0;
  const exportPdf = () => {
    if (!rider || !statement.data) return;
    const pdf = vaultStatementPdf(statement.data, { ranged, fromLabel: formatDate(range.from), label: (k) => MOVEMENT_LABELS[k] ?? titleCase(k), when: formatDateTime, money: formatMoney });
    exportTablePdf({
      title: `Rider Vault statement: ${rider.name}`, subtitle: ranged ? rangeLabel(range.from, range.to) : "All movements",
      columns: [{ header: "When", key: "when" }, { header: "Movement", key: "kind" }, { header: "Reason", key: "reason" }, { header: "Amount", key: "amount", align: "right" }, { header: "Balance", key: "balance", align: "right" }],
      rows: pdf.rows,
      footer: [
        ranged ? `Brought forward ${formatMoney(pdf.opening)} · Movements ${formatMoney(pdf.moved)} · Held on ${formatDate(range.to)}: ${formatMoney(pdf.closing)}` : `Balance after the last movement: ${formatMoney(pdf.closing)}`,
        `Float held now: ${formatMoney(rider.float_minor)}`,
      ],
      filename: `rider-vault-${slugify(rider.name, `rider-${rider.id.slice(0, 8)}`)}${ranged ? `-${range.from}-${range.to}` : ""}.pdf`,
    });
  };
  return (
    <>
      <PageHeader icon={Vault} title="Rider Vault" description="Company cash riders are holding, with Issue, Return, Spend and Adjust movements and a per-rider statement. Settle at the end of the shift to take back cash collected and float."
        actions={<>
          <Link href="/admin/riders/manage"><Button variant="secondary"><Bike className="h-4 w-4" /> Manage Riders</Button></Link>
          {canMove ? <>
            <Button variant="secondary" disabled={!rider} onClick={() => openMove("adjust")}><SlidersHorizontal className="h-4 w-4" /> Adjust</Button>
            <Button variant="secondary" disabled={!rider} onClick={() => openMove("spend")}><Fuel className="h-4 w-4" /> Spend</Button>
            <Button variant="secondary" disabled={!rider} onClick={() => openMove("return")}><ArrowUpFromLine className="h-4 w-4" /> Return</Button>
            <Button disabled={!rider} onClick={() => openMove("issue")}><ArrowDownToLine className="h-4 w-4" /> Issue Cash</Button>
          </> : null}
          <Link href="/admin/finance/payment-accounts"><Button variant="secondary"><Landmark className="h-4 w-4" /> Accounts</Button></Link>
          <Button variant="secondary" onClick={exportPdf} disabled={!rider || !rows.length}><FileDown className="h-4 w-4" /> PDF</Button>
          {canMove ? <Button variant="secondary" disabled={!rider} onClick={() => setSettling(true)}><HandCoins className="h-4 w-4" /> Settle</Button> : null}
        </>} />
      <Cards>
        <SummaryCard label="Out With Riders" value={formatMoney(totalFloat)} sub={`${holding.length} rider${holding.length === 1 ? "" : "s"} holding cash now`} tone="warning" />
        <SummaryCard label="Issued" value={formatMoney(vault?.issued_minor)} sub={ranged ? rangeLabel(range.from, range.to) : "Pick dates"} tone="info" />
        <SummaryCard label="Returned" value={formatMoney(vault?.returned_minor)} tone="success" />
        <SummaryCard label="Spent" value={formatMoney(vault?.spent_minor)} tone="neutral" />
        <SummaryCard label="Adjustment" value={formatMoney(vault?.adjustment_minor)} tone="neutral" />
        <SummaryCard label={rider ? `${rider.name} holds` : "Rider holds"} value={formatMoney(rider?.float_minor ?? 0)} sub={rider?.temporary ? lifetimeRemaining(rider) : rider ? titleCase(rider.status) : "Pick a rider"} tone={rider && rider.float_minor > 0 ? "info" : "neutral"} />
        <SummaryCard label="Open deliveries" value={rider?.open_deliveries ?? 0} sub="Not yet delivered or failed" tone="neutral" />
        <SummaryCard label="Movements shown" value={rows.length} sub={ranged ? `${rangeLabel(range.from, range.to)} · brought forward ${formatMoney(opening)}` : "All time"} tone="neutral" />
      </Cards>
      <FilterBar>
        <DateRangePicker value={range} onChange={setRange} />
        {range.from || range.to ? <Button variant="ghost" size="sm" onClick={() => setRange({ from: "", to: "" })}>All time</Button> : null}
        <SearchInput value={q} onChange={setQ} placeholder="Search riders" className="sm:w-56" />
        <Checkbox label="Show riders holding nothing" checked={showEmpty} onChange={(e) => setShowEmpty(e.target.checked)} />
        <Select className="w-auto min-w-56" value={riderId} onChange={(e) => setRiderId(e.target.value)} aria-label="Rider">
          {!all.length ? <option value="">No riders</option> : null}
          {all.map((r) => <option key={r.id} value={r.id}>{r.name}{r.temporary ? " (temporary)" : ""}{r.active === false ? " (inactive)" : ""} · {formatMoney(r.float_minor)}</option>)}
        </Select>
      </FilterBar>
      {!riders.isLoading && !everyone.length ? <EmptyState icon={Vault} title="No riders" hint="Add a rider first, then issue float from here." action={<Link href="/admin/riders/manage"><Button>Manage Riders</Button></Link>} /> : null}
      {!riders.isLoading && everyone.length && !all.length ? <EmptyState icon={Vault} title="No rider matches" hint="Clear the search or tick Show riders holding nothing." /> : null}
      {rider ? (
        <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
          <div className="space-y-3">
            {MOVES.map((m) => (
              <Card key={m.kind} className="p-3">
                <div className="flex items-start gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary-soft text-primary-ink"><m.icon className="h-5 w-5" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{m.label}</div>
                    <p className="text-xs text-fg-secondary">{m.hint}</p>
                    {canMove ? <Button size="sm" variant="secondary" className="mt-2" onClick={() => openMove(m.kind)}>{m.cta}</Button> : null}
                  </div>
                </div>
              </Card>
            ))}
            {!canMove ? <p className="text-xs text-fg-muted">You can read statements. Moving cash needs the cash in/out, shifts or staff permission.</p> : null}
          </div>
          <Card>
            <CardHeader><CardTitle>Statement</CardTitle><span className="text-sm text-fg-secondary">Running balance after each movement</span></CardHeader>
            <CardBody className="p-0">
              {statement.isLoading ? <Loading /> : (
                <Table>
                  <THead><tr><TH>When</TH><TH>Movement</TH><TH>Reason</TH><TH right>Amount</TH><TH right>Balance</TH></tr></THead>
                  <TBody>
                    {rows.length ? [...rows].reverse().map((m) => {
                      // By what the row did to the float, as the PDF prints it: a voided spend's row is a spend that put
                      // money back, and it read as a red minus beside a balance that went up (29 Dec 2026 check).
                      const out = movementDelta(m) < 0;
                      return (
                        <TR key={m.id}>
                          <TD className="text-fg-secondary"><div>{formatDateTime(m.occurred_at)}</div><div className="text-xs text-fg-muted">Day {formatDate(m.business_day)}</div></TD>
                          <TD><Badge variant={movementVariant(m.kind)}>{MOVEMENT_LABELS[m.kind] ?? titleCase(m.kind)}</Badge>{m.expense_id ? <span className="ml-2 text-xs text-fg-muted">expense</span> : null}{m.settlement_id ? <span className="ml-2 text-xs text-fg-muted">settlement</span> : null}</TD>
                          <TD className="text-fg-secondary">{m.reason ?? "-"}</TD>
                          <TD right className={out ? "text-danger" : "text-success"}>{out ? "-" : "+"}{formatMoney(Math.abs(m.amount_minor))}</TD>
                          <TD right className="font-medium">{formatMoney(m.balance_minor ?? 0)}</TD>
                        </TR>
                      );
                    }) : <EmptyRow colSpan={5}>No movements{range.from && range.to ? " in this range" : " yet"}. Issue float to start the statement.</EmptyRow>}
                    {ranged && statement.data ? (
                      <TR>
                        <TD className="text-fg-secondary">Before {formatDate(range.from)}</TD>
                        <TD><Badge variant="neutral">Brought forward</Badge></TD>
                        <TD className="text-fg-secondary">Held before this range</TD>
                        <TD right />
                        <TD right className="font-medium">{formatMoney(opening)}</TD>
                      </TR>
                    ) : null}
                  </TBody>
                </Table>
              )}
            </CardBody>
          </Card>
        </div>
      ) : null}

      <Dialog open={!!move} onClose={() => setMove(null)} title={move ? MOVES.find((m) => m.kind === move.kind)?.cta : ""} description={move ? `${rider?.name} holds ${formatMoney(rider?.float_minor ?? 0)}. ${MOVES.find((m) => m.kind === move.kind)?.hint ?? ""}` : undefined} size="sm"
        footer={<><Button variant="secondary" onClick={() => setMove(null)}>Cancel</Button><Button loading={busy} disabled={!move || move.amount_minor === 0 || (move.kind !== "adjust" && move.amount_minor < 0) || (move.kind === "spend" && !move.reason.trim())} onClick={doMove}>{move ? MOVES.find((m) => m.kind === move.kind)?.cta : "Save"}</Button></>}>
        {move ? (
          <div className="space-y-3">
            <Field label="Kind">
              <Select value={move.kind} onChange={(e) => setMove({ ...move, kind: e.target.value as MoveKind })}>{MOVES.map((m) => <option key={m.kind} value={m.kind}>{m.label}</option>)}</Select>
            </Field>
            <Field label="Amount" hint={move.kind === "adjust" ? "Negative lowers the balance" : move.kind === "return" || move.kind === "spend" ? `Holds ${formatMoney(rider?.float_minor ?? 0)}` : undefined}><MoneyInput value={move.amount_minor} onChange={(v) => setMove({ ...move, amount_minor: v })} autoFocus /></Field>
            {move.kind === "spend" ? <Field label="Expense category" hint="Defaults to Transport when empty"><Select value={move.category_id} onChange={(e) => setMove({ ...move, category_id: e.target.value })}><option value="">Transport (default)</option><CategoryOptions categories={cats.data} /></Select></Field> : null}
            <Field label={move.kind === "spend" ? "What was it for?" : "Reason"}><Input value={move.reason} onChange={(e) => setMove({ ...move, reason: e.target.value })} placeholder={move.kind === "spend" ? "Petrol, puncture" : move.kind === "issue" ? "Morning float" : "Reason"} /></Field>
          </div>
        ) : null}
      </Dialog>

      {rider ? <SettleDialog open={settling} rider={rider} onClose={() => setSettling(false)} onSettled={() => { setSettling(false); refresh(); }} /> : null}
    </>
  );
}

function SettleDialog({ open, rider, onClose, onSettled }: { open: boolean; rider: Rider; onClose: () => void; onSettled: () => void }) {
  const preview = useQuery({ queryKey: ["rider_preview", rider.id], enabled: open, queryFn: () => api<SettlementPreview>(`/riders/${rider.id}/settlement_preview`) });
  const [handed, setHanded] = useState(0);
  const [note, setNote] = useState("");
  const [keepFloat, setKeepFloat] = useState(false);
  const [busy, setBusy] = useState(false);
  const p = preview.data;
  const expected = p ? (keepFloat ? p.cash_collected_minor : p.expected_minor) : 0;
  useEffect(() => { if (p) setHanded(keepFloat ? p.cash_collected_minor : p.expected_minor); }, [p, keepFloat]);
  const settle = async () => {
    setBusy(true);
    try {
      const r = await api<{ settlement: RiderSettlement; rider: Rider }>(`/riders/${rider.id}/settle`, { method: "POST", body: { handed_in_minor: handed, note: note || undefined, keep_float: keepFloat } });
      toast.success(`Settled ${r.settlement.label}`, r.settlement.difference_minor === 0 ? "Exact" : r.settlement.difference_minor < 0 ? `Short by ${formatMoney(-r.settlement.difference_minor)}` : `Over by ${formatMoney(r.settlement.difference_minor)}`);
      setNote(""); onSettled();
    } catch (e) { toast.error("Could not settle", errorMessage(e)); }
    finally { setBusy(false); }
  };
  const diff = handed - expected;
  return (
    <Dialog open={open} onClose={onClose} title={`Settle ${rider.name}`} description="The cash collected on delivered orders not yet paid at the till, plus the float held, is what the rider hands in. Settling pays those orders in cash into the drawer; orders already paid at the till were handed in then and are not counted again. A shortfall posts an adjustment and raises an alert." size="md"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!p || (p.deliveries_count === 0 && p.float_held_minor === 0)} onClick={settle}><HandCoins className="h-4 w-4" /> Settle {formatMoney(handed)}</Button></>}>
      {preview.isLoading || !p ? <Loading /> : (
        <div className="space-y-3">
          <Stat label="Unsettled deliveries" value={p.deliveries_count} />
          {p.paid_at_till_minor ? <Stat label="Already paid at the till" value={formatMoney(p.paid_at_till_minor)} className="text-fg-muted" /> : null}
          {p.voided_minor ? <><Stat label="Collected on orders voided since" value={formatMoney(p.voided_minor)} tone="danger" /><p className="text-xs text-fg-muted">Not in Expected, and the till took nothing for these orders. Ask the rider whether the customer got this cash back; if not, add it to Handed in.</p></> : null}
          {p.completed_unpaid_minor ? <><Stat label="Collected on orders completed unpaid" value={formatMoney(p.completed_unpaid_minor)} tone="danger" /><p className="text-xs text-fg-muted">Not in Expected, and the till took nothing for these orders. Reopen the order and its cash is expected here and taken as its payment; or, if the rider hands the cash in now, add it to Handed in.</p></> : null}
          <Stat label={p.paid_at_till_minor ? "Cash still with the rider" : "Cash collected"} value={formatMoney(p.cash_collected_minor)} />
          <Stat label="Float held" value={formatMoney(p.float_held_minor)} className={keepFloat ? "line-through opacity-60" : ""} />
          <Stat label="Expected" value={formatMoney(expected)} className="border-t pt-2 font-semibold" />
          <Switch checked={keepFloat} onChange={setKeepFloat} label="Rider keeps the float for the next shift" />
          <Field label="Handed in"><MoneyInput value={handed} onChange={setHanded} /></Field>
          <Stat label="Difference" value={diff === 0 ? "Exact" : `${diff > 0 ? "+" : "-"}${formatMoney(Math.abs(diff))}`} tone={diff < 0 ? "danger" : diff > 0 ? "success" : undefined} />
          <Field label="Note"><Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Short by Rs 10, will adjust tomorrow" /></Field>
          {p.deliveries.length ? (
            <div className="max-h-40 overflow-y-auto rounded-md border text-xs">
              {p.deliveries.map((d) => <div key={d.id} className="flex justify-between border-b px-3 py-1.5 last:border-b-0"><span className="font-mono">{d.order_label}</span><span className="text-fg-secondary">{d.delivered_at ? formatDateTime(d.delivered_at) : titleCase(d.status)}</span><span className="font-medium">{d.cash_collected_minor != null ? formatMoney(d.cash_collected_minor) : "-"}</span></div>)}
            </div>
          ) : null}
        </div>
      )}
    </Dialog>
  );
}
