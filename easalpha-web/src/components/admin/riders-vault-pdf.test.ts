import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { movementDelta, vaultStatementPdf } from "./riders-helpers";
import { MOVEMENT_LABELS } from "./delivery";
import { exportTablePdf } from "@/lib/pdf";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";
import type { RiderMovement } from "@/lib/types";

const mv = (kind: RiderMovement["kind"], amount_minor: number, balance_minor: number, day: string): RiderMovement =>
  ({ id: `${kind}-${day}`, kind, amount_minor, balance_minor, reason: kind === "spend" ? "Petrol" : null, expense_id: null, settlement_id: null, business_day: day, occurred_at: `${day}T12:00:00+05:00`, by_membership_id: null });

// The API's statement for 3 to 4 Dec: Rs 1,700 held before, then +500, -200 (stored signed), and a settle of 2,000.
const statement = { opening_minor: 170_000, closing_minor: 0, rows: [mv("issue", 50_000, 220_000, "2026-12-03"), mv("return", -20_000, 200_000, "2026-12-03"), mv("settle", 200_000, 0, "2026-12-04")] };
const opts = { label: (k: RiderMovement["kind"]) => MOVEMENT_LABELS[k], when: formatDateTime, money: formatMoney };

describe("vaultStatementPdf", () => {
  it("opens a ranged statement with Brought forward and ends on what the rider held", () => {
    const pdf = vaultStatementPdf(statement, { ...opts, ranged: true, fromLabel: "3 Dec 2026" });
    expect(pdf.rows[0]).toMatchObject({ kind: "Brought forward", balance: formatMoney(170_000) });
    expect(pdf.rows.map((r) => r.amount)).toEqual(["", formatMoney(50_000), formatMoney(-20_000), formatMoney(-200_000)]);
    expect(pdf.opening + pdf.moved).toBe(pdf.closing);
    expect(pdf.closing).toBe(0);
  });
  it("has no Brought forward row for all time", () => {
    const pdf = vaultStatementPdf({ rows: [mv("issue", 50_000, 50_000, "2026-12-03")] }, { ...opts, ranged: false });
    expect(pdf.rows).toHaveLength(1);
    expect(pdf.closing).toBe(50_000);
  });
  it("counts a settle as money out", () => {
    expect(movementDelta({ kind: "settle", amount_minor: 500 })).toBe(-500);
    expect(movementDelta({ kind: "spend", amount_minor: -500 })).toBe(-500);
  });

  it("renders (PDF_OUT=/dir writes rider-vault.pdf to look at)", async () => {
    const { jsPDF } = await import("jspdf");
    const api = jsPDF.API as unknown as { save: (this: InstanceType<typeof jsPDF>, f: string) => void };
    const original = api.save;
    let bytes: ArrayBuffer | null = null;
    api.save = function (this: InstanceType<typeof jsPDF>) { bytes = this.output("arraybuffer"); };
    const pdf = vaultStatementPdf(statement, { ...opts, ranged: true, fromLabel: "3 Dec 2026" });
    try {
      await exportTablePdf({ title: "Rider Vault statement: Bilal", subtitle: "3 Dec 2026 to 4 Dec 2026", rows: pdf.rows,
        columns: [{ header: "When", key: "when" }, { header: "Movement", key: "kind" }, { header: "Reason", key: "reason" }, { header: "Amount", key: "amount", align: "right" }, { header: "Balance", key: "balance", align: "right" }],
        footer: [`Brought forward ${formatMoney(pdf.opening)} · Movements ${formatMoney(pdf.moved)} · Held on 4 Dec 2026: ${formatMoney(pdf.closing)}`, "Float held now: Rs 0"] });
    } finally { api.save = original; }
    expect(bytes).not.toBeNull();
    if (process.env.PDF_OUT) writeFileSync(`${process.env.PDF_OUT}/rider-vault.pdf`, Buffer.from(bytes!));
  });
});
