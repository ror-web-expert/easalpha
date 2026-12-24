import { describe, expect, it } from "vitest";
import type { BalanceLine, GlAccount } from "@/lib/types";
import { assetGroupFor, findDuplicateEntries, groupAssets } from "./finance-ledger-helpers";

const acc = (code: string, name: string, extra: Partial<GlAccount> = {}): GlAccount => ({ id: code, code, name, kind: "asset", normal_side: "debit", parent_id: null, is_header: false, is_system: true, opening_balance_minor: 0, payment_account_id: null, description: null, ...extra });
const line = (code: string, name: string, balance: number, extra: Partial<GlAccount> = {}): BalanceLine => ({ account: acc(code, name, extra), balance_minor: balance });

describe("findDuplicateEntries", () => {
  const row = (id: string, amount: number, at: string, extra: Record<string, unknown> = {}) => ({ id, payment_account_id: "cash", amount_minor: amount, occurred_at: at, description: `Order ${id}`, reversed_by_entry_id: null, ...extra });
  it("pairs the same amount on one account inside a minute and leaves refunds and reversed rows alone", () => {
    const rows = [row("1", 50_000, "2026-12-24T10:00:05Z"), row("2", 50_000, "2026-12-24T10:00:40Z"), row("3", -50_000, "2026-12-24T10:00:50Z"), row("4", 50_000, "2026-12-24T10:01:10Z"), row("5", 50_000, "2026-12-24T10:00:55Z", { reversed_by_entry_id: "x" })];
    const groups = findDuplicateEntries(rows, () => "Cash");
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ account: "Cash", amount_minor: 50_000, count: 2, minute: "2026-12-24T10:00" });
    expect(groups[0].descriptions).toEqual(["Order 1", "Order 2"]);
  });
  it("finds nothing in a clean ledger", () => {
    expect(findDuplicateEntries([row("1", 100, "2026-12-24T10:00:05Z"), row("2", 200, "2026-12-24T10:00:05Z")])).toEqual([]);
  });
});

describe("balance sheet asset groups", () => {
  it("puts fixed assets outside current assets and the spec's groups in its order", () => {
    const rows = [line("1010", "Cash in Hand", 100), line("1100", "Accounts Receivable", 200), line("1200", "Inventory", 300), line("1510", "Equipment", 400), line("1590", "Accumulated Depreciation", -50), line("1300", "Prepaid Expenses", 20)];
    const sections = groupAssets(rows);
    expect(sections.map((s) => s.group)).toEqual(["Non-current assets", "Inventory", "Accounts Receivable", "Advances to Suppliers", "Advances to Employees", "Cash & Cash Equivalents", "Other current assets"]);
    expect(sections[0].total_minor).toBe(350);
    expect(sections.find((s) => s.group === "Cash & Cash Equivalents")?.rows.map((r) => r.account.code)).toEqual(["1010"]);
    expect(sections.find((s) => s.group === "Other current assets")?.rows.map((r) => r.account.code)).toEqual(["1300"]);
  });
  it("reads custom accounts by name and payment-account link", () => {
    expect(assetGroupFor(line("1110", "Advances to suppliers", 0))).toBe("Advances to Suppliers");
    expect(assetGroupFor(line("1120", "Staff salary advances", 0))).toBe("Advances to Employees");
    expect(assetGroupFor(line("1060", "JazzCash", 0, { payment_account_id: "pa" }))).toBe("Cash & Cash Equivalents");
  });
});
