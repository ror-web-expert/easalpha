import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { exportTablePdf, layoutFooter, pdfSafe, rangeLabel, keepTogether, slugify, splitFigure, summaryItems } from "@/lib/pdf";
import { useAuthStore } from "@/store/auth";
import type { Session } from "@/lib/types";

describe("pdfSafe", () => {
  it("keeps what Helvetica prints and turns Urdu into a readable placeholder", () => {
    expect(pdfSafe("Rs 1,200 · Café – “ok”")).toBe("Rs 1,200 · Café – “ok”");
    expect(pdfSafe("محمد علی")).toBe("[Urdu]");
    expect(pdfSafe("Ali (علی) paid")).toBe("Ali ([Urdu]) paid");
    expect(pdfSafe("Note: ٹھیک ہے, thanks")).toBe("Note: [Urdu], thanks");
    expect(pdfSafe("Pizza 🍕")).toBe("Pizza ?");
  });
});

describe("slugify", () => {
  it("makes a file name part and falls back when nothing Latin is left", () => {
    expect(slugify("Ali Raza")).toBe("ali-raza");
    expect(slugify("Café Ölmez")).toBe("cafe-olmez");
    expect(slugify("محمد علی")).toBe("export");
    expect(slugify("محمد علی", "rider-1a2b")).toBe("rider-1a2b");
    expect(slugify(" -- K-12 -- ")).toBe("k-12");
  });
});

describe("rangeLabel", () => {
  it("prints dates the way the screens do", () => {
    expect(rangeLabel("2026-12-01", "2026-12-05")).toBe("1 Dec 2026 to 5 Dec 2026");
    expect(rangeLabel("2026-12-05", "2026-12-05")).toBe("5 Dec 2026");
    expect(rangeLabel("", "")).toBe("All time");
    expect(rangeLabel("2026-12-01", "")).toBe("1 Dec 2026 to today");
  });
});

describe("layoutFooter", () => {
  const wrap = (l: string) => (l.length > 10 ? [l.slice(0, 10), l.slice(10)] : [l]);
  it("wraps long lines and moves the rest to a new page instead of off the bottom", () => {
    const placed = layoutFooter(["short", "a long line of totals"], wrap, { top: 780, pageHeight: 842 });
    expect(placed.map((p) => p.text)).toEqual(["short", "a long lin", "e of totals"]);
    expect(placed.map((p) => [p.page, p.y])).toEqual([[0, 780], [0, 792], [1, 40]]);
  });
  it("stays on the table's page when there is room", () => {
    expect(layoutFooter(["a", "b"], wrap, { top: 100, pageHeight: 842 }).every((p) => p.page === 0)).toBe(true);
  });
});

describe("keepTogether", () => {
  it("joins money and short dates with a no-break space", () => {
    expect(keepTogether("Rs 78,403")).toBe("Rs\u00a078,403");
    expect(keepTogether("-Rs 200 on 13 Oct 2026, 1:00 pm")).toBe("-Rs\u00a0200 on 13\u00a0Oct\u00a02026, 1:00 pm");
    expect(keepTogether("Chicken Rs")).toBe("Chicken Rs");
  });
});

describe("summary figures", () => {
  it("splits totals lines into one figure each, with label and value", () => {
    expect(summaryItems(["Sales Rs 5  |  Net Rs 4", "Opening Rs 1 · Balance Rs 2 to receive"])).toEqual(["Sales Rs 5", "Net Rs 4", "Opening Rs 1", "Balance Rs 2 to receive"]);
    expect(splitFigure("Sales Rs 5,000")).toEqual({ label: "Sales", value: "Rs 5,000" });
    expect(splitFigure("Held on 4 Dec 2026: Rs 0")).toEqual({ label: "Held on 4 Dec 2026", value: "Rs 0" });
    expect(splitFigure("45 orders (40 paid)")).toEqual({ label: "Orders (40 paid)", value: "45" });
    expect(splitFigure("Ratio 12.5%")).toEqual({ label: "Ratio", value: "12.5%" });
    expect(splitFigure("Nothing to show")).toEqual({ label: "", value: "Nothing to show" });
  });
});

// Renders a real PDF: PDF_OUT=/some/dir writes it there to look at (pdftoppm -png).
describe("exportTablePdf", () => {
  it("prints a long footer near the page bottom on a new page, wrapped", async () => {
    useAuthStore.setState({ session: { business: { name: "Demo Cafe", legal_name: null, phone: "0300 1234567", email: null }, branch: { id: "b", name: "Demo Cafe", address: "12 Main Boulevard", city: "Lahore", phone: null } } as unknown as Session });
    const { jsPDF } = await import("jspdf");
    let bytes: ArrayBuffer | null = null;
    let name = "";
    const api = jsPDF.API as unknown as { save: (this: InstanceType<typeof jsPDF>, f: string) => void };
    const original = api.save;
    api.save = function (this: InstanceType<typeof jsPDF>, f: string) { bytes = this.output("arraybuffer"); name = f; };
    try {
      const rows = Array.from({ length: 45 }, (_, i) => ({ name: i === 3 ? "محمد علی" : `Customer ${i + 1}`, amount: `Rs ${(i + 1) * 100}` }));
      await exportTablePdf({ title: "Footer test: محمد", columns: [{ header: "Name", key: "name" }, { header: "Amount", key: "amount", align: "right" }], rows,
        footer: ["Total Rs 103,500", `${"Opening Rs 1,000 · Charged Rs 2,000 · Received Rs 500 · Adjustments Rs 0 · ".repeat(3)}Balance Rs 2,500 to receive`] });
    } finally { api.save = original; }
    expect(name).toBe("footer-test.pdf");
    const text = new TextDecoder("latin1").decode(bytes!);
    expect(text).toContain("[Urdu]");
    expect(text).toMatch(/Page 2 of 2/);
    if (process.env.PDF_OUT) writeFileSync(`${process.env.PDF_OUT}/footer-test.pdf`, Buffer.from(bytes!));
  });
});
