import { describe, expect, it } from "vitest";
import { applyEqualSplit, checkSplit, splitEqually, splitToPayments, type SplitRow } from "./pos-split";

const money = (minor: number) => `Rs ${(minor / 100).toLocaleString("en-PK")}`;
const methods = [{ code: "cash", kind: "cash", works_offline: true }, { code: "khata", kind: "khata", works_offline: true }, { code: "card", kind: "card", needs_reference: true, works_offline: false }];
const person = (id: string, over: Partial<SplitRow["person"] & object> = {}) => ({ id, name: `Person ${id}`, phone: null, ...over });
const row = (key: string, personId: string | null, amount_minor: number, method_code = "khata", over: Partial<SplitRow> = {}): SplitRow =>
  ({ key, person: personId ? person(personId) : null, amount_minor, method_code, reference: "", ...over });

describe("splitEqually", () => {
  it("divides in whole rupees and puts the odd rupees on the first person", () => {
    expect(splitEqually(250_000, 5)).toEqual([50_000, 50_000, 50_000, 50_000, 50_000]);
    expect(splitEqually(100_000, 3)).toEqual([33_400, 33_300, 33_300]);
    expect(splitEqually(46_400, 5)).toEqual([9_600, 9_200, 9_200, 9_200, 9_200]);
    expect(splitEqually(100_000, 3).reduce((s, x) => s + x, 0)).toBe(100_000);
  });
  it("falls back to paisa when a rupee a head is too much, and gives nothing for no people", () => {
    expect(splitEqually(250, 3)).toEqual([84, 83, 83]);
    expect(splitEqually(1_000, 0)).toEqual([]);
    expect(splitEqually(0, 3)).toEqual([]);
  });
  it("writes the shares into the rows", () => {
    const rows = applyEqualSplit([row("a", "1", 0), row("b", "2", 0), row("c", "3", 0)], 100_000);
    expect(rows.map((r) => r.amount_minor)).toEqual([33_400, 33_300, 33_300]);
  });
});

describe("checkSplit", () => {
  it("passes a complete split that adds up", () => {
    const rows = [row("a", "1", 20_000, "cash"), row("b", "2", 15_000), row("c", "3", 15_000)];
    expect(checkSplit(rows, 50_000, methods, { money })).toEqual({ assigned_minor: 50_000, left_minor: 0, problems: [] });
  });
  it("names what is missing: a person, a method, the rest of the bill, a duplicate", () => {
    const rows = [row("a", null, 20_000, "cash"), row("b", "2", 15_000), row("c", "2", 10_000, "nope")];
    const c = checkSplit(rows, 50_000, methods, { money });
    expect(c.left_minor).toBe(5_000);
    expect(c.problems).toEqual([
      "Person 1: pick who this part is for.",
      "Person 2: pick a payment method.",
      "The same person is listed twice. Give them one part.",
      "Rs 50 is still to be split.",
    ]);
  });
  it("refuses more than the bill, a khata part for the walk-in, and a card part with no reference", () => {
    const rows = [row("a", "1", 30_000, "card"), row("b", "w", 30_000, "khata", { person: person("w", { is_walk_in: true }) })];
    const c = checkSplit(rows, 50_000, methods, { money });
    expect(c.problems).toContain("The parts add up to Rs 100 more than the bill.");
    expect(c.problems).toContain("Person w: the walk-in customer has no account.");
    expect(c.problems).toContain("Person 1: card needs a reference.");
  });
  it("offline, refuses a method that needs the internet and a khata part over the saved limit", () => {
    const rows = [row("a", "1", 25_000, "card", { reference: "1234" }), row("b", "2", 25_000, "khata", { person: person("2", { balance_minor: 10_000, credit_limit_minor: 30_000 }) })];
    const c = checkSplit(rows, 50_000, methods, { money, offline: true });
    expect(c.problems).toEqual([
      "Person 1: card needs the internet.",
      "Person 2: Rs 250 on khata passes the limit of Rs 300. With no internet the till cannot take it; use cash or a smaller part.",
    ]);
    // Online the server decides with the live balance.
    expect(checkSplit(rows, 50_000, methods, { money }).problems).toEqual([]);
  });
  it("needs two people", () => {
    expect(checkSplit([row("a", "1", 50_000)], 50_000, methods, { money }).problems).toEqual(["Add at least two people to split the bill."]);
  });
});

describe("splitToPayments", () => {
  it("makes one payment line per person, cash tendered as the part, the person on each", () => {
    const rows = [row("a", "1", 20_000, "cash"), row("b", "2", 15_000), row("c", "3", 15_000, "card", { reference: " 9876 " })];
    expect(splitToPayments(rows, methods)).toEqual([
      { method_code: "cash", amount_minor: 20_000, tendered_minor: 20_000, reference: undefined, customer_id: "1" },
      { method_code: "khata", amount_minor: 15_000, tendered_minor: undefined, reference: undefined, customer_id: "2" },
      { method_code: "card", amount_minor: 15_000, tendered_minor: undefined, reference: "9876", customer_id: "3" },
    ]);
  });
});
