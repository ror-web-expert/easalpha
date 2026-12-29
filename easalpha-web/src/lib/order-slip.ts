// What the kitchen has of an order and what its next slip prints (review 3.0-3.4, 22 Dec 2026). Pure: the till page,
// the confirmation page and pos-actions share one rule, and the tests check it without a page.
import { lineExtras, type CartLine } from "@/lib/pricing";
import { dealChoicesKey } from "@/lib/deal-choices";
import type { SlipItem } from "@/lib/print";

export interface SlipState {
  /** What the kitchen has not had yet: each line never sent, and the extra on a sent line whose quantity went up. */
  fresh: SlipItem[];
  /** The order already went to the kitchen, so this slip is an ADD-ON SLIP with only the new items. */
  addon: boolean;
  /** Every item on the order now, for the add-on slip's "Order now has N items". */
  totalItems: number;
}

/**
 * A line the kitchen has on paper that another line took the place of: one given another size or other extras after its
 * slip printed. The slip says so under the new line ("Instead of: 1 Pizza (Small)"), so the kitchen makes the new one
 * instead of the old, not as well (review of 22 Dec 2026).
 */
export interface Replaced {
  /** The replaced line: the server's id for it, else the till's key. Noted by two saves, it counts once. */
  line: string;
  /** Its kind (kindOf). A line set back to that kind is the item the kitchen has on paper already, not a new one. */
  kind: string;
  /** How much of it the kitchen has on paper. */
  quantity: number;
  /** Its name on the slip. */
  name: string;
}

/**
 * What saves sent the kitchen of one kind of line (kindOf) with no slip printed for it. The payment page's save, its
 * discount check, a reopened order's save, a tax choice, a voucher or a waiter change save a placed order, and the
 * server sends its new lines to the kitchen then (review 3.2).
 */
export interface Noted {
  /** What the kitchen had of the kind on paper at the first of those saves. */
  paper: number;
  /**
   * How much those saves sent. The next slip prints no more of the kind than this and what the till adds itself: items
   * another till added later and printed there are not printed again (review of 22 Dec 2026).
   */
  sent: number;
  /** What these lines replaced, which the kitchen has on paper: the slip says so under them. */
  instead?: Replaced[];
  /**
   * Only in what a save sent (sentBySave), never kept: paper of this kind that a replacing line's "Instead of" took at
   * that save. The note takes it off the kind's paper, so the kind's later lines no longer count on it (noteUnprinted).
   */
  lent?: number;
}

/** Per kind of line, what saves sent the kitchen with no slip. Kept per order by held-slips.ts until a slip prints it. */
export type Unprinted = Record<string, Noted>;

/** The note's entry for a kind, when it has a usable one. */
export function notedFor(unprinted: Unprinted | null | undefined, k: string): Noted | null {
  if (!unprinted || !Object.prototype.hasOwnProperty.call(unprinted, k)) return null;
  const n = unprinted[k] as unknown;
  if (!n || typeof n !== "object") return null;
  const { paper, sent } = n as Noted;
  return Number.isFinite(Number(paper)) && Number.isFinite(Number(sent)) ? (n as Noted) : null;
}

/** A note entry's replaced lines a slip can use (an entry written by an older till build may hold none, or text). */
export function insteadIn(n: Noted | null | undefined): Replaced[] {
  const xs: unknown = n?.instead;
  if (!Array.isArray(xs)) return [];
  return xs.filter((r): r is Replaced => {
    if (!r || typeof r !== "object") return false;
    const x = r as Replaced;
    return typeof x.line === "string" && typeof x.kind === "string" && typeof x.name === "string" && Number.isFinite(Number(x.quantity)) && Number(x.quantity) > 0;
  });
}

/** Replaced lines from several notes or lines, each line once: at the most any of them says the kitchen has of it. */
export function mergeReplaced(...lists: Replaced[][]): Replaced[] {
  const m = new Map<string, Replaced>();
  for (const r of lists.flat()) {
    const x = m.get(r.line);
    if (!x || Number(r.quantity) > Number(x.quantity)) m.set(r.line, r);
  }
  return [...m.values()];
}

/** Statuses an order has before the kitchen gets it. Any other status means its lines went to the kitchen. */
const BEFORE_KITCHEN = ["draft", "held"];

const round3 = (n: number) => Math.round(n * 1000) / 1000;
const active = (lines: CartLine[]) => lines.filter((l) => l.status !== "cancelled");
const total = (lines: CartLine[], f: (l: CartLine) => number) => round3(lines.reduce((s, l) => s + f(l), 0));

/** How much of a line the kitchen has: what was sent (a line from before sent_quantity counts as all of it), else nothing. */
export function sentQuantity(l: CartLine): number {
  return l.sent ? Number(l.sent_quantity ?? l.quantity) : 0;
}

/**
 * A line's kind for the kitchen: the same product, size, deal or open item with the same notes and extras. A save gives
 * a new line the server's id, so a line before a save and after it are matched by kind, not by id.
 */
export function kindOf(l: CartLine): string {
  const extras = (l.modifiers ?? []).map((m) => `${m.modifier_id || m.name}x${m.quantity}`).sort();
  return JSON.stringify([l.product_id ?? null, l.variant_id ?? null, l.deal_id ?? null, l.open_item ? l.name : null, l.notes || null, extras, ...(l.deal_choices?.length ? [dealChoicesKey(l.deal_choices)] : [])]);
}

/**
 * What a line took the place of that the kitchen has on paper: a line given another size or other extras after it was
 * sent replaced it (review of 22 Dec 2026). Of the old line's kind the kitchen has on paper what the note says (with no
 * note, all it has of it), less what the order's other lines of that kind account for: a line a save sent with no slip
 * replaced nothing on paper. What the old line itself replaced on paper (a size changed twice, with a save between, after
 * which the till no longer knows the first line) goes with it, once no line of the old kind is left to say so (with
 * one left, its kind's row says it, or itemsFor does). Nothing for a line the kitchen has all of: its slip said it.
 */
export function insteadOf(l: CartLine, live: CartLine[], unprinted?: Unprinted | null): Replaced[] {
  const was = l.replaced;
  if (!was || !(l.quantity > sentQuantity(l))) return [];
  const k = kindOf(was);
  const n = notedFor(unprinted, k);
  const own = paperOf(l, live, n);
  const rest = active(live).filter((x) => x !== l && kindOf(x) === k);
  return mergeReplaced(own ? [own] : [], n && !rest.length ? insteadIn(n) : []);
}

/**
 * Of the kind of the line `l` replaced, the paper `l` takes for its "Instead of". With no note, all that was sent of
 * the old line: every sent line printed. With a note, the note's paper is the kind's, shared: the kind's other lines use
 * it first by all they have, as its slip counts them (owed), then the lines before this one that replaced lines of the
 * kind. Counted for each, two changed lines told the kitchen "Instead of 2" of a kind it had 1 of on paper, and an item
 * still on the order was never made (review of 22 Dec 2026).
 */
function paperOf(l: CartLine, live: CartLine[], n: Noted | null): Replaced | null {
  const was = l.replaced;
  if (!was || !(l.quantity > sentQuantity(l))) return null;
  const k = kindOf(was);
  const q = sentQuantity(was);
  let onPaper = q;
  if (n) {
    const act = active(live);
    const i = act.indexOf(l);
    const rest = total(act.filter((x) => x !== l && kindOf(x) === k), (x) => x.quantity);
    const earlier = total(act.slice(0, Math.max(0, i)).filter((x) => x.replaced && kindOf(x.replaced) === k && x.quantity > sentQuantity(x)), (x) => sentQuantity(x.replaced!));
    onPaper = round3(Math.min(q, Math.max(0, Number(n.paper) - rest - earlier)));
  }
  return onPaper > 0 ? { line: was.id ?? was.key, kind: k, quantity: onPaper, name: was.name } : null;
}

const slipItem = (l: CartLine, quantity: number, instead: string[]): SlipItem =>
  ({ quantity, name: l.name, notes: l.notes, modifiers: lineExtras(l), ...(instead.length ? { instead } : {}) });

/** "1 Pizza (Small)" for each kind of replaced line, their quantities together. */
function insteadText(rs: Replaced[]): string[] {
  const m = new Map<string, { quantity: number; name: string }>();
  for (const r of rs) {
    const k = JSON.stringify([r.kind, r.name]);
    m.set(k, { quantity: round3((m.get(k)?.quantity ?? 0) + Number(r.quantity)), name: r.name });
  }
  return [...m.values()].map((x) => `${x.quantity} ${x.name}`);
}

/**
 * The slip item for `quantity` of a line, with what it replaced said under it, each replaced line once a slip (`told`).
 * What it replaced of its own kind is no new item: a line set back, after a save, to the size the kitchen has on paper.
 * That much is left out, and nothing prints when that is all of it (review of 22 Dec 2026).
 */
function itemFor(l: CartLine, quantity: number, instead: Replaced[], told: Set<string>): SlipItem | null {
  if (!(quantity > 0)) return null;
  const k = kindOf(l);
  const mine = instead.filter((r) => !told.has(r.line));
  mine.forEach((r) => told.add(r.line));
  const back = round3(mine.filter((r) => r.kind === k).reduce((s, r) => s + Number(r.quantity), 0));
  const q = round3(quantity - back);
  return q > 0 ? slipItem(l, q, insteadText(mine.filter((r) => r.kind !== k))) : null;
}

/**
 * How much of a noted kind the kitchen has with no slip yet: what the order has of it beyond the paper, at most what
 * the noting saves sent and what the till adds itself (its lines' quantity beyond what the kitchen has).
 */
function owed(same: CartLine[], n: Noted): number {
  const has = total(same, (x) => x.quantity);
  const own = total(same, (x) => Math.max(0, x.quantity - sentQuantity(x)));
  return round3(Math.min(Number(n.sent) + own, Math.max(0, has - Number(n.paper))));
}

/**
 * A kind of line a slip may print: how much of it the kitchen has not had, and what its lines replaced. A noted kind the
 * order has no line of left is a row too, of nothing: what its note says it replaced is still said.
 */
interface Row { line: CartLine | null; kind: string; quantity: number; instead: Replaced[] }

/** A kind's product (or deal, or open item): a replaced line nobody else says is said under a row of the same. */
function productOf(kind: string): string {
  try { const k = JSON.parse(kind) as unknown[]; return JSON.stringify([k[0], k[2], k[3]]); } catch { return kind; }
}

/**
 * The slip items for these rows, each replaced line said once (review of 22 Dec 2026). What a row replaced of its own
 * kind is the item the kitchen has on paper already (a line set back, after a save, to the size it was): that much of
 * the row is left out. What a row that prints replaced of other kinds it says under it. What only rows that print
 * nothing replaced the kitchen has on paper and the order no longer has: it takes the place of a new item of its kind,
 * else it is said under a row of the same product, or the first row. Left out, the kitchen made the old item as well.
 */
function itemsFor(rows: Row[]): SlipItem[] {
  const left = new Map(rows.map((r) => [r.kind, r.quantity]));
  const rem = new Map<string, Replaced>();
  for (const r of rows) for (const x of r.instead) {
    const y = rem.get(x.line);
    if (!y || Number(x.quantity) > y.quantity) rem.set(x.line, { ...x, quantity: Number(x.quantity) });
  }
  const take = (x: Replaced, kind: string) => {
    const t = round3(Math.min(x.quantity, left.get(kind) ?? 0));
    if (!(t > 0)) return false;
    x.quantity = round3(x.quantity - t);
    left.set(kind, round3((left.get(kind) ?? 0) - t));
    return true;
  };
  const prints = (r: Row) => !!r.line && (left.get(r.kind) ?? 0) > 0;
  for (const r of rows) for (const x of r.instead) if (x.kind === r.kind) take(rem.get(x.line)!, r.kind);
  for (let more = true; more;) {
    more = false;
    for (const x of rem.values()) {
      if (!(x.quantity > 0) || rows.some((r) => prints(r) && r.instead.some((y) => y.line === x.line))) continue;
      if (take(x, x.kind)) more = true;
    }
  }
  const out = rows.filter(prints).map((r) => ({ r, says: [] as Replaced[] }));
  for (const x of rem.values()) {
    if (!(x.quantity > 0)) continue;
    const home = out.find((o) => o.r.instead.some((y) => y.line === x.line)) ?? out.find((o) => productOf(o.r.kind) === productOf(x.kind)) ?? out[0];
    home?.says.push(x);
  }
  return out.map(({ r, says }) => slipItem(r.line!, left.get(r.kind)!, insteadText(says)));
}

/**
 * The next kitchen slip for these lines: each kind of line the kitchen has not had, and the extra on a sent line whose
 * quantity went up. For a kind in `unprinted` saves sent the kitchen more than its paper shows, so the slip prints what
 * the order has of that kind now beyond the paper, once: an item lowered since the save prints as it is now, and one
 * taken off the order, sent or not, does not print again (review of 22 Dec 2026). A line that replaced one the kitchen
 * has on paper says so (itemsFor), and makes the slip an ADD-ON SLIP.
 */
export function slipState(lines: CartLine[], unprinted?: Unprinted | null): SlipState {
  const live = active(lines);
  const rows: Row[] = [];
  for (const l of live) {
    const k = kindOf(l);
    if (rows.some((r) => r.kind === k)) continue;
    const same = live.filter((x) => kindOf(x) === k);
    const n = notedFor(unprinted, k);
    const quantity = n ? owed(same, n) : total(same, (x) => Math.max(0, x.quantity - sentQuantity(x)));
    rows.push({ line: l, kind: k, quantity, instead: mergeReplaced(insteadIn(n), ...same.map((x) => insteadOf(x, live, unprinted))) });
  }
  // A size changed after a save and its new line then taken off: the note of that size says what it replaced on paper.
  for (const k of Object.keys(unprinted ?? {})) {
    const n = notedFor(unprinted, k);
    if (n && !rows.some((r) => r.kind === k)) rows.push({ line: null, kind: k, quantity: 0, instead: insteadIn(n) });
  }
  const fresh = itemsFor(rows);
  const inKitchen = live.some((l) => l.sent || (l.replaced && sentQuantity(l.replaced) > 0));
  return { fresh, addon: inKitchen && fresh.length > 0, totalItems: total(live, (l) => l.quantity) };
}

/**
 * The kinds of line a save sent to the kitchen (the kitchen has more of them after it than before, and the till had
 * new ones to send), each with what the kitchen had of it before the save (its paper, as every earlier slip printed),
 * how much this save sent, and what its lines replaced. Nothing for a save that sent nothing (a draft). `unprinted` is
 * the order's note before the save.
 */
export function sentBySave(before: CartLine[], after: CartLine[], unprinted?: Unprinted | null): Unprinted {
  const byKind = (lines: CartLine[], f: (l: CartLine) => number) => {
    const m = new Map<string, number>();
    for (const l of active(lines)) m.set(kindOf(l), round3((m.get(kindOf(l)) ?? 0) + f(l)));
    return m;
  };
  const had = byKind(before, sentQuantity);
  const has = byKind(after, sentQuantity);
  const live = active(before);
  const out: Unprinted = {};
  const lent = new Map<string, number>();
  for (const [k, isNew] of byKind(before, (l) => Math.max(0, l.quantity - sentQuantity(l)))) {
    const more = round3((has.get(k) ?? 0) - (had.get(k) ?? 0));
    if (!(isNew > 0 && more > 0)) continue;
    const same = live.filter((l) => kindOf(l) === k);
    const instead = mergeReplaced(...same.map((l) => insteadOf(l, live, unprinted)));
    out[k] = { paper: had.get(k) ?? 0, sent: round3(Math.min(isNew, more)), ...(instead.length ? { instead } : {}) };
    // The paper of a noted kind that a replacing line's "Instead of" now takes leaves that kind's note: a line of the old
    // size added later does not count on it too (review of 22 Dec 2026).
    for (const l of same) {
      const n = l.replaced ? notedFor(unprinted, kindOf(l.replaced)) : null;
      const own = n ? paperOf(l, live, n) : null;
      if (own) lent.set(own.kind, round3((lent.get(own.kind) ?? 0) + own.quantity));
    }
  }
  for (const [k, x] of lent) out[k] = { ...(out[k] ?? { paper: had.get(k) ?? 0, sent: 0 }), lent: x };
  return out;
}

/**
 * What a reprint of `printed` leaves out of the order's note (held-slips): for each kind saves sent to the kitchen with
 * no slip, what the kitchen still has no paper for and the reprint does not hold. Printed with the reprint, the note
 * can go, so the till's next slip does not print those items again (review of 22 Dec 2026). `told`: the replaced lines
 * the reprint said already.
 */
export function notedBeyond(lines: CartLine[], unprinted: Unprinted | null | undefined, printed: CartLine[], told: Set<string> = new Set()): SlipItem[] {
  if (!unprinted) return [];
  const live = active(lines);
  const out: SlipItem[] = [];
  for (const k of Object.keys(unprinted)) {
    const n = notedFor(unprinted, k);
    const same = live.filter((l) => kindOf(l) === k);
    if (!n || !same.length) continue;
    const covered = total(active(printed).filter((l) => kindOf(l) === k), (l) => l.quantity);
    const item = itemFor(same[0], round3(owed(same, n) - covered), insteadIn(n), told);
    if (item) out.push(item);
  }
  return out;
}

/**
 * A slip printed again from Orders: the lines printed again, each kind with what it replaced on the order's note (the
 * slip that failed said it, so this one says it now), then what saves sent the kitchen with no slip beyond them
 * (notedBeyond). Cleared after it, the note's "Instead of" was never printed, and the kitchen made the old item as well
 * as the new (review of 22 Dec 2026).
 */
export function reprintSlip(lines: CartLine[], unprinted: Unprinted | null | undefined, printed: CartLine[]): SlipItem[] {
  const told = new Set<string>();
  const again = active(printed).flatMap((l) => itemFor(l, l.quantity, insteadIn(notedFor(unprinted, kindOf(l))), told) ?? []);
  return [...again, ...notedBeyond(lines, unprinted, printed, told)];
}

/**
 * The note after a line changed kind in place (its notes edited, which the server changes on a sent line without
 * sending it again): the line's share the kitchen has with no slip moves with it, and its share on paper too. Left
 * under the old kind, the item never printed, or printed twice (review of 22 Dec 2026). `lines` are the order's lines
 * before the edit, `before` among them.
 */
export function movedLine(unprinted: Unprinted, lines: CartLine[], before: CartLine, after: CartLine): Unprinted {
  const from = kindOf(before);
  const to = kindOf(after);
  const a = notedFor(unprinted, from);
  const b = notedFor(unprinted, to);
  if (from === to || (!a && !b)) return unprinted;
  const live = active(lines);
  const mine = sentQuantity(before);
  // Of the old kind, what the kitchen has with no paper: the sent lines beyond the paper, at most what the saves sent.
  const sentFrom = total(live.filter((l) => kindOf(l) === from), sentQuantity);
  const loose = a ? Math.min(Number(a.sent), Math.max(0, sentFrom - Number(a.paper))) : 0;
  const unpapered = round3(Math.min(mine, loose));
  const papered = round3(mine - unpapered);
  const out: Unprinted = { ...unprinted };
  if (a) {
    const sent = round3(Number(a.sent) - unpapered);
    if (sent > 0) out[from] = { ...a, paper: round3(Math.max(0, Number(a.paper) - papered)), sent };
    else delete out[from];
  }
  // What the line replaced on paper goes with its unprinted share, or no slip said it (a slip says each once).
  const carried = a && unpapered > 0 ? insteadIn(a) : [];
  const withInstead = (rs: Replaced[]) => (rs.length ? { instead: rs } : {});
  if (b) out[to] = { ...b, paper: round3(Number(b.paper) + papered), sent: round3(Number(b.sent) + unpapered), ...withInstead(mergeReplaced(insteadIn(b), carried)) };
  else if (unpapered > 0) {
    const others = total(live.filter((l) => l.key !== before.key && kindOf(l) === to), sentQuantity);
    out[to] = { paper: round3(others + papered), sent: unpapered, ...withInstead(carried) };
  }
  return out;
}

/**
 * The lines as the till stores an order in this status. Once an order is placed its slip has printed, so each line
 * counts as sent, all of its quantity, from now if it had no time yet: an order placed offline and opened again for
 * more items then prints an add-on slip with only those, not the whole order as a new ORDER SLIP (review 3.0).
 */
export function kitchenLines(lines: CartLine[], status: string, at: string): CartLine[] {
  if (BEFORE_KITCHEN.includes(status)) return lines;
  return lines.map((l) => (l.status === "cancelled" ? l : { ...l, sent: true, sent_at: l.sent_at ?? at, sent_quantity: l.quantity }));
}
