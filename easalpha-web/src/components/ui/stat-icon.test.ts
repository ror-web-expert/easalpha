import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { Ban, Banknote, CalendarDays, CircleCheck, Hourglass, Landmark, PenLine, PiggyBank, ReceiptText, Scale, Smartphone, Users, Wallet } from "lucide-react";
import { HEALTH_BUCKETS } from "@/components/admin/stockreport-helpers";
import { counterCards } from "@/components/admin/payroll-helpers";
import { balanceLabel } from "@/components/admin/marketing-helpers";
import { statIcon } from "./stat-icon";

const SRC = path.resolve(__dirname, "../..");

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return tsxFiles(full);
    return name.endsWith(".tsx") && !name.includes(".test.") ? [full] : [];
  });
}

/** Every SummaryCard in the app that passes a plain string label and no icon of its own. */
function literalLabels(): string[] {
  const out = new Set<string>();
  for (const file of tsxFiles(SRC)) {
    for (const m of readFileSync(file, "utf8").matchAll(/<SummaryCard\b([\s\S]*?)\/>/g)) {
      if (m[1].includes("icon=")) continue;
      const label = /label="([^"]*)"/.exec(m[1]);
      if (label) out.add(label[1]);
    }
  }
  return [...out];
}

describe("statIcon", () => {
  it("finds the tiles to check", () => {
    expect(literalLabels().length).toBeGreaterThan(200);
  });

  it.each(literalLabels())("has an icon rule for the tile %j", (label) => {
    expect(statIcon(label).matched).toBe(true);
  });

  it("covers the labels the tiles compute at run time", () => {
    const computed = [
      ...HEALTH_BUCKETS.map((b) => b.label),
      ...counterCards(null).map((c) => c.label),
      ...[1, -1, 0].map((n) => balanceLabel(n)),
      "Total Equity", "Total Liabilities", "Short", "Over", "Rider float", "Ali holds", "Supplier owes you", "You owe",
      "Net balance (they owe you)", "Net balance owed", "Riders", "Temporary riders", "December 2026 payroll",
    ];
    expect(computed.filter((l) => !statIcon(l).matched)).toEqual([]);
  });

  it.each([
    ["Orders", ReceiptText], ["Revenue", Wallet], ["Voided orders", Ban], ["Total due", PiggyBank], ["Cancelled orders", statIcon("Cancelled").icon],
    // Words inside other words must not decide the icon: "operating" holds "rating", "Cashiers" holds "cash", "All time" is not a timer.
    ["Operating expenses", Banknote], ["Cashiers", Users], ["All time", CalendarDays], ["Open today", ReceiptText],
    ["Modified after sending", PenLine], ["To Receive", Hourglass], ["Settled", CircleCheck], ["Total Equity", Landmark], ["Short", Scale], ["Rider phones", Smartphone],
  ])("gives %s its icon", (label, icon) => {
    expect(statIcon(label).icon).toBe(icon);
  });

  it("falls back to a generic icon for a label no rule knows", () => {
    expect(statIcon("Zzz").matched).toBe(false);
  });
});
