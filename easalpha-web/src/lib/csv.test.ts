import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";
import { formatMoney, formatPercent } from "./money";
import { templateCsv } from "@/components/admin/customer-accounts-helpers";
import { suppliersCsv } from "@/components/admin/purchasing-helpers";
import type { SupplierRow } from "@/lib/types";

const cols = [{ header: "Customer", key: "c" }, { header: "Amount", key: "a" }];
const cell = (v: unknown) => toCsv([{ header: "h", key: "k" }], [{ k: v }]).split("\n").slice(1).join("\n");

// 29 Dec 2026 review: the browser's Export CSV wrote a cell that starts with = + - or @ as it was, so a name typed on
// the online-order page (=HYPERLINK(...)) became a live formula in the owner's spreadsheet. The server's exports
// already put an apostrophe in front (SafeCsv).
describe("toCsv formula guard", () => {
  it("writes text that a spreadsheet would run as a formula with a leading apostrophe", () => {
    expect(cell('=HYPERLINK("http://evil.example","Refund")')).toBe(`"'=HYPERLINK(""http://evil.example"",""Refund"")"`);
    expect(cell("=1+1")).toBe("'=1+1");
    expect(cell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(cell("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
    expect(cell("-2+3+cmd|' /C calc'!A0")).toBe("'-2+3+cmd|' /C calc'!A0");
    expect(cell("-SUM(A1:A9)")).toBe("'-SUM(A1:A9)");
    expect(cell("\t=1+1")).toBe("'\t=1+1");
    expect(cell("\r=1+1")).toBe(`"'\r=1+1"`);
  });

  it("guards the name inside a whole report row", () => {
    expect(toCsv(cols, [{ c: "=1+1", a: "Rs 500" }, { c: "Ali Raza", a: "Rs 730" }])).toBe("Customer,Amount\n'=1+1,Rs 500\nAli Raza,Rs 730");
  });

  it("leaves the reports' own figures as they are: a dash, signed numbers, percents, amounts and quantities", () => {
    for (const v of ["-", "-3", "+12", "-1,234.50", "+12.5%", formatPercent(-4.2), formatMoney(-503700), `+${formatMoney(50000)}`, formatMoney(-320, "USD"), formatMoney(-500, "AED"), "-24 pcs", "+2.5 kg", "-1000"]) {
      expect(cell(v)).toBe(v.includes(",") ? `"${v}"` : v);
    }
    expect(formatMoney(-503700)).toBe("-Rs 5,037");
  });

  it("leaves numbers, dates, blanks and ordinary text alone", () => {
    expect(cell(-25)).toBe("-25");
    expect(cell(-1e-7)).toBe("-1e-7");
    expect(cell(["=1+1", "x"])).toBe(`"'=1+1,x"`);
    expect(cell(0)).toBe("0");
    expect(cell(null)).toBe("");
    expect(cell(undefined)).toBe("");
    expect(cell(new Date("2026-12-29T00:00:00Z"))).toBe("2026-12-29T00:00:00.000Z");
    expect(cell("Ali Raza")).toBe("Ali Raza");
    expect(cell("a = b")).toBe("a = b");
    expect(cell("03001234567")).toBe("03001234567");
  });

  it("does not take a figure's look as proof: anything after the number that could be a formula is guarded", () => {
    expect(cell("-1+1")).toBe("'-1+1");
    expect(cell("+1*A1")).toBe("'+1*A1");
    expect(cell("-Rs 5,037)")).toBe(`"'-Rs 5,037)"`);
    expect(cell("-A1")).toBe("'-A1");
    expect(cell("--1")).toBe("'--1");
  });

  it("quotes a cell that holds a carriage return, as it does a comma, a quote or a line feed", () => {
    expect(cell("a\rb")).toBe('"a\rb"');
    expect(cell("a,b")).toBe('"a,b"');
    expect(cell('say "hi"')).toBe('"say ""hi"""');
    expect(cell("a\nb")).toBe('"a\nb"');
  });

  it("guards the suppliers file too, which is built by its own helper, and keeps its negative balance a number", () => {
    const row = { id: "1", name: "=HYPERLINK(\"http://evil.example\")", contact_name: "@Ali", phone: "+923001234567", email: null, address: "Lahore", ntn: null, opening_balance_minor: 100000, balance_minor: -2500, balance_label: "to_receive", payment_terms_days: 7, notes: null, active: true, archived_at: null, created_at: "", items_count: 4, purchases_count: 9 } as SupplierRow;
    const line = suppliersCsv([row]).trim().split("\n")[1];
    expect(line.startsWith(`"'=HYPERLINK(""http://evil.example"")",'@Ali,+923001234567,,Lahore,7,1000,-25,`)).toBe(true);
  });

  it("keeps the customer import template's example of a negative opening balance a number", () => {
    const lines = templateCsv(true).split("\n");
    expect(lines).toHaveLength(3);
    expect(lines[2].split(",").at(-1)).toBe("-1000");
    expect(lines.join("\n")).not.toContain("'");
  });
});
