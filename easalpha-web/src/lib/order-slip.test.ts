import { describe, expect, it } from "vitest";
import type { CartLine } from "./pricing";
import { insteadIn, insteadOf, kindOf, kitchenLines, mergeReplaced, movedLine, notedBeyond, reprintSlip, sentBySave, sentQuantity, slipState, type Replaced } from "./order-slip";

// Review 3.0-3.4 (22 Dec 2026): what the kitchen has of an order and what its next slip prints.
const line = (name: string, quantity: number, over: Partial<CartLine> = {}): CartLine => ({ key: `local-${name}`, product_id: `p-${name}`, name, unit_price_minor: 10000, quantity, modifiers: [], tax_rate: 0, tax_inclusive: false, ...over });
const sent = (name: string, quantity: number, over: Partial<CartLine> = {}): CartLine => line(name, quantity, { key: `srv-${name}`, id: `srv-${name}`, sent: true, sent_at: "2026-12-22T10:00:00Z", sent_quantity: quantity, ...over });
const n = (paper: number, sentQ: number, instead?: Replaced[]) => ({ paper, sent: sentQ, ...(instead ? { instead } : {}) });
/** What the kitchen has on paper of a line another replaced. */
const was = (l: CartLine, quantity = sentQuantity(l)): Replaced => ({ line: l.id ?? l.key, kind: kindOf(l), quantity, name: l.name });

describe("slipState", () => {
  it("prints a new order's lines as its order slip, with the order's item count", () => {
    expect(slipState([line("Zinger", 2), line("Fries", 1)])).toEqual({ fresh: [{ quantity: 2, name: "Zinger", notes: undefined, modifiers: [] }, { quantity: 1, name: "Fries", notes: undefined, modifiers: [] }], addon: false, totalItems: 3 });
  });

  it("prints only the lines the kitchen has not had once the order went there, as an add-on with the whole count", () => {
    expect(slipState([sent("Zinger", 1), line("Fries", 2)])).toMatchObject({ fresh: [{ quantity: 2, name: "Fries" }], addon: true, totalItems: 3 });
  });

  it("prints the extra on a sent line whose quantity went up (review 3.4)", () => {
    expect(slipState([{ ...sent("Zinger", 1), quantity: 3 }])).toMatchObject({ fresh: [{ quantity: 2, name: "Zinger" }], addon: true, totalItems: 3 });
  });

  it("prints nothing for a sent line lowered or left as it was, nor for a cancelled line", () => {
    expect(slipState([{ ...sent("Zinger", 3), quantity: 1 }, sent("Fries", 1), line("Naan", 1, { status: "cancelled" })])).toEqual({ fresh: [], addon: false, totalItems: 2 });
  });

  it("reads a sent line stored before the sent quantity was kept as all of it sent", () => {
    const old = { ...sent("Zinger", 2), sent_quantity: undefined };
    expect(sentQuantity(old)).toBe(2);
    expect(slipState([old]).fresh).toEqual([]);
  });

  it("keeps a weighed line's extra to 3 places", () => {
    expect(slipState([{ ...sent("Rice", 0.45), quantity: 0.9 }]).fresh).toMatchObject([{ quantity: 0.45 }]);
  });
});

describe("sentBySave (review 3.2)", () => {
  const k = (name: string, over: Partial<CartLine> = {}) => kindOf(line(name, 1, over));

  it("notes each kind a save of a placed order sent to the kitchen with what the kitchen had of it on paper", () => {
    const before = [sent("Zinger", 1), line("Fries", 2)];
    const after = [sent("Zinger", 1), sent("Fries", 2, { key: "srv-9", id: "srv-9" })];
    expect(sentBySave(before, after)).toEqual({ [k("Fries")]: n(0, 2) });
  });

  it("notes a line the save raised, with the paper it had", () => {
    expect(sentBySave([{ ...sent("Zinger", 1), quantity: 3 }], [sent("Zinger", 3)])).toEqual({ [k("Zinger")]: n(1, 2) });
  });

  it("notes nothing when the save sent nothing: a draft, or a save kept on the till offline", () => {
    expect(sentBySave([line("Zinger", 1)], [line("Zinger", 1, { key: "srv-1", id: "srv-1" })])).toEqual({});
    const lines = [sent("Zinger", 1), line("Fries", 1)];
    expect(sentBySave(lines, lines)).toEqual({});
  });

  it("keeps lines of one product with other notes or extras apart", () => {
    const mayo = { notes: "No mayo" };
    const cheese = { modifiers: [{ modifier_id: "m-cheese", name: "Cheese", price_minor: 5000, quantity: 1 }] };
    const before = [sent("Zinger", 1), line("Zinger", 1, { key: "local-2", ...mayo }), line("Zinger", 2, { key: "local-3", ...cheese })];
    const after = [sent("Zinger", 1), sent("Zinger", 1, { key: "srv-2", id: "srv-2", ...mayo }), sent("Zinger", 2, { key: "srv-3", id: "srv-3", ...cheese })];
    expect(sentBySave(before, after)).toEqual({ [k("Zinger", mayo)]: n(0, 1), [k("Zinger", cheese)]: n(0, 2) });
  });

  it("counts only what this till sent: another till's lines of the kind that the save loaded back are not its own", () => {
    const before = [sent("Naan", 1), line("Naan", 1, { key: "local-2" })];
    const after = [sent("Naan", 1), sent("Naan", 1, { key: "srv-2", id: "srv-2" }), sent("Naan", 2, { key: "srv-b", id: "srv-b" })];
    expect(sentBySave(before, after)).toEqual({ [k("Naan")]: n(1, 1) });
  });

  it("notes what a line given another size replaced, which the kitchen has on paper", () => {
    const small = sent("Pizza (Small)", 1, { product_id: "p-pizza", variant_id: "v-small" });
    const large = line("Pizza (Large)", 1, { product_id: "p-pizza", variant_id: "v-large", replaced: small });
    const after = [sent("Pizza (Large)", 1, { product_id: "p-pizza", variant_id: "v-large", key: "srv-2", id: "srv-2" })];
    expect(sentBySave([large], after)).toEqual({ [kindOf(large)]: n(0, 1, [was(small)]) });
  });
});

describe("slipState after a save sent the kitchen items with no slip (review of 22 Dec 2026)", () => {
  const fries = kindOf(line("Fries", 1));
  const tea = kindOf(line("Tea", 1));

  it("prints what the save sent, as an add-on with the order's count", () => {
    expect(slipState([sent("Zinger", 1), sent("Fries", 2)], { [fries]: n(0, 2) })).toMatchObject({ fresh: [{ quantity: 2, name: "Fries" }], addon: true, totalItems: 3 });
  });

  it("prints an item lowered since the save as the order has it now", () => {
    expect(slipState([sent("Zinger", 1), { ...sent("Fries", 2), quantity: 1 }], { [fries]: n(0, 2) })).toMatchObject({ fresh: [{ quantity: 1, name: "Fries" }], totalItems: 2 });
  });

  it("prints nothing for an item taken off the order since the save, gone or cancelled", () => {
    expect(slipState([sent("Zinger", 1)], { [fries]: n(0, 2) })).toEqual({ fresh: [], addon: false, totalItems: 1 });
    expect(slipState([sent("Zinger", 1), { ...sent("Fries", 2), status: "cancelled" }], { [fries]: n(0, 2) })).toEqual({ fresh: [], addon: false, totalItems: 1 });
  });

  it("prints only what the order has beyond the kitchen's paper, whichever line was taken off", () => {
    const second = sent("Tea", 1, { key: "srv-2", id: "srv-2" });
    expect(slipState([sent("Tea", 1), second], { [tea]: n(1, 1) }).fresh).toMatchObject([{ quantity: 1, name: "Tea" }]);
    expect(slipState([sent("Tea", 1)], { [tea]: n(1, 1) }).fresh).toEqual([]);
    expect(slipState([second], { [tea]: n(1, 1) }).fresh).toEqual([]);
  });

  it("prints an item raised again since the save with both quantities, once", () => {
    expect(slipState([sent("Zinger", 1), { ...sent("Fries", 2), quantity: 3 }], { [fries]: n(0, 2) }).fresh).toMatchObject([{ quantity: 3, name: "Fries" }]);
    expect(slipState([sent("Fries", 2), line("Fries", 1, { key: "local-more" })], { [fries]: n(0, 2) }).fresh).toMatchObject([{ quantity: 3, name: "Fries" }]);
  });

  it("prints the other new lines beside it, each kind once, in the order's order", () => {
    expect(slipState([sent("Zinger", 1), sent("Fries", 2), line("Naan", 1)], { [fries]: n(0, 2) })).toMatchObject({ fresh: [{ quantity: 2, name: "Fries" }, { quantity: 1, name: "Naan" }], addon: true, totalItems: 4 });
  });

  it("is the plain slip with no note, or a note for kinds the order no longer has", () => {
    const lines = [sent("Zinger", 1), line("Naan", 1)];
    expect(slipState(lines, null)).toEqual(slipState(lines));
    expect(slipState(lines, { [fries]: n(0, 2) })).toEqual(slipState(lines));
  });

  // Review of 22 Dec 2026: till A's save sent a Naan with no slip; tablet B then added two Naan and printed them.
  it("prints no more than this till's saves sent and what it adds itself: another till's printed round is not printed again", () => {
    const naan = kindOf(line("Naan", 1));
    const lines = [sent("Naan", 1), sent("Naan", 2, { key: "srv-b", id: "srv-b" })];
    expect(slipState(lines, { [naan]: n(0, 1) }).fresh).toMatchObject([{ quantity: 1, name: "Naan" }]);
    expect(slipState([...lines, line("Naan", 2, { key: "local-3" })], { [naan]: n(0, 1) }).fresh).toMatchObject([{ quantity: 3, name: "Naan" }]);
  });

  it("reads a note entry it cannot use as none", () => {
    const lines = [sent("Zinger", 1), sent("Fries", 2)];
    expect(slipState(lines, { [fries]: 0 } as never)).toEqual(slipState(lines));
  });
});

describe("notedBeyond: a reprint and what saves sent with no slip (review of 22 Dec 2026)", () => {
  const fries = kindOf(line("Fries", 1));

  it("adds what the reprint leaves out of the note", () => {
    const lines = [sent("Zinger", 1), sent("Fries", 2)];
    expect(notedBeyond(lines, { [fries]: n(0, 2) }, [sent("Zinger", 1)])).toEqual([{ quantity: 2, name: "Fries", notes: undefined, modifiers: [] }]);
  });

  it("adds nothing when the reprint already holds it, or the order no longer has it", () => {
    const lines = [sent("Zinger", 1), sent("Fries", 2)];
    expect(notedBeyond(lines, { [fries]: n(0, 2) }, lines)).toEqual([]);
    expect(notedBeyond([sent("Zinger", 1)], { [fries]: n(0, 2) }, [sent("Zinger", 1)])).toEqual([]);
    expect(notedBeyond(lines, null, [])).toEqual([]);
  });

  it("adds only what is beyond the kitchen's paper and the reprint together", () => {
    const lines = [sent("Fries", 1), sent("Fries", 2, { key: "srv-2", id: "srv-2" })];
    expect(notedBeyond(lines, { [fries]: n(1, 2) }, [sent("Fries", 1)])).toMatchObject([{ quantity: 1, name: "Fries" }]);
  });

  it("adds no more than the saves sent, and says what the line replaced", () => {
    const lines = [sent("Fries", 1), sent("Fries", 2, { key: "srv-b", id: "srv-b" })];
    expect(notedBeyond(lines, { [fries]: n(0, 1, [was(sent("Chips", 1))]) }, [])).toEqual([{ quantity: 1, name: "Fries", notes: undefined, modifiers: [], instead: ["1 Chips"] }]);
  });
});

describe("a line given another size or extras after it was sent (review of 22 Dec 2026)", () => {
  const small = sent("Pizza (Small)", 1, { product_id: "p-pizza", variant_id: "v-small" });
  const large = line("Pizza (Large)", 1, { product_id: "p-pizza", variant_id: "v-large", replaced: small });

  it("prints the new line with what it replaces under it, as an add-on even when it is the order's only line", () => {
    expect(slipState([large])).toEqual({ fresh: [{ quantity: 1, name: "Pizza (Large)", notes: undefined, modifiers: [], instead: ["1 Pizza (Small)"] }], addon: true, totalItems: 1 });
    expect(slipState([sent("Tea", 1), large])).toMatchObject({ fresh: [{ name: "Pizza (Large)", instead: ["1 Pizza (Small)"] }], addon: true, totalItems: 2 });
  });

  it("says nothing of a replaced line the kitchen never had on paper, or one never sent", () => {
    expect(insteadOf(large, [large], { [kindOf(small)]: n(0, 1) })).toEqual([]);
    const unsent = { ...large, replaced: line("Pizza (Small)", 1, { product_id: "p-pizza", variant_id: "v-small" }) };
    expect(insteadOf(unsent, [unsent])).toEqual([]);
    expect(insteadOf(small, [small])).toEqual([]);
  });

  it("prints what it replaced from the note when a save sent it with no slip", () => {
    const after = sent("Pizza (Large)", 1, { product_id: "p-pizza", variant_id: "v-large" });
    expect(slipState([after], { [kindOf(after)]: n(0, 1, [was(small)]) }).fresh).toEqual([{ quantity: 1, name: "Pizza (Large)", notes: undefined, modifiers: [], instead: ["1 Pizza (Small)"] }]);
  });

  // Review of 22 Dec 2026 (slips-1): a save between two changes loads the server's lines, which do not know what the
  // first change replaced; the note does.
  describe("after a save between two changes", () => {
    const pizza = { product_id: "p-pizza" };
    const largeSent = sent("Pizza (Large)", 1, { ...pizza, variant_id: "v-large", key: "srv-L", id: "srv-L" });
    const note = { [kindOf(largeSent)]: n(0, 1, [was(small)]) };

    it("prints nothing for a line set back to the size the kitchen has on paper", () => {
      const back = line("Pizza (Small)", 1, { ...pizza, variant_id: "v-small", key: "local-back", replaced: largeSent });
      expect(slipState([back], note)).toEqual({ fresh: [], addon: false, totalItems: 1 });
      // Saved again before the slip: still nothing new for the kitchen.
      const saved = sent("Pizza (Small)", 1, { ...pizza, variant_id: "v-small", key: "srv-S2", id: "srv-S2" });
      const noted = { ...note, ...sentBySave([back], [saved], note) };
      expect(noted[kindOf(saved)]).toEqual(n(0, 1, [was(small)]));
      expect(slipState([saved], noted).fresh).toEqual([]);
    });

    it("says what the kitchen has on paper under a second new size", () => {
      const medium = line("Pizza (Medium)", 1, { ...pizza, variant_id: "v-medium", key: "local-M", replaced: largeSent });
      expect(slipState([medium], note)).toMatchObject({ fresh: [{ quantity: 1, name: "Pizza (Medium)", instead: ["1 Pizza (Small)"] }], addon: true });
    });

    it("says only what is on paper of a raised line a save sent the rest of", () => {
      const smallSent2 = sent("Pizza (Small)", 2, { ...pizza, variant_id: "v-small" });
      const large2 = line("Pizza (Large)", 2, { ...pizza, variant_id: "v-large", key: "local-L2", replaced: smallSent2 });
      expect(slipState([large2], { [kindOf(smallSent2)]: n(1, 1) }).fresh).toMatchObject([{ quantity: 2, name: "Pizza (Large)", instead: ["1 Pizza (Small)"] }]);
    });

    it("says each replaced line once a slip, and adds up different lines of one kind", () => {
      const other = sent("Pizza (Small)", 1, { ...pizza, variant_id: "v-small", key: "srv-S9", id: "srv-S9" });
      const medium = sent("Pizza (Medium)", 1, { ...pizza, variant_id: "v-medium", key: "srv-M", id: "srv-M" });
      const twice = { [kindOf(largeSent)]: n(0, 1, [was(small)]), [kindOf(medium)]: n(0, 1, [was(small), was(other)]) };
      const fresh = slipState([largeSent, medium], twice).fresh;
      expect(fresh).toMatchObject([{ name: "Pizza (Large)", instead: ["1 Pizza (Small)"] }, { name: "Pizza (Medium)", instead: ["1 Pizza (Small)"] }]);
      expect(mergeReplaced([was(small)], [was(small, 2), was(other)])).toEqual([was(small, 2), was(other)]);
      expect(slipState([medium], { [kindOf(medium)]: n(0, 1, [was(small), was(other)]) }).fresh).toMatchObject([{ instead: ["2 Pizza (Small)"] }]);
    });
  });

  it("reads replaced lines a note cannot use (text from an older till build) as none", () => {
    expect(insteadIn({ paper: 0, sent: 1, instead: ["1 Pizza (Small)"] as never })).toEqual([]);
    expect(insteadIn({ paper: 0, sent: 1, instead: [{ ...was(small), quantity: 0 }, { ...was(small), line: 7 } as never, was(small)] })).toEqual([was(small)]);
    expect(insteadIn(null)).toEqual([]);
  });
});

describe("reprintSlip: a slip printed again from Orders (review of 22 Dec 2026)", () => {
  const pizza = { product_id: "p-pizza" };
  const small = sent("Pizza (Small)", 1, { ...pizza, variant_id: "v-small", key: "srv-S", id: "srv-S" });
  const large = sent("Pizza (Large)", 1, { ...pizza, variant_id: "v-large", key: "srv-L", id: "srv-L" });

  it("says under a reprinted line what it replaced, as the slip that failed would have, once", () => {
    const note = { [kindOf(large)]: n(0, 1, [was(small)]) };
    expect(reprintSlip([sent("Tea", 1), large], note, [large])).toEqual([{ quantity: 1, name: "Pizza (Large)", notes: undefined, modifiers: [], instead: ["1 Pizza (Small)"] }]);
    expect(reprintSlip([large], note, [])).toMatchObject([{ quantity: 1, name: "Pizza (Large)", instead: ["1 Pizza (Small)"] }]);
  });

  it("prints the lines as they are with no note, and leaves out a line set back to what the kitchen has on paper", () => {
    expect(reprintSlip([sent("Tea", 1)], null, [sent("Tea", 1)])).toEqual([{ quantity: 1, name: "Tea", notes: undefined, modifiers: [] }]);
    const back = sent("Pizza (Small)", 1, { ...pizza, variant_id: "v-small", key: "srv-S2", id: "srv-S2" });
    expect(reprintSlip([back], { [kindOf(back)]: n(0, 1, [was(small)]) }, [back])).toEqual([]);
  });
});

describe("movedLine: notes edited on a line a save sent with no slip (review of 22 Dec 2026)", () => {
  const pepsi = sent("Pepsi", 1);
  const iced = { ...pepsi, notes: "no ice" };

  it("moves the line's unprinted share to its new kind, so it still prints, under its notes", () => {
    const moved = movedLine({ [kindOf(pepsi)]: n(0, 1) }, [pepsi], pepsi, iced);
    expect(moved).toEqual({ [kindOf(iced)]: n(0, 1) });
    expect(slipState([iced], moved).fresh).toEqual([{ quantity: 1, name: "Pepsi", notes: "no ice", modifiers: [] }]);
  });

  it("moves a line already on paper into a noted kind as paper, so the kind does not print it again", () => {
    const plain = sent("Pepsi", 1, { key: "srv-2", id: "srv-2" });
    const note = { [kindOf(plain)]: n(0, 1) };
    const moved = movedLine(note, [iced, plain], iced, pepsi); // the printed iced Pepsi loses its note
    expect(moved).toEqual({ [kindOf(plain)]: n(1, 1) });
    expect(slipState([pepsi, plain], moved).fresh).toMatchObject([{ quantity: 1, name: "Pepsi" }]);
  });

  it("takes what the line replaced with it, so the slip still says it (slips-3)", () => {
    const small = sent("Pizza (Small)", 1, { product_id: "p-pizza", variant_id: "v-small", key: "srv-S", id: "srv-S" });
    const large = sent("Pizza (Large)", 1, { product_id: "p-pizza", variant_id: "v-large", key: "srv-L", id: "srv-L" });
    const hot = { ...large, notes: "Extra hot" };
    const moved = movedLine({ [kindOf(large)]: n(0, 1, [was(small)]) }, [large], large, hot);
    expect(moved).toEqual({ [kindOf(hot)]: n(0, 1, [was(small)]) });
    expect(slipState([hot], moved).fresh).toMatchObject([{ quantity: 1, name: "Pizza (Large)", notes: "Extra hot", instead: ["1 Pizza (Small)"] }]);
    // Into a kind already noted, what both replaced is kept.
    const other = sent("Pizza (Small)", 1, { product_id: "p-pizza", variant_id: "v-small", key: "srv-S9", id: "srv-S9" });
    const both = movedLine({ [kindOf(large)]: n(0, 1, [was(small)]), [kindOf(hot)]: n(0, 1, [was(other)]) }, [large, hot], large, hot);
    expect(both[kindOf(hot)]).toEqual(n(0, 2, [was(other), was(small)]));
  });

  it("changes nothing when neither kind is noted, or the kind is the same", () => {
    const note = { [kindOf(line("Tea", 1))]: n(0, 1) };
    expect(movedLine(note, [pepsi], pepsi, iced)).toBe(note);
    expect(movedLine(note, [pepsi], pepsi, { ...pepsi, quantity: 2 })).toBe(note);
  });
});

describe("kitchenLines (review 3.0)", () => {
  const at = "2026-12-22T12:00:00Z";

  it("leaves a draft's or a held order's lines unsent", () => {
    const lines = [line("Zinger", 1)];
    expect(kitchenLines(lines, "draft", at)).toBe(lines);
    expect(kitchenLines(lines, "held", at)).toBe(lines);
  });

  it("counts every line of a placed order as the kitchen's, all of it, keeping a time it had", () => {
    const out = kitchenLines([line("Zinger", 2), { ...sent("Fries", 1), quantity: 3 }, line("Naan", 1, { status: "cancelled" })], "placed", at);
    expect(out[0]).toMatchObject({ sent: true, sent_at: at, sent_quantity: 2 });
    expect(out[1]).toMatchObject({ sent: true, sent_at: "2026-12-22T10:00:00Z", sent_quantity: 3 });
    expect(out[2].sent).toBeUndefined();
    expect(slipState(out).fresh).toEqual([]);
  });
});
