import { describe, expect, it } from "vitest";
import { collectPages, truncatedNote } from "@/lib/paging";
import { poListFooter, poListTotals } from "@/components/admin/purchasing-helpers";
import { journalLineTotals } from "@/components/admin/finance-helpers";
import { formatMoney } from "@/lib/money";

describe("collectPages", () => {
  it("walks every page, not just the first 50 rows the screen shows", async () => {
    const pages: Record<string, { data: number[]; next_cursor: string | null }> = { "": { data: [1, 2], next_cursor: "a" }, a: { data: [3], next_cursor: "b" }, b: { data: [4], next_cursor: null } };
    const seen: (string | undefined)[] = [];
    const all = await collectPages<number>(async (c) => { seen.push(c); return pages[c ?? ""]; });
    expect(all.rows).toEqual([1, 2, 3, 4]);
    expect(all.truncated).toBe(false);
    expect(all.first?.data).toEqual([1, 2]);
    expect(seen).toEqual([undefined, "a", "b"]);
  });
  it("stops after the page limit and says so", async () => {
    const all = await collectPages<number>(async () => ({ data: [1], next_cursor: "more" }), 3);
    expect(all.rows).toHaveLength(3);
    expect(all.truncated).toBe(true);
    expect(truncatedNote(10_000)).toContain("first 10,000 rows");
  });
});

describe("poListTotals", () => {
  it("leaves cancelled orders out of Total and Paid alike", () => {
    const t = poListTotals([{ status: "received", total_minor: 100_000, paid_minor: 40_000 }, { status: "sent", total_minor: 50_000, paid_minor: 0 }, { status: "cancelled", total_minor: 70_000, paid_minor: 20_000 }]);
    expect(t).toEqual({ count: 3, cancelled: 1, total_minor: 150_000, paid_minor: 40_000, due_minor: 110_000, cancelled_paid_minor: 20_000 });
    expect(t.total_minor - t.paid_minor).toBe(t.due_minor);
    const footer = poListFooter(t);
    expect(footer[1]).toBe(`Total ${formatMoney(150_000)} · Paid ${formatMoney(40_000)} · Still to pay ${formatMoney(110_000)}`);
    expect(footer[2]).toContain(formatMoney(20_000));
  });
});

describe("journalLineTotals", () => {
  it("adds debits and credits of every printed line", () => {
    const t = journalLineTotals([{ lines: [{ debit_minor: 500, credit_minor: 0 }, { debit_minor: 0, credit_minor: 500 }] }, { lines: [{ debit_minor: 200, credit_minor: 0 }, { debit_minor: 0, credit_minor: 200 }] }]);
    expect(t).toMatchObject({ debit_minor: 700, credit_minor: 700, difference_minor: 0 });
  });
});
