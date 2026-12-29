"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Ban, FileDown, HandCoins, PackageCheck, PackageX, Pencil, Send, ShoppingCart, Trash2 } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import type { GoodsReceipt, PurchaseOrderLine, PurchaseOrderRow } from "@/lib/types";
import { formatMoney, formatUnitPrice } from "@/lib/money";
import { formatDate, formatDateTime, isoDay } from "@/lib/dates";
import { formatBaseQty, fromBase } from "@/lib/units";
import { titleCase } from "@/lib/utils";
import { exportTablePdf } from "@/lib/pdf";
import { useCan } from "@/store/auth";
import { PageHeader } from "@/components/admin/page";
import { useSections, useUnits } from "@/components/admin/stock";
import { poStatusVariant, postedStatusVariant, RecordNotShown } from "@/components/admin/purchasing";
import { PayOrderDialog } from "@/components/admin/purchasing-dialogs";
import { canCloseOrder, orderDue, poActions, poPaymentLabel } from "@/components/admin/purchasing-helpers";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, ConfirmDialog, Dialog, EmptyRow, Field, Input, KeyValue, Loading, MoneyInput, Select, Table, TBody, TD, TH, THead, TR, Textarea } from "@/components/ui";
import { toast } from "@/store/toast";

const KEYS = ["purchase_orders", "purchase_order", "purchase_orders_summary", "goods_receipts", "purchasing_summary", "purchasing_aging", "suppliers", "suppliers_all", "supplier", "supplier_ledger", "stock_levels", "stock_items", "stock_item", "stock_documents", "supplier_prices", "supplier_ranking"];
interface ReceiveLine { line: PurchaseOrderLine; include: boolean; quantity: string; unit_cost_minor: number; batch_no: string; expires_on: string }

export default function PurchaseOrderPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const can = useCan();
  const order = useQuery({ queryKey: ["purchase_order", id], queryFn: () => api<PurchaseOrderRow>(`/purchase_orders/${id}`) });
  const units = useUnits();
  const sections = useSections();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [closeOpen, setCloseOpen] = useState(false);
  const [closeReason, setCloseReason] = useState("");
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [edit, setEdit] = useState({ expected_on: "", note: "" });
  const [rx, setRx] = useState<ReceiveLine[]>([]);
  const [rxMeta, setRxMeta] = useState({ invoice_ref: "", received_on: isoDay(), section_id: "", note: "" });
  const [busy, setBusy] = useState<string | null>(null);
  const po = order.data;
  const invalidate = () => KEYS.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  useEffect(() => {
    if (!receiveOpen || !po?.lines) return;
    setRx(po.lines.map((l) => {
      const unit = units.data?.find((u) => u.id === l.unit_id);
      const base = units.data?.find((u) => u.code === l.base_unit_code);
      const outstanding = unit && base ? fromBase(Number(l.outstanding_base_qty), unit, base) : Number(l.outstanding_base_qty);
      return { line: l, include: outstanding > 0, quantity: outstanding > 0 ? String(Number(outstanding.toFixed(3))) : "", unit_cost_minor: l.unit_cost_minor, batch_no: "", expires_on: "" };
    }));
    setRxMeta({ invoice_ref: "", received_on: isoDay(), section_id: "", note: "" });
  }, [receiveOpen, po, units.data]);
  useEffect(() => { if (editOpen && po) setEdit({ expected_on: po.expected_on ?? "", note: po.note ?? "" }); }, [editOpen, po]);
  // An order that did not load says why (another branch's order opened from the supplier ledger, or one that is gone);
  // the spinner stayed for good before.
  if (!po && order.isError) return <RecordNotShown error={order.error} what="purchase order" backHref="/admin/purchasing/purchase-orders" backLabel="Back to purchase orders" onRetry={() => order.refetch()} />;
  if (order.isLoading || !po) return <Loading />;
  const due = orderDue(po);
  const allowed = poActions(po.status, can, po.payment_status, due);
  const pay = poPaymentLabel(po.payment_status);
  const act = async (what: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(what);
    try { await fn(); invalidate(); toast.success(ok); return true; }
    catch (e) { toast.error("Action failed", errorMessage(e)); return false; }
    finally { setBusy(null); }
  };
  const send = () => act("send", () => api(`/purchase_orders/${po.id}/send`, { method: "POST" }), `${po.label} sent`);
  const cancel = async () => { if (await act("cancel", () => api(`/purchase_orders/${po.id}/cancel`, { method: "POST", body: { reason: cancelReason || undefined } }), `${po.label} cancelled`)) setCancelOpen(false); };
  const close = async () => { if (await act("close", () => api(`/purchase_orders/${po.id}/close`, { method: "POST", body: { reason: closeReason || undefined } }), `${po.label} closed`)) setCloseOpen(false); };
  const remove = async () => { if (await act("delete", () => api(`/purchase_orders/${po.id}`, { method: "DELETE" }), `${po.label} deleted`)) router.replace("/admin/purchasing/purchase-orders"); };
  const saveEdit = async () => { if (await act("edit", () => api(`/purchase_orders/${po.id}`, { method: "PATCH", body: { expected_on: edit.expected_on || null, note: edit.note || null } }), `${po.label} updated`)) setEditOpen(false); };
  const receive = async () => {
    const chosen = rx.filter((r) => r.include && Number(r.quantity) > 0);
    const ok = await act("receive", () => api<{ receipt: GoodsReceipt; purchase_order: PurchaseOrderRow }>(`/purchase_orders/${po.id}/receive`, { method: "POST", body: {
      invoice_ref: rxMeta.invoice_ref || undefined, received_on: rxMeta.received_on || undefined, section_id: rxMeta.section_id || undefined, note: rxMeta.note || undefined,
      lines: chosen.map((r) => ({ purchase_order_line_id: r.line.id, quantity: r.quantity, unit_cost_minor: r.unit_cost_minor, batch_no: r.batch_no || null, expires_on: r.expires_on || null })),
    } }), "Goods received");
    if (ok) setReceiveOpen(false);
  };
  // Received and still to come are shown in the unit the line was ordered in (2 g ordered: 0 g received, 2 g to come),
  // not in the item's base unit (it printed 0.002 kg). Unit prices keep their paisa (Rs 1.50 per g, not Rs 2).
  const inOrderedUnit = (l: PurchaseOrderLine, baseQty: string) => {
    const unit = units.data?.find((u) => u.id === l.unit_id);
    const base = units.data?.find((u) => u.code === l.base_unit_code);
    if (!unit || !base) return formatBaseQty(baseQty, l.base_unit_code);
    return `${fromBase(Number(baseQty), unit, base).toLocaleString("en-US", { maximumFractionDigits: 3 })} ${unit.code}`;
  };
  const downloadPdf = () => exportTablePdf({
    title: `Purchase order ${po.label}`,
    details: [["Supplier", po.supplier_name], ["Status", titleCase(po.status)], ["Order date", formatDate(po.created_at)], ...(po.expected_on ? [["Expected", formatDate(po.expected_on)] as [string, string]] : [])],
    columns: [{ header: "Item", key: "item" }, { header: "Ordered", key: "ordered", align: "right" }, { header: "Unit price", key: "cost", align: "right" }, { header: "Line total", key: "total", align: "right" }, { header: "Received", key: "received", align: "right" }, { header: "Still to come", key: "outstanding", align: "right" }],
    rows: (po.lines ?? []).map((l) => ({ item: l.item_name, ordered: `${Number(l.quantity).toLocaleString("en-US", { maximumFractionDigits: 3 })} ${l.unit_code}`, cost: `${formatUnitPrice(l.unit_cost_minor)} / ${l.unit_code}`, total: formatMoney(l.line_total_minor), received: inOrderedUnit(l, l.received_base_qty), outstanding: inOrderedUnit(l, l.outstanding_base_qty) })),
    footer: [`Order total ${formatMoney(po.total_minor)}${po.payable_minor !== po.total_minor ? `   ·   Payable as received ${formatMoney(po.payable_minor)}` : ""}   ·   Paid ${formatMoney(po.paid_minor)}   ·   Balance due ${formatMoney(due)} (${pay.text})`, ...(po.note ? [`Note: ${po.note}`] : [])],
    filename: `${po.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.pdf`,
  });
  const rxTotal = rx.filter((r) => r.include).reduce((a, r) => a + Math.round(r.unit_cost_minor * (Number(r.quantity) || 0)), 0);
  return (
    <>
      <PageHeader icon={ShoppingCart} title={po.label} description={`${po.supplier_name} · created ${formatDateTime(po.created_at)}`} actions={<>
        <Link href="/admin/purchasing/purchase-orders"><Button variant="ghost"><ArrowLeft className="h-4 w-4" /> Orders</Button></Link>
        <Button variant="secondary" onClick={downloadPdf} disabled={!po.lines?.length}><FileDown className="h-4 w-4" /> Download PDF</Button>
        {allowed.edit ? <Button variant="secondary" onClick={() => setEditOpen(true)}><Pencil className="h-4 w-4" /> Edit</Button> : null}
        {allowed.send ? <Button variant="secondary" onClick={send} loading={busy === "send"} disabled={!po.lines?.length}><Send className="h-4 w-4" /> Send</Button> : null}
        {allowed.delete ? <Button variant="ghost" onClick={() => setDeleteOpen(true)}><Trash2 className="h-4 w-4 text-danger" /> Delete</Button> : null}
        {allowed.cancel ? <Button variant="destructive" onClick={() => setCancelOpen(true)}><Ban className="h-4 w-4" /> Cancel</Button> : null}
        {canCloseOrder(po.status, can) ? <Button variant="secondary" onClick={() => setCloseOpen(true)}><PackageX className="h-4 w-4" /> Close order</Button> : null}
        {allowed.receive ? <Button variant={allowed.pay ? "secondary" : "primary"} onClick={() => setReceiveOpen(true)}><PackageCheck className="h-4 w-4" /> Receive</Button> : null}
        {allowed.pay ? <Button onClick={() => setPayOpen(true)}><HandCoins className="h-4 w-4" /> Pay {formatMoney(due)}</Button> : null}
      </>} />
      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Details</CardTitle><span className="flex gap-2"><Badge variant={poStatusVariant(po.status)}>{titleCase(po.status)}</Badge><Badge variant={pay.variant}>{pay.text}</Badge></span></CardHeader>
          <CardBody>
            <KeyValue items={[
              { label: "Supplier", value: <Link href={`/admin/suppliers/${po.supplier_id}`} className="text-primary hover:underline">{po.supplier_name}</Link> },
              ...(po.purchaser_name ? [{ label: "Purchaser", value: po.purchaser_name }] : []),
              { label: "Expected", value: po.expected_on ? formatDate(po.expected_on) : "-" },
              { label: "Total", value: formatMoney(po.total_minor) },
              // What the receipts billed, when the delivery came at another quantity or price than was ordered.
              ...(po.payable_minor !== po.total_minor ? [{ label: "Payable (as received)", value: formatMoney(po.payable_minor) }] : []),
              { label: "Paid", value: <span className={po.paid_minor ? "text-success" : ""}>{formatMoney(po.paid_minor)}</span> },
              { label: "Outstanding", value: <span className={due ? "text-danger" : ""}>{formatMoney(due)}</span> },
              { label: "Lines", value: po.line_count },
              ...(po.sent_at ? [{ label: "Sent", value: formatDateTime(po.sent_at) }] : []),
              ...(po.received_at ? [{ label: "Fully received", value: formatDateTime(po.received_at) }] : []),
              ...(po.cancelled_at ? [{ label: "Cancelled", value: formatDateTime(po.cancelled_at) }] : []),
            ]} />
            {po.note ? <p className="mt-3 border-t pt-3 text-sm text-fg-secondary">{po.note}</p> : null}
            {po.status === "partial" ? <p className="mt-3 text-xs text-fg-muted">Partly received. A partial order cannot be cancelled; receive the rest when it arrives, or close the order if the rest will not come.</p> : null}
            {po.status === "draft" ? <p className="mt-3 text-xs text-fg-muted">A draft can be paid only after it is sent or received.</p> : null}
            <p className="mt-3 text-xs text-fg-muted">Payments show on the <Link href={`/admin/suppliers/ledger?supplier_id=${po.supplier_id}`} className="text-primary hover:underline">supplier ledger</Link>.</p>
          </CardBody>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Lines</CardTitle></CardHeader>
          <Table>
            <THead><tr><TH>Item</TH><TH right>Ordered</TH><TH right>Cost</TH><TH right>Line total</TH><TH right>Received</TH><TH right>Outstanding</TH></tr></THead>
            <TBody>
              {po.lines?.length ? po.lines.map((l) => {
                const outstanding = Number(l.outstanding_base_qty);
                return (
                  <TR key={l.id}>
                    <TD><Link href={`/admin/inventory/items/${l.stock_item_id}`} className="font-medium text-primary hover:underline">{l.item_name}</Link></TD>
                    <TD right>{Number(l.quantity).toLocaleString("en-US", { maximumFractionDigits: 3 })} {l.unit_code}</TD>
                    <TD right className="text-fg-secondary">{formatMoney(l.unit_cost_minor)} / {l.unit_code}</TD>
                    <TD right>{formatMoney(l.line_total_minor)}</TD>
                    <TD right className={Number(l.received_base_qty) > 0 ? "text-success" : "text-fg-muted"}>{formatBaseQty(l.received_base_qty, l.base_unit_code)}</TD>
                    <TD right className={outstanding > 0 && po.status !== "cancelled" ? "font-medium text-warning" : "text-fg-muted"}>{formatBaseQty(l.outstanding_base_qty, l.base_unit_code)}</TD>
                  </TR>
                );
              }) : <EmptyRow colSpan={6}>No lines.</EmptyRow>}
            </TBody>
          </Table>
        </Card>
      </div>
      <h2 className="mb-3 text-base font-semibold">Goods received against this order</h2>
      <Table>
        <THead><tr><TH>Receipt</TH><TH>Status</TH><TH>Received</TH><TH>Invoice</TH><TH right>Lines</TH><TH right>Total</TH></tr></THead>
        <TBody>
          {po.receipts?.length ? po.receipts.map((g) => (
            <TR key={g.id}><TD><Link href={`/admin/purchasing/goods-received/${g.id}`} className="font-mono font-medium text-primary hover:underline">{g.label}</Link></TD><TD><Badge variant={postedStatusVariant(g.status)}>{g.status}</Badge></TD><TD className="text-fg-secondary">{formatDate(g.received_on)}</TD><TD className="text-fg-secondary">{g.invoice_ref ?? "-"}</TD><TD right>{g.line_count}</TD><TD right>{formatMoney(g.total_minor)}</TD></TR>
          )) : <EmptyRow colSpan={6}>Nothing received yet.</EmptyRow>}
        </TBody>
      </Table>
      <Dialog open={receiveOpen} onClose={() => setReceiveOpen(false)} title={`Receive ${po.label}`} description="Quantities default to what is still outstanding; change them for a partial delivery. Costs default to the order." size="xl"
        footer={<><span className="mr-auto self-center text-sm text-fg-secondary">Receipt total <span className="font-semibold text-fg tabular">{formatMoney(rxTotal)}</span></span><Button variant="secondary" onClick={() => setReceiveOpen(false)}>Cancel</Button><Button onClick={receive} loading={busy === "receive"} disabled={!rx.some((r) => r.include && Number(r.quantity) > 0)}>Post receipt</Button></>}>
        <div className="mb-3 grid gap-3 sm:grid-cols-3">
          <Field label="Invoice / GRN reference"><Input value={rxMeta.invoice_ref} onChange={(e) => setRxMeta({ ...rxMeta, invoice_ref: e.target.value })} placeholder="INV-123" autoFocus /></Field>
          <Field label="Received on"><Input type="date" max={isoDay()} value={rxMeta.received_on} onChange={(e) => setRxMeta({ ...rxMeta, received_on: e.target.value })} /></Field>
          <Field label="Into section"><Select value={rxMeta.section_id} onChange={(e) => setRxMeta({ ...rxMeta, section_id: e.target.value })}><option value="">Default section</option>{sections.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        </div>
        <Table>
          <THead><tr><TH></TH><TH>Item</TH><TH right>Outstanding</TH><TH right>Receive</TH><TH right>Cost per unit</TH><TH>Batch</TH><TH>Expires</TH></tr></THead>
          <TBody>
            {rx.map((r, i) => (
              <TR key={r.line.id} className={!r.include ? "opacity-50" : ""}>
                <TD><input type="checkbox" className="h-4 w-4" checked={r.include} onChange={(e) => setRx((ls) => ls.map((x, j) => (j === i ? { ...x, include: e.target.checked } : x)))} aria-label="Include" /></TD>
                <TD className="font-medium">{r.line.item_name}</TD>
                <TD right className="text-fg-secondary">{formatBaseQty(r.line.outstanding_base_qty, r.line.base_unit_code)}</TD>
                <TD right><div className="flex items-center justify-end gap-1"><Input type="number" inputMode="decimal" min={0} step="any" className="w-24 tabular" value={r.quantity} disabled={!r.include} onChange={(e) => setRx((ls) => ls.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} /><span className="text-xs text-fg-muted">{r.line.unit_code}</span></div></TD>
                <TD right><MoneyInput className="w-28" value={r.unit_cost_minor} disabled={!r.include} onChange={(v) => setRx((ls) => ls.map((x, j) => (j === i ? { ...x, unit_cost_minor: v } : x)))} /></TD>
                <TD><Input className="w-28" value={r.batch_no} disabled={!r.include} onChange={(e) => setRx((ls) => ls.map((x, j) => (j === i ? { ...x, batch_no: e.target.value } : x)))} /></TD>
                <TD><Input type="date" className="w-36" value={r.expires_on} disabled={!r.include} onChange={(e) => setRx((ls) => ls.map((x, j) => (j === i ? { ...x, expires_on: e.target.value } : x)))} /></TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </Dialog>
      <Dialog open={cancelOpen} onClose={() => setCancelOpen(false)} title={`Cancel ${po.label}?`} description="Nothing was received, so stock is not affected. Tell the supplier." size="sm"
        footer={<><Button variant="secondary" onClick={() => setCancelOpen(false)}>Keep</Button><Button variant="destructive" onClick={cancel} loading={busy === "cancel"}>Cancel order</Button></>}>
        <Field label="Reason"><Input value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Supplier out of stock, ordered twice…" autoFocus /></Field>
      </Dialog>
      <Dialog open={closeOpen} onClose={() => setCloseOpen(false)} title={`Close ${po.label}?`} description="Use this when the supplier will not send the rest. What was received stays in stock and stays owed to the supplier. The rest is no longer counted as on order, and the order reads Received." size="sm"
        footer={<><Button variant="secondary" onClick={() => setCloseOpen(false)}>Keep open</Button><Button onClick={close} loading={busy === "close"}>Close order</Button></>}>
        <Field label="Reason"><Input value={closeReason} onChange={(e) => setCloseReason(e.target.value)} placeholder="Supplier out of stock, rest not needed…" autoFocus /></Field>
      </Dialog>
      <Dialog open={editOpen} onClose={() => setEditOpen(false)} title={`Edit ${po.label}`} description="Only drafts can be edited. To change the lines, cancel this draft and create a new order." size="sm"
        footer={<><Button variant="secondary" onClick={() => setEditOpen(false)}>Cancel</Button><Button onClick={saveEdit} loading={busy === "edit"}>Save</Button></>}>
        <div className="space-y-3">
          <Field label="Expected delivery"><Input type="date" value={edit.expected_on} onChange={(e) => setEdit({ ...edit, expected_on: e.target.value })} autoFocus /></Field>
          <Field label="Note"><Textarea value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} /></Field>
        </div>
      </Dialog>
      <ConfirmDialog open={deleteOpen} onClose={() => setDeleteOpen(false)} onConfirm={remove} title={`Delete ${po.label}?`} description="Only a draft can be deleted. It was never sent, so nothing else is affected." confirmLabel="Delete draft" destructive loading={busy === "delete"} />
      <PayOrderDialog po={po} open={payOpen} onClose={() => setPayOpen(false)} />
    </>
  );
}
