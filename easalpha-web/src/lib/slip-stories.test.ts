// Random cashier stories against a paper kitchen that does what each slip says (review of 22 Dec 2026). The cashier
// adds, raises, lowers and takes off pizzas of three sizes and tea, changes sizes and sets them back, saves with no slip
// (F8, a waiter or a charge change) and prints slips, some of which fail. At the end the last slip prints, and the
// kitchen must have every item the order has, and no more than the cashier took off that it had on paper: a removed
// item is not printed, so the kitchen may still make it. Each slip's "Instead of" names a size the kitchen has.
import { beforeEach, describe, expect, it } from "vitest";
import { dropUnprinted, noteUnprinted, unprintedFor } from "./held-slips";
import { sentBySave, slipState } from "./order-slip";
import type { CartLine } from "./pricing";

const SIZES = ["Small", "Medium", "Large"];
const NAMES = [...SIZES.map((s) => `Pizza (${s})`), "Tea"];
const family = (name: string) => (name.startsWith("Pizza") ? "pizza" : "tea");
const line = (name: string, quantity: number, key: string): CartLine => {
  const pizza = name.startsWith("Pizza");
  return { key, product_id: pizza ? "p-pizza" : "p-tea", variant_id: pizza ? `v-${name}` : null, name, unit_price_minor: 1000, quantity, modifiers: [], tax_rate: 0, tax_inclusive: false };
};
/** A small seeded random number source (mulberry32), so a failing story can be told again. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function story(seed: number, steps: number) {
  localStorage.clear();
  const r = random(seed);
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  let next = 0;
  const key = () => `k${++next}`;
  const told: string[] = [];
  const wrong: string[] = [];
  const kitchen: Record<string, number> = {};
  const takenOff: Record<string, number> = {};
  const server = new Set<string>(); // the server's line ids: a line taken off goes at the next save
  let cart: CartLine[] = [];
  for (let i = 0; i < 1 + Math.floor(r() * 2); i++) { // the order placed and its slip printed
    const id = `srv-${key()}`;
    const name = pick(NAMES);
    cart.push({ ...line(name, 1, id), id, sent: true, sent_quantity: 1 });
    server.add(id);
    kitchen[name] = (kitchen[name] ?? 0) + 1;
  }
  told.push(`placed ${cart.map((l) => l.name).join(", ")}`);
  /** What the kitchen may have on paper of a line taken off: what was sent of it, or of the line it replaced. */
  const takeOff = (l: CartLine, quantity: number, lowered: boolean) => {
    const sent = l.sent ? Number(l.sent_quantity ?? l.quantity) : 0;
    const was = l.replaced?.sent ? Number(l.replaced.sent_quantity ?? l.replaced.quantity) : 0;
    const x = lowered ? ((sent > 0 && l.quantity <= sent) || l.replaced ? 1 : 0) : Math.min(quantity, sent) + Math.min(quantity, was);
    takenOff[family(l.name)] = (takenOff[family(l.name)] ?? 0) + x;
  };
  const save = () => {
    const after = cart.map((l) => {
      const id = l.id && server.has(l.id) ? l.id : `srv-${key()}`;
      return { ...l, key: id, id, sent: true, sent_quantity: l.quantity, replaced: undefined };
    });
    for (const id of [...server]) if (!after.some((l) => l.id === id)) server.delete(id);
    for (const l of after) server.add(l.id);
    noteUnprinted("o1", sentBySave(cart, after, unprintedFor("o1")));
    cart = after;
  };
  const slip = (fails: boolean) => {
    const { fresh } = slipState(cart, unprintedFor("o1"));
    save();
    const held = unprintedFor("o1");
    const text = JSON.stringify(fresh.map((f) => [f.quantity, f.name, ...(f.instead ?? [])]));
    for (const f of fresh) {
      if (!(f.quantity > 0)) wrong.push(`printed ${f.quantity} ${f.name}`);
      for (const w of f.instead ?? []) {
        const m = /^([\d.]+) (.*)$/.exec(w);
        if (!m || !(Number(m[1]) > 0) || !NAMES.includes(m[2])) wrong.push(`"Instead of ${w}"`);
        else if (m[2] === f.name) wrong.push(`${f.name} instead of itself`);
      }
    }
    if (fails && fresh.length) { told.push(`slip failed: ${text}`); return; }
    for (const f of fresh) {
      kitchen[f.name] = (kitchen[f.name] ?? 0) + f.quantity;
      for (const w of f.instead ?? []) { const m = /^([\d.]+) (.*)$/.exec(w); if (m) kitchen[m[2]] = (kitchen[m[2]] ?? 0) - Number(m[1]); }
    }
    dropUnprinted("o1", held);
    told.push(`slip: ${text}`);
  };
  for (let step = 0; step < steps; step++) {
    const a = r();
    if (a < 0.16) {
      const name = pick(NAMES);
      const same = cart.find((l) => !l.sent && !l.replaced && l.name === name);
      cart = same ? cart.map((l) => (l === same ? { ...l, quantity: l.quantity + 1 } : l)) : [...cart, line(name, 1, key())];
      told.push(`add ${name}`);
    } else if (a < 0.28 && cart.length) {
      const l = pick(cart);
      cart = cart.map((x) => (x === l ? { ...x, quantity: x.quantity + 1 } : x));
      told.push(`raise ${l.name}`);
    } else if (a < 0.34 && cart.length) {
      const l = pick(cart);
      if (l.quantity > 1) {
        takeOff(l, 1, true);
        cart = cart.map((x) => (x === l ? { ...x, quantity: x.quantity - 1 } : x));
        told.push(`lower ${l.name}`);
      }
    } else if (a < 0.38 && cart.length > 1) {
      const l = pick(cart);
      takeOff(l, l.quantity, false);
      cart = cart.filter((x) => x !== l);
      told.push(`take off ${l.quantity} ${l.name}`);
    } else if (a < 0.62 && cart.some((l) => l.product_id === "p-pizza")) {
      // As the till's options sheet does (onSheetAdd): set back to the line it replaced, else a new line replacing it.
      const l = pick(cart.filter((x) => x.product_id === "p-pizza"));
      const to = `Pizza (${pick(SIZES.filter((s) => `Pizza (${s})` !== l.name))})`;
      const origin = l.replaced ?? null;
      if (origin?.name === to) {
        cart = cart.map((x) => (x === l ? { ...origin, quantity: l.quantity, notes: l.notes, replaced: null } : x));
        told.push(`${l.name} set back to ${to}`);
      } else {
        const was: CartLine = { ...l };
        delete was.replaced;
        cart = cart.map((x) => (x === l ? { ...line(to, l.quantity, key()), sent: false, sent_at: null, sent_quantity: null, replaced: origin ?? was } : x));
        told.push(`${l.name} made ${to}`);
      }
    } else if (a < 0.8) { save(); told.push("save, no slip"); }
    else slip(r() < 0.2);
  }
  slip(false);
  const order: Record<string, number> = {};
  for (const l of cart) order[l.name] = (order[l.name] ?? 0) + l.quantity;
  for (const k of NAMES) if ((kitchen[k] ?? 0) < (order[k] ?? 0)) wrong.push(`the kitchen is short of ${k}`);
  for (const f of ["pizza", "tea"]) {
    const extra = NAMES.filter((k) => family(k) === f).reduce((t, k) => t + (kitchen[k] ?? 0) - (order[k] ?? 0), 0);
    if (extra > (takenOff[f] ?? 0) + 1e-9) wrong.push(`the kitchen makes ${extra} ${f} beyond the order, ${takenOff[f] ?? 0} taken off`);
  }
  return wrong.length ? `seed ${seed}: ${wrong.join("; ")}\n  ${told.join("\n  ")}\n  kitchen ${JSON.stringify(kitchen)}, order ${JSON.stringify(order)}` : null;
}

describe("random cashier stories, one paper kitchen", () => {
  beforeEach(() => localStorage.clear());

  it("leave the kitchen short of nothing, making no more than the cashier took off, and every slip says sizes it has", () => {
    const bad: string[] = [];
    for (let seed = 1; seed <= 3000; seed++) {
      const s = story(seed * 7919, 4 + (seed % 20));
      if (s) bad.push(s);
    }
    expect(bad.slice(0, 3).join("\n\n")).toBe("");
  // 3000 stories take about 3 s alone and longer under the whole suite's load (the default 5 s timed out, 22 Dec 2026).
  }, 60_000);
});
