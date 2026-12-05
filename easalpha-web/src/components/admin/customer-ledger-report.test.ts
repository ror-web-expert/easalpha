import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { balanceWords, billLines, entryKindLabel, ledgerTotalsFrom } from "./customer-accounts-helpers";
import { exportTablePdf } from "@/lib/pdf";
import { formatMoney } from "@/lib/money";

// An account with every kind of entry, amounts signed the way the API sends them (debits up, credits down).
const entries = [
  { kind: "opening", amount_minor: 100_000 },
  { kind: "charge", amount_minor: 200_000 },
  { kind: "payment", amount_minor: -150_000 },
  { kind: "refund", amount_minor: -20_000 },
  { kind: "paid_out", amount_minor: 30_000 },
  { kind: "adjustment", amount_minor: -10_000 },
  { kind: "reversal", amount_minor: 10_000 },
];
const balance = entries.reduce((a, e) => a + e.amount_minor, 0);

describe("Customer Ledger report totals", () => {
  it("puts each kind on its own line and the lines add up to the balance", () => {
    const t = ledgerTotalsFrom(entries);
    expect(t).toEqual({ charges_minor: 200_000, payments_minor: 150_000, refunds_minor: 20_000, paid_out_minor: 30_000, adjustments_minor: 100_000 });
    const lines = billLines({ brought_forward_minor: 0, totals: t, entries });
    expect(lines.map((l) => l.label)).toEqual(["Previous balance", "Purchases", "Payments", "Refunds", "Paid to you", "Opening & adjustments"]);
    expect(lines.reduce((a, l) => a + l.amount_minor, 0)).toBe(balance);
  });
  it("says whether a balance is to receive or in credit", () => {
    expect(balanceWords(120_000)).toBe(`${formatMoney(120_000)} to receive`);
    expect(balanceWords(-50_000)).toBe(`${formatMoney(50_000)} in credit`);
    expect(balanceWords(0)).toBe("Settled");
  });

  it("renders (PDF_OUT=/dir writes customer-ledger.pdf to look at)", async () => {
    const { jsPDF } = await import("jspdf");
    const api = jsPDF.API as unknown as { save: (this: InstanceType<typeof jsPDF>, f: string) => void };
    const original = api.save;
    let bytes: ArrayBuffer | null = null;
    api.save = function (this: InstanceType<typeof jsPDF>) { bytes = this.output("arraybuffer"); };
    let running = 0;
    const rows = entries.map((e, i) => { running += e.amount_minor; return { at: `${i + 1} Dec 2026, 1:00 pm`, kind: entryKindLabel(e.kind), ref: i === 1 ? "#A-12" : "", debit: e.amount_minor > 0 ? formatMoney(e.amount_minor) : "", credit: e.amount_minor < 0 ? formatMoney(-e.amount_minor) : "", balance: formatMoney(running) }; });
    const lines = billLines({ brought_forward_minor: 0, totals: ledgerTotalsFrom(entries), entries }).filter((l) => l.key !== "previous");
    try {
      await exportTablePdf({ title: "Customer Ledger", subtitle: "محمد علی · 0300 1234567 · Khata 12 · All entries", landscape: true, rows,
        columns: [{ header: "When", key: "at" }, { header: "Entry", key: "kind" }, { header: "Reference", key: "ref" }, { header: "Debit", key: "debit", align: "right" }, { header: "Credit", key: "credit", align: "right" }, { header: "Balance", key: "balance", align: "right" }],
        footer: [lines.map((l) => `${l.label} ${formatMoney(l.amount_minor)}`).join(" · "), `Debits ${formatMoney(340_000)} · Credits ${formatMoney(180_000)} · Balance ${balanceWords(balance)}`] });
    } finally { api.save = original; }
    expect(bytes).not.toBeNull();
    if (process.env.PDF_OUT) writeFileSync(`${process.env.PDF_OUT}/customer-ledger.pdf`, Buffer.from(bytes!));
  });
});
