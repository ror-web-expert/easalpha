// ARFAPOS Inventory pages (docs/ARFAPOS-ADMIN-SPEC-2026-12-23.md, 24 Dec 2026): fields the stock endpoints grew for them.
import type { StockLevelRow, StockLevelsReport } from "@/lib/types";

/** A Stock in Hand row with the newest ledger entry per item (SPEC "LAST CHANGE"). */
export interface StockInHandRow extends StockLevelRow { last_change_at: string | null }

/** GET /stock/levels: the SPEC cards (Items, Value, Low count, Short count and value, Archived) and the as-of day echoed back. */
export interface StockInHandReport extends StockLevelsReport {
  rows: StockInHandRow[]; negative_value_minor: number; items_count: number; archived_count: number; as_of: string | null;
}

/** GET /stock_items: one page plus the whole filtered count for the SPEC "Items count" card. */
export interface StockItemsPage<T> { data: T[]; next_cursor: string | null; total: number }
