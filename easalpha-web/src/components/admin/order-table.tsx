"use client";
// ARFAPOS Orders Management rows (docs/ARFAPOS-ADMIN-SPEC-2026-12-23.md): ORDER | CUSTOMER | TYPE | DATE & TIME | PAYMENT |
// STATUS | AMOUNT | ACTIONS. The serial and code share the ORDER cell, source and rider sit under the type, and the
// method under the payment, so nothing EasAlpha showed is lost. Shared by Orders Management and Pending Orders.
import { Eye, Trash2 } from "lucide-react";
import type { OrderSummary, Rider } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { Badge, Button, EmptyRow, Table, TBody, TD, TH, THead, TR, orderTypeVariant } from "@/components/ui";
import { isSpecOpen, orderCode, paymentMethods, sourceLabel, specPaymentVariant, specStatusVariant } from "./order-helpers";

export function customerLabel(o: OrderSummary): string {
  if (o.customer_name) return o.customer_name;
  if (o.table_code) return `Table ${o.table_code}`;
  if (o.guest_name) return o.guest_name;
  return o.customer_id ? "Customer" : "Walk-in";
}

export function OrderTable({ rows, onSelect, onDelete, riders, empty = "No orders match these filters" }: { rows: OrderSummary[]; onSelect: (id: string) => void; onDelete?: (o: OrderSummary) => void; riders?: Rider[]; empty?: string }) {
  const riderName = (id: string | null) => (id ? riders?.find((r) => r.id === id)?.name ?? "Rider" : null);
  return (
    <Table>
      <THead><tr><TH>ORDER</TH><TH>CUSTOMER</TH><TH>TYPE</TH><TH>DATE &amp; TIME</TH><TH>PAYMENT</TH><TH>STATUS</TH><TH right>AMOUNT</TH><TH>ACTIONS</TH></tr></THead>
      <TBody>
        {rows.length ? rows.map((o) => (
          <TR key={o.id} onClick={() => onSelect(o.id)}>
            <TD className="font-mono font-medium">
              {o.label}
              {orderCode(o) ? <div className="text-xs font-normal text-fg-muted">{orderCode(o)}</div> : null}
              {o.is_staff_meal ? <Badge className="ml-1" variant="accent">comp</Badge> : null}
              {o.reopen_count ? <Badge className="ml-1" variant="outline" title={`Reopened ${o.reopen_count} times`}>R{o.reopen_count}</Badge> : null}
            </TD>
            <TD>
              <div>{customerLabel(o)}</div>
              {o.customer_phone ? <div className="text-xs text-fg-muted tabular">{o.customer_phone}</div> : o.customer_name && o.table_code ? <div className="text-xs text-fg-muted">Table {o.table_code}</div> : null}
            </TD>
            <TD>
              <Badge variant={orderTypeVariant(o.order_type)}>{titleCase(o.order_type)}</Badge>
              <div className="mt-0.5 text-xs text-fg-muted">{sourceLabel(o.source)}{riderName(o.rider_id) ? ` · ${riderName(o.rider_id)}` : ""}</div>
            </TD>
            <TD className="whitespace-nowrap text-fg-secondary">{formatDateTime(o.placed_at ?? o.created_at)}</TD>
            <TD>
              <Badge variant={specPaymentVariant(o.spec_payment_status)}>{titleCase(o.spec_payment_status)}</Badge>
              {o.payment_method_summary ? <div className="mt-0.5 text-xs text-fg-muted">{paymentMethods(o.payment_method_summary)}</div> : null}
            </TD>
            <TD><Badge variant={specStatusVariant(o.spec_status)}>{titleCase(o.spec_status)}</Badge></TD>
            <TD right className="font-medium">
              {formatMoney(o.total_minor)}
              {o.due_minor > 0 ? <div className="text-xs text-danger">Due {formatMoney(o.due_minor)}</div> : null}
            </TD>
            <TD>
              <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                <Button variant="ghost" size="icon-sm" aria-label={`View order ${o.label}`} title="View order" onClick={() => onSelect(o.id)}><Eye className="h-4 w-4" /></Button>
                {onDelete && isSpecOpen(o.spec_status) ? <Button variant="ghost" size="icon-sm" className="text-danger" aria-label={`Delete order ${o.label}`} title="Delete order (cancels it; the record is kept)" onClick={() => onDelete(o)}><Trash2 className="h-4 w-4" /></Button> : null}
              </div>
            </TD>
          </TR>
        )) : <EmptyRow colSpan={8}>{empty}</EmptyRow>}
      </TBody>
    </Table>
  );
}
