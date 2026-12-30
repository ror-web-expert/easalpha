"use client";
import { formatMoney } from "@/lib/money";
import { titleCase, cn } from "@/lib/utils";
import { hasMethodRefunds, methodNetRows, methodNetTotals, type MethodMap } from "@/lib/method-refunds";

/**
 * Collected, Refunds and Net per payment method, under a by-method chart or list (lib/method-refunds). It shows only
 * when money went back in the period, so a day with no refund reads as it always did.
 */
export function MethodRefunds({ collected, refunds, labelFor = titleCase, currency, className }: { collected: MethodMap; refunds: MethodMap; labelFor?: (code: string) => string; currency?: string; className?: string }) {
  if (!hasMethodRefunds(refunds)) return null;
  const rows = methodNetRows(collected, refunds);
  const t = methodNetTotals(rows);
  const m = (v: number) => formatMoney(v, currency);
  return (
    <div className={cn("mt-4 overflow-x-auto border-t pt-3", className)} data-testid="method-refunds">
      <table className="w-full text-sm">
        <caption className="mb-1 text-left text-xs font-semibold uppercase tracking-wide text-fg-secondary">After refunds</caption>
        <thead>
          <tr className="text-xs text-fg-secondary"><th scope="col" className="py-1 pr-2 text-left font-medium">Method</th><th scope="col" className="px-2 py-1 text-right font-medium">Collected</th><th scope="col" className="px-2 py-1 text-right font-medium">Refunds</th><th scope="col" className="py-1 pl-2 text-right font-medium">Net</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.code} className="border-t border-border/60">
              <th scope="row" className="py-1.5 pr-2 text-left font-normal">{labelFor(r.code)}</th>
              <td className="whitespace-nowrap px-2 py-1.5 text-right tabular">{m(r.collected_minor)}</td>
              <td className={cn("whitespace-nowrap px-2 py-1.5 text-right tabular", r.refunds_minor ? "text-danger" : "text-fg-muted")}>{r.refunds_minor ? `-${m(r.refunds_minor)}` : "-"}</td>
              <td className="whitespace-nowrap py-1.5 pl-2 text-right font-medium tabular">{m(r.net_minor)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t font-semibold">
            <th scope="row" className="py-1.5 pr-2 text-left">Total</th>
            <td className="whitespace-nowrap px-2 py-1.5 text-right tabular">{m(t.collected_minor)}</td>
            <td className="whitespace-nowrap px-2 py-1.5 text-right tabular text-danger">-{m(t.refunds_minor)}</td>
            <td className="whitespace-nowrap py-1.5 pl-2 text-right tabular">{m(t.net_minor)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
