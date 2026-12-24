// ARFAPOS Purchasing and Suppliers pages (docs/ARFAPOS-ADMIN-SPEC-2026-12-23.md, 24 Dec 2026). Shapes from the
// purchase_returns#summary, supplier_ledger#index and suppliers#all_payments responses.
import type { ID, SupplierLedgerLine, SupplierPaymentRow } from "@/lib/types";

export interface PurchaseReturnsSummary { total: number; returned_minor: number; credit_notes: number; credit_notes_minor: number; cash_refunds: number; cash_refunds_minor: number }

export interface SupplierLedgerAllLine extends SupplierLedgerLine { supplier_id: ID; supplier_name: string }
export interface SupplierLedgerAllReport {
  tiles: { opening_minor: number; purchases_minor: number; payments_minor: number; returns_minor: number; adjustments_minor: number; balance_minor: number; suppliers: number };
  entries: SupplierLedgerAllLine[];
}

export interface SupplierPaymentsTotals { paid_minor: number; received_minor: number; count: number; this_month_minor: number; pending_minor: number; pending_count: number }
export interface SupplierPaymentsPageV2 { data: SupplierPaymentRow[]; next_cursor: string | null; totals: SupplierPaymentsTotals }

export type PriceShown = "average" | "last";
export type PriceHistorySort = "needs_look" | "name" | "spent" | "difference";
