// ARFAPOS Combined Ledger and Financial Statements (24 Dec 2026): pure helpers the pages and their tests share.
import type { BalanceLine } from "@/lib/types";

/** The line under the Combined Ledger's "Ledger minus Orders". The API compares the whole period whatever narrows the
 *  register (29 Dec 2026 review: a filter turned books that agree into "Should be zero"), so under a filter the card
 *  says which figures it compares. */
export function ledgerCompareSub(diff_minor: number, filtered: boolean): string {
  return `${diff_minor ? "Should be zero" : "Ledger and POS agree"}${filtered ? " · whole period, not the filter" : ""}`;
}

/** What Check Duplicates looks at on the rows the ledger has loaded: the same account, amount and minute twice. */
export interface DuplicateCandidate { payment_account_id: string; amount_minor: number; occurred_at: string; description?: string | null; reversed_by_entry_id?: string | null }
export interface DuplicateGroup { key: string; account: string; amount_minor: number; minute: string; count: number; descriptions: string[] }

/** Groups of two or more unreversed entries on one account with the same amount inside the same minute. A refund
 *  of a payment has the opposite sign, so it never pairs with the payment it undoes. */
export function findDuplicateEntries<T extends DuplicateCandidate>(rows: T[], accountName: (row: T) => string = (r) => r.payment_account_id): DuplicateGroup[] {
  const groups = new Map<string, DuplicateGroup>();
  for (const r of rows) {
    if (r.reversed_by_entry_id || !r.amount_minor) continue;
    const minute = r.occurred_at.slice(0, 16);
    const key = `${r.payment_account_id}|${r.amount_minor}|${minute}`;
    const g = groups.get(key) ?? { key, account: accountName(r), amount_minor: r.amount_minor, minute, count: 0, descriptions: [] };
    g.count += 1;
    if (r.description && !g.descriptions.includes(r.description)) g.descriptions.push(r.description);
    groups.set(key, g);
  }
  return [...groups.values()].filter((g) => g.count > 1);
}

/** The spec's balance sheet lines: fixed assets are non-current; the current assets are grouped by what they are. */
export const CURRENT_ASSET_GROUPS = ["Inventory", "Accounts Receivable", "Advances to Suppliers", "Advances to Employees", "Cash & Cash Equivalents"] as const;
export type AssetGroup = (typeof CURRENT_ASSET_GROUPS)[number] | "Non-current assets" | "Other current assets";

export function assetGroupFor(line: Pick<BalanceLine, "account">): AssetGroup {
  const { code, name, payment_account_id } = line.account;
  const lower = name.toLowerCase();
  if (code >= "1500" && code < "1600") return "Non-current assets";
  if (lower.includes("inventory") || lower.includes("stock")) return "Inventory";
  if (lower.includes("receivable")) return "Accounts Receivable";
  if (lower.includes("advance") && lower.includes("supplier")) return "Advances to Suppliers";
  if (lower.includes("advance") && (lower.includes("employee") || lower.includes("staff") || lower.includes("salary"))) return "Advances to Employees";
  if (payment_account_id || lower.includes("cash") || lower.includes("bank") || lower.includes("wallet") || lower.includes("safe")) return "Cash & Cash Equivalents";
  return "Other current assets";
}

export interface AssetSection { group: AssetGroup; rows: BalanceLine[]; total_minor: number }

/** Non-current first, then the spec's five current groups in its order, then anything else; empty groups kept so
 *  the statement always shows the spec's lines. */
export function groupAssets(rows: BalanceLine[]): AssetSection[] {
  const order: AssetGroup[] = ["Non-current assets", ...CURRENT_ASSET_GROUPS, "Other current assets"];
  const by = new Map<AssetGroup, BalanceLine[]>(order.map((g) => [g, []]));
  for (const r of rows) by.get(assetGroupFor(r))!.push(r);
  return order.map((group) => ({ group, rows: by.get(group)!, total_minor: by.get(group)!.reduce((s, r) => s + r.balance_minor, 0) })).filter((s) => s.rows.length || s.group !== "Other current assets");
}
