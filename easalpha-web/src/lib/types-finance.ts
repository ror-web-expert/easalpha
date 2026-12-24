// ARFAPOS Finance and Payroll screens (24 Dec 2026): the new ledger endpoints' shapes. Shared types stay in types.ts.
import type { AccountEntry, ID, JournalKind, PaymentAccount } from "./types";

/** GET /finance/account_ledger: one payment-account entry with the account's balance after it. */
export interface AccountLedgerEntry extends AccountEntry { account: string | null; account_kind: string | null; cashier: string | null; in_minor: number; out_minor: number; balance_after_minor: number }
export interface AccountLedgerTotals {
  total_balance_minor: number; total_in_minor: number; total_out_minor: number; net_change_minor: number; order_payments_minor: number; paid_orders_minor: number; ledger_minus_orders_minor: number; entries: number;
  by_kind: Record<string, number>; by_account: { account_id: ID; account: string | null; net_minor: number }[]; cashiers: { id: ID; name: string }[];
}
export interface AccountLedgerPage { data: AccountLedgerEntry[]; next_cursor: string | null; totals: AccountLedgerTotals }
/** GET /payment_accounts/:id/verify */
export interface AccountVerify { account: PaymentAccount; ledger_sum_minor: number; current_balance_minor: number; difference_minor: number; entries: number; ok: boolean; checked_at: string }
/** GET /finance/integrity */
export interface IntegrityReport { from: string; to: string; ok: boolean; issues: { kind: string; detail: string; [k: string]: unknown }[]; checked_at: string }
/** GET /finance/journal_summary */
export interface JournalSummary { vouchers: number; total_posted_minor: number; reversed: number }
/** GET /finance/equity_transactions */
export interface EquityTransaction {
  id: ID; journal_entry_id: ID; voucher: string; kind: JournalKind; business_day: string; posted_at: string; account_id: ID; code: string; account: string; description: string | null;
  type: "contribution" | "withdrawal"; debit_minor: number; credit_minor: number; reversed: boolean;
}
export interface EquityTotals { transactions: number; contributions_minor: number; withdrawals_minor: number; net_equity_minor: number; equity_accounts_minor: number; current_earnings_minor: number }
export interface EquityPage { data: EquityTransaction[]; next_cursor: string | null; totals: EquityTotals }
/** GET /finance/cash_flow */
export interface CashFlow {
  from: string; to: string;
  operating: { sales_minor: number; sales_by_account: { account_id: ID; account: string | null; kind: string | null; amount_minor: number }[]; customer_accounts_minor: number; suppliers_minor: number; expenses_minor: number; payroll_minor: number; other_minor: number; other_by_kind: Record<string, number>; total_minor: number };
  investing: { purchases_minor: number; disposals_minor: number; total_minor: number };
  financing: { contributions_minor: number; withdrawals_minor: number; liabilities_minor: number; total_minor: number };
  net_change_minor: number; opening_cash_minor: number; closing_cash_minor: number; transfers_net_minor: number; accounts_balance_minor: number;
}
/** GET /payroll/ledger_entries */
export type PayrollLedgerType = "wage_earned" | "salary_paid" | "unpaid_absence" | "late_fine" | "payslip_deduction" | "advance_given" | "advance_repaid" | "advance_reversed" | "adjustment_credit" | "adjustment_debit" | "salary_earned";
export interface PayrollLedgerEntry { id: string; employee_id: ID; employee_name: string; business_day: string; at: string; type: PayrollLedgerType; note: string; ref: string | null; debit_minor: number; credit_minor: number }
export interface PayrollLedgerEntries {
  from: string; to: string; count: number; truncated: boolean; data: PayrollLedgerEntry[];
  totals: { debit_minor: number; credit_minor: number; advances_given_minor: number; advances_repaid_minor: number; salary_paid_minor: number }; advance_balance_minor: number; types: PayrollLedgerType[];
}
