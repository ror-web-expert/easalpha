// Inventory Reports to the ARFAPOS spec (docs/FLOWS.md): GET /inventory_reports/:report.
import type { ID, StockItem, StockLedgerEntry, StockSection } from "@/lib/types";

export interface InvDailySheetRow {
  item: StockItem; opening: string; transfer_in: string; transfer_out: string; received: string; other_out: string; waste: string; sale: string; adjusted: string; closing: string; now: string;
  sale_cost_minor: number; waste_value_minor: number; closing_value_minor: number; moved: boolean;
}
export interface InvDailySheet {
  section: StockSection; business_day: string; rows: InvDailySheetRow[];
  cards: { items: number; moved: number; sale_cost_minor: number; waste_value_minor: number; closing_value_minor: number; below_zero: number };
}

/** A ledger row with the spec's DOCUMENT, WHO and DISH resolved on the server. */
export interface InvLedgerEntry extends StockLedgerEntry { document_label: string | null; dish: string | null; who_name: string | null }
export interface InvLedgerTotals { movements: number; sales_value_minor: number }
export type InvLedgerGroup = "" | "received" | "transfers" | "sales" | "sale_reversed" | "waste" | "adjustments" | "production" | "supplier_returns";

export interface InvConsumption {
  from: string; to: string; section_id: ID | null;
  cards: { cost_minor: number; orders: number; per_order_minor: number };
  by_ingredient: { item: StockItem; section_id: ID; section_name: string | null; used: string; orders: number; cost_minor: number; share: number }[];
  by_dish: { dish: string; orders: number; lines: number; cost_minor: number; share: number }[];
  by_section: { section_id: ID; section_name: string | null; orders: number; cost_minor: number; share: number }[];
  by_day: { day: string; orders: number; cost_minor: number; per_order_minor: number }[];
}

export type InvWasteKind = "all" | "waste" | "adjustments";
export interface InvWasteGroup { key: string; entries: number; quantity: string; value_minor: number; waste_value_minor: number }
export interface InvWaste {
  from: string; to: string; kind: InvWasteKind;
  cards: { waste_value_minor: number; adjusted_down_minor: number; adjusted_up_minor: number; entries: number; refunded_food_minor: number };
  /** Food of fully refunded orders that stayed out of stock; its cost is in cost of goods, not in the Waste card. */
  refunded_food: { order_id: ID; order: string; day_number: string | null; business_day: string; reason: string | null; value_minor: number; items: { name: string; quantity: string }[] }[];
  entries: InvLedgerEntry[]; by_reason: InvWasteGroup[]; by_item: InvWasteGroup[];
}

export interface InvValuationGroup { items: number; value_minor: number; share: number; short_minor: number }
export interface InvValuation {
  as_of: string; section_id: ID | null;
  cards: { stock_value_minor: number; items_in_stock: number; short_value_minor: number; no_cost_items: number };
  by_section: (InvValuationGroup & { section: StockSection })[];
  by_category: (InvValuationGroup & { category: string })[];
  items: { item: StockItem; section_id: ID; section_name: string | null; category: string; quantity: string; value_minor: number; short_minor: number; no_cost: boolean }[];
}

export interface InvPrepBatch {
  id: ID; at: string; business_day: string; document: string | null; document_id: ID | null; recipe_id: ID; recipe: string; unit: string | null;
  made_qty: string; expected_qty: string; variance: string; cost_minor: number; by: string | null;
}
export interface InvPrepBatches {
  from: string; to: string; recipe_id: ID | null;
  cards: { batches: number; recipes: number; cost_minor: number; over: number; under: number };
  by_recipe: { recipe_id: ID; recipe: string; unit: string | null; batches: number; made_qty: string; expected_qty: string; variance: string; variance_percent: number; cost_minor: number }[];
  batches: InvPrepBatch[];
}

export interface InvDeductionSummary { from: string; to: string; orders: number; completed: number; needing_look: number; never_deducted: number; flagged_audits: number }
