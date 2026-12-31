import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { printsFor, tableRequired } from "./pos-rules";
import { CATEGORIES, numberProblem, POS_PAGES, shownValue } from "./till-settings";
import { toneOf, TONES } from "./tones";

describe("the till's settings", () => {
  const registry = readFileSync(`${process.cwd()}/../easalpha-api/app/services/settings/registry.rb`, "utf8");
  it("names only settings the server has", () => {
    const keys = [...POS_PAGES, ...CATEGORIES].flatMap((p) => p.rows ?? []).flatMap((r) => [r.key, ...(r.fallback ? [r.fallback] : [])]);
    expect(keys.filter((k) => !registry.includes(`"${k}"`))).toEqual([]);
  });
  it("has the spec's fifteen categories and thirteen pages in order", () => {
    expect(CATEGORIES.slice(0, 15).map((c) => c.label)).toEqual(["Store profile", "POS & orders", "Appearance", "Themes", "Customers", "Customer groups", "Customer insights", "WhatsApp", "Customer account", "Feedback QR", "Mobile app", "Fingerprint", "Updates", "Backup & recovery", "Plan & billing"]);
    expect(POS_PAGES.map((p) => p.label)).toEqual(["Order behavior", "Auto-print", "Order rules", "Charges", "Kitchen display", "Web order alerts", "Tablet order alerts", "QR orders", "Notifications", "Receipt branding", "Page buttons", "Cashier drawer", "Pending order reminder"]);
  });
  it("has every tone the server starts with", () => {
    for (const m of registry.matchAll(/tone", "point_of_sale", "[^"]+", "string", "([a-z_]+)"/g)) expect(TONES.map((t) => t.id)).toContain(m[1]);
    expect(toneOf("gone").id).toBe("chime");
  });
  it("follows the older setting until a new one is set", () => {
    const row = { key: "a", label: "", help: "", fallback: "b" };
    expect(shownValue(row, { a: null, b: false })).toBe(false);
    expect(shownValue(row, { a: true, b: false })).toBe(true);
  });
  it("prints as before until a type is switched off", () => {
    expect(printsFor({}, "token", "delivery")).toBe(true);
    const s = { "pos.auto_print.receipt_order_types": ["dine_in"] };
    expect(printsFor(s, "receipt", "takeaway")).toBe(false);
    expect(printsFor(s, "receipt", "walk_in")).toBe(true);
    expect(printsFor(s, "token", "takeaway")).toBe(true);
  });
  it("asks for a table on dine-in only, and says why a number is refused", () => {
    const s = { "pos.table_required.dine_in": true };
    expect([tableRequired(s, "dine_in"), tableRequired(s, "takeaway"), tableRequired({}, "dine_in")]).toEqual([true, false, false]);
    expect(numberProblem("pos.simple_mode.columns", 9)).toBe("Between 3 and 8");
    expect(numberProblem("pos.lock_minutes", -1)).toBe("0 or more");
    expect(numberProblem("pos.lock_minutes", null)).toBeNull();
  });
});
