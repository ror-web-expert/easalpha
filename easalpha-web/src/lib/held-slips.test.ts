import { beforeEach, describe, expect, it } from "vitest";
import { clearUnprinted, dropUnprinted, moveUnprinted, noteUnprinted, unprintedFor } from "./held-slips";
import { kindOf, sentBySave, slipState, type Replaced } from "./order-slip";
import type { CartLine } from "./pricing";

// What saves sent to the kitchen with no slip yet, kept per order in the browser (review of 22 Dec 2026).
const KEY = "easalpha.till.unprinted";
const now = Date.parse("2026-12-22T12:00:00Z");
const n = (paper: number, sent: number, instead?: Replaced[]) => ({ paper, sent, ...(instead ? { instead } : {}) });
const small = (line = "srv-S", quantity = 1): Replaced => ({ line, kind: "fries-small", quantity, name: "Fries (Small)" });

describe("held slips", () => {
  beforeEach(() => localStorage.clear());

  it("has nothing for an order no save noted", () => {
    expect(unprintedFor("o1")).toBeNull();
  });

  it("adds each save's kinds to the order's note: a kind noted before keeps its paper and adds what was sent; orders stay apart", () => {
    noteUnprinted("o1", { fries: n(0, 1) }, now);
    noteUnprinted("o1", { fries: n(1, 2, [small()]), naan: n(0.5, 1) }, now);
    noteUnprinted("o2", { tea: n(1, 1) }, now);
    expect(unprintedFor("o1")).toEqual({ fries: n(0, 3, [small()]), naan: n(0.5, 1) });
    expect(unprintedFor("o2")).toEqual({ tea: n(1, 1) });
    // One replaced line noted by two saves counts once; another line of that kind is kept beside it.
    noteUnprinted("o1", { fries: n(1, 1, [small(), small("srv-S9")]) }, now);
    expect(unprintedFor("o1")?.fries).toEqual(n(0, 4, [small(), small("srv-S9")]));
  });

  it("writes nothing for a save that sent nothing", () => {
    noteUnprinted("o1", {}, now);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("outlives the page: a new read finds the note", () => {
    noteUnprinted("o1", { fries: n(2, 1) }, now);
    expect(JSON.parse(localStorage.getItem(KEY) ?? "{}")).toEqual({ o1: { at: "2026-12-22T12:00:00.000Z", kinds: { fries: n(2, 1) } } });
  });

  it("clears one order's note when its whole slip prints again, and the storage once none is left", () => {
    noteUnprinted("o1", { fries: n(2, 1) }, now);
    noteUnprinted("o2", { tea: n(1, 1) }, now);
    clearUnprinted("o1");
    expect(unprintedFor("o1")).toBeNull();
    expect(unprintedFor("o2")).toEqual({ tea: n(1, 1) });
    clearUnprinted("o2");
    expect(localStorage.getItem(KEY)).toBeNull();
    clearUnprinted("o3"); // nothing to clear
  });

  it("drops what a printed slip held, and keeps what a save added since", () => {
    noteUnprinted("o1", { fries: n(0, 1), tea: n(1, 1) }, now);
    const printed = unprintedFor("o1");
    noteUnprinted("o1", { tea: n(2, 1), naan: n(0, 2) }, now); // saved while the slip printed
    dropUnprinted("o1", printed);
    expect(unprintedFor("o1")).toEqual({ tea: n(1, 2), naan: n(0, 2) });
    dropUnprinted("o1", unprintedFor("o1"));
    expect(localStorage.getItem(KEY)).toBeNull();
    dropUnprinted("o1", null); // a slip with no note: nothing to do
  });

  it("drops a note left two days when it writes another", () => {
    noteUnprinted("old", { fries: n(2, 1) }, now - 3 * 24 * 60 * 60 * 1000);
    noteUnprinted("new", { tea: n(1, 1) }, now);
    expect(unprintedFor("old")).toBeNull();
    expect(unprintedFor("new")).toEqual({ tea: n(1, 1) });
  });

  it("reads a broken note, or one from an older till (a bare number per kind), as none and writes over it", () => {
    localStorage.setItem(KEY, "not json");
    expect(unprintedFor("o1")).toBeNull();
    noteUnprinted("o1", { fries: n(1, 1) }, now);
    expect(unprintedFor("o1")).toEqual({ fries: n(1, 1) });
    localStorage.setItem(KEY, "[1,2]");
    expect(unprintedFor("o1")).toBeNull();
    localStorage.setItem(KEY, JSON.stringify({ o1: { at: "2026-12-22T12:00:00.000Z", kinds: { fries: 2 } } }));
    expect(unprintedFor("o1")).toBeNull();
    noteUnprinted("o1", { tea: n(0, 1) }, now);
    expect(unprintedFor("o1")).toEqual({ tea: n(0, 1) });
  });

  it("leaves out replaced lines written as text by an older till build when it adds to the note", () => {
    localStorage.setItem(KEY, JSON.stringify({ o1: { at: "2026-12-22T12:00:00.000Z", kinds: { fries: { paper: 0, sent: 1, instead: ["1 Fries (Small)"] } } } }));
    noteUnprinted("o1", { fries: n(0, 1, [small()]) }, now);
    expect(unprintedFor("o1")).toEqual({ fries: n(0, 2, [small()]) });
  });

  it("moves a line's share to its new kind when its notes are edited", () => {
    const pepsi: CartLine = { key: "p", id: "srv-p", product_id: "pepsi", name: "Pepsi", quantity: 1, unit_price_minor: 100, modifiers: [], tax_rate: 0, tax_inclusive: false, sent: true, sent_quantity: 1 };
    const karahi: CartLine = { ...pepsi, key: "k", id: "srv-k", product_id: "karahi", name: "Karahi" };
    noteUnprinted("o1", { [kindOf(pepsi)]: n(0, 1) }, now);
    const iced = { ...pepsi, notes: "no ice" };
    moveUnprinted("o1", [karahi, pepsi], pepsi, iced);
    expect(unprintedFor("o1")).toEqual({ [kindOf(iced)]: n(0, 1) });
    moveUnprinted("o1", [karahi, iced], karahi, { ...karahi, notes: "spicy" }); // neither kind noted: nothing moves
    expect(unprintedFor("o1")).toEqual({ [kindOf(iced)]: n(0, 1) });
  });
});

// Review of 22 Dec 2026 (round 5): whole stories, each save noted as saveOrder notes it, each slip as the till prints it.
describe("a pizza's size changed around saves, one paper kitchen", () => {
  beforeEach(() => localStorage.clear());
  const pizza = (size: string, quantity: number, over: Partial<CartLine> = {}): CartLine => ({ key: `local-${size}`, product_id: "p-pizza", variant_id: `v-${size}`, name: `Pizza (${size})`, unit_price_minor: 90000, quantity, modifiers: [], tax_rate: 0, tax_inclusive: false, ...over });
  /** The line as the server hands it back after a save: sent, all of it. */
  const saved = (l: CartLine, id: string): CartLine => ({ ...l, key: id, id, sent: true, sent_at: "2026-12-22T10:05:00Z", sent_quantity: l.quantity, replaced: undefined });
  /** A save that sends the cart's lines, noted as saveOrder notes it; the cart then holds the server's lines. */
  const save = (cart: CartLine[], ids: string[]) => {
    const after = cart.map((l, i) => saved(l, ids[i]));
    noteUnprinted("o1", sentBySave(cart, after, unprintedFor("o1")), now);
    return after;
  };
  const slip = (cart: CartLine[]) => slipState(cart, unprintedFor("o1")).fresh.map((it) => [it.quantity, it.name, ...(it.instead ?? [])]);
  const printed = saved(pizza("Small", 1), "srv-p"); // on the first slip

  it("raised and saved, made Large and saved, then set back: prints the one Small the kitchen has no paper for", () => {
    let cart = save([{ ...printed, quantity: 2 }], ["srv-p"]); // + on the Small, then F8
    expect(unprintedFor("o1")).toEqual({ [kindOf(printed)]: n(1, 1) });
    cart = save([pizza("Large", 2, { key: "local-L", replaced: cart[0] })], ["srv-L"]); // made Large, F8
    expect(unprintedFor("o1")).toEqual({ [kindOf(printed)]: n(0, 1), [kindOf(cart[0])]: n(0, 2, [{ line: "srv-p", kind: kindOf(printed), quantity: 1, name: "Pizza (Small)" }]) });
    const back = [pizza("Small", 2, { key: "local-S2", replaced: cart[0] })]; // set back to Small
    expect(slip(back)).toEqual([[1, "Pizza (Small)"]]);
    expect(slip(save(back, ["srv-S2"]))).toEqual([[1, "Pizza (Small)"]]); // and after one more F8
  });

  it("two made Large beside a new Small: the Small the kitchen has on paper covers the new one, and the Large print as added", () => {
    const cart = save([{ ...printed, quantity: 2 }], ["srv-p"]);
    const next = [pizza("Large", 2, { key: "local-L", replaced: cart[0] }), pizza("Small", 1, { key: "local-N" })];
    expect(slip(next)).toEqual([[2, "Pizza (Large)"]]);
    expect(slip(save(next, ["srv-L", "srv-N"]))).toEqual([[2, "Pizza (Large)"]]);
  });

  it("a Small added after the save that sent the Large prints, beside the Large that replaced the paper Small", () => {
    let cart = save([{ ...printed, quantity: 2 }], ["srv-p"]);
    cart = save([pizza("Large", 2, { key: "local-L", replaced: cart[0] })], ["srv-L"]);
    cart = save([...cart, pizza("Small", 1, { key: "local-N" })], ["srv-L", "srv-N"]);
    expect(slip(cart)).toEqual([[2, "Pizza (Large)", "1 Pizza (Small)"], [1, "Pizza (Small)"]]);
  });

  // Found by random cashier stories against a paper kitchen that follows every slip (review of 22 Dec 2026).
  it("two lines of a noted size changed: their Instead of takes only the paper the line left does not need, so it is still made", () => {
    const a = saved(pizza("Medium", 1, { key: "local-a" }), "srv-a");
    const b = saved(pizza("Medium", 1, { key: "local-b" }), "srv-b"); // both on paper: the order slip, then an add-on
    const cart = save([a, b, pizza("Medium", 1, { key: "local-c" })], ["srv-a", "srv-b", "srv-c"]); // a third, no slip
    expect(unprintedFor("o1")).toEqual({ [kindOf(a)]: n(2, 1) });
    const next = [pizza("Large", 1, { key: "local-L", replaced: cart[0] }), pizza("Small", 1, { key: "local-S", replaced: cart[1] }), cart[2]];
    expect(slip(next)).toEqual([[1, "Pizza (Large)", "1 Pizza (Medium)"], [1, "Pizza (Small)"]]);
  });

  it("a Large made Small and saved with no slip, then made Large again: nothing prints, the kitchen has that Large", () => {
    const large = saved(pizza("Large", 1), "srv-L");
    const cart = save([printed, pizza("Small", 1, { key: "local-S", replaced: large })], ["srv-p", "srv-S"]);
    expect(slip([cart[0], pizza("Large", 1, { key: "local-L2", replaced: cart[1] })])).toEqual([]);
    expect(slip([pizza("Large", 1, { key: "local-L3", replaced: cart[0] }), cart[1]])).toEqual([]); // or the other Small
  });

  it("a Large made Medium and saved, then both Medium made Large: one Large prints, instead of the Medium on paper", () => {
    const large = saved(pizza("Large", 1), "srv-L");
    const medium = saved(pizza("Medium", 1), "srv-M");
    const cart = save([pizza("Medium", 1, { key: "local-M2", replaced: large }), medium], ["srv-M2", "srv-M"]);
    const next = [pizza("Large", 1, { key: "local-La", replaced: cart[0] }), pizza("Large", 1, { key: "local-Lb", replaced: cart[1] })];
    expect(slip(next)).toEqual([[1, "Pizza (Large)", "1 Pizza (Medium)"]]);
  });

  it("a line the kitchen's paper covers prints nothing, and what it replaced takes the place of a new item of that size", () => {
    const medium = saved(pizza("Medium", 1), "srv-M");
    const large = saved(pizza("Large", 1), "srv-L");
    const cart = save([{ ...medium, quantity: 2 }, large], ["srv-M", "srv-L"]); // the Medium raised, saved with no slip
    const next = [pizza("Large", 2, { key: "local-L2", replaced: cart[0] }), pizza("Medium", 1, { key: "local-M2", replaced: cart[1] })];
    expect(slip(next)).toEqual([[1, "Pizza (Large)"]]); // the Medium on paper serves the new Medium, the Large on paper one Large
  });

  it("a Large made Medium and saved with no slip, then the Medium taken off: the next slip says Instead of the Large", () => {
    const large = saved(pizza("Large", 1), "srv-L");
    const cart = save([pizza("Medium", 1, { key: "local-M", replaced: large }), printed], ["srv-M", "srv-p"]);
    expect(slip([cart[1], pizza("Small", 1, { key: "local-N" })])).toEqual([[1, "Pizza (Small)", "1 Pizza (Large)"]]);
  });

  it("never keeps what a save lent in the note", () => {
    const cart = save([{ ...printed, quantity: 2 }], ["srv-p"]);
    save([pizza("Large", 2, { key: "local-L", replaced: cart[0] })], ["srv-L"]);
    expect(JSON.stringify(unprintedFor("o1"))).not.toContain("lent");
  });
});

