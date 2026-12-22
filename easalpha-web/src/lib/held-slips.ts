// The kinds of line saves sent to the kitchen with no slip printed for them, by order (order-slip.ts, Unprinted): what
// the kitchen has of each on paper and how much the saves sent. Kept in this browser's storage, not on the till page:
// the lock screen, Home or Orders, or opening another order in between lost it, and the kitchen got no slip for those
// items (review of 22 Dec 2026). Each till keeps its own, as each prints its own slips; a slip prints no more than the
// till's own saves sent, so another till's rounds, printed there, are not printed again. The order's next slip on
// this till prints what the note holds and, once it has printed, clears it; a note left two days is dropped.
import { insteadIn, mergeReplaced, movedLine, notedFor, type Unprinted } from "@/lib/order-slip";
import type { CartLine } from "@/lib/pricing";

const KEY = "easalpha.till.unprinted";
const KEEP_MS = 2 * 24 * 60 * 60 * 1000;
type Notes = Record<string, { at: string; kinds: Unprinted }>;

function read(): Notes {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Notes) : {};
  } catch { return {}; }
}

function write(notes: Notes): void {
  try {
    if (Object.keys(notes).length) localStorage.setItem(KEY, JSON.stringify(notes));
    else localStorage.removeItem(KEY);
  } catch { /* storage full or blocked: the slip falls back to what the server says the kitchen has */ }
}

/** Only the entries a slip can use (a note from an older till build is left out). */
function usable(kinds: unknown): Unprinted | null {
  if (!kinds || typeof kinds !== "object" || Array.isArray(kinds)) return null;
  const out: Unprinted = {};
  for (const k of Object.keys(kinds)) { const n = notedFor(kinds as Unprinted, k); if (n) out[k] = n; }
  return Object.keys(out).length ? out : null;
}

function save(notes: Notes, orderId: string, kinds: Unprinted, now = Date.now()): void {
  if (Object.keys(kinds).length) notes[orderId] = { at: new Date(now).toISOString(), kinds };
  else delete notes[orderId];
  write(notes);
}

/** What saves of this order sent to the kitchen with no slip on this till yet, by kind of line; or null. */
export function unprintedFor(orderId: string): Unprinted | null {
  return usable(read()[orderId]?.kinds);
}

/**
 * Adds what a save of this order sent to the kitchen (sentBySave) to its note. A kind already noted keeps its paper (no
 * slip printed since, so the kitchen's paper is what it was at the first of those saves) and adds what this save sent.
 */
export function noteUnprinted(orderId: string, sent: Unprinted, now = Date.now()): void {
  if (!Object.keys(sent).length) return;
  const notes = read();
  for (const [id, n] of Object.entries(notes)) if (!(now - Date.parse(n?.at) < KEEP_MS)) delete notes[id];
  const kinds: Unprinted = { ...(usable(notes[orderId]?.kinds) ?? {}) };
  const round3 = (x: number) => Math.round(x * 1000) / 1000;
  for (const [k, n] of Object.entries(sent)) {
    const had = notedFor(kinds, k);
    // Paper a replacing line's "Instead of" took (sentBySave's lent) is no longer this kind's: its later lines print.
    const lent = Math.max(0, Number(n.lent) || 0);
    if (!had && !(Number(n.sent) > 0)) continue;
    const instead = mergeReplaced(insteadIn(had), insteadIn(n));
    kinds[k] = { paper: round3(Math.max(0, Number(had ? had.paper : n.paper) - lent)), sent: round3(Number(had?.sent ?? 0) + Number(n.sent)), ...(instead.length ? { instead } : {}) };
  }
  save(notes, orderId, kinds, now);
}

/**
 * A slip printed what the note held when `printed` was read from it: those entries go. An entry a save changed since
 * (more sent after the slip was worked out) stays for the next slip. Kept as it was when the print failed.
 */
export function dropUnprinted(orderId: string, printed: Unprinted | null): void {
  if (!printed) return;
  const notes = read();
  const kinds = usable(notes[orderId]?.kinds);
  if (!kinds) return;
  for (const [k, n] of Object.entries(printed)) if (JSON.stringify(kinds[k]) === JSON.stringify(n)) delete kinds[k];
  save(notes, orderId, kinds);
}

/** The order's whole slip has printed again (from Orders or the receipt): its note goes. */
export function clearUnprinted(orderId: string): void {
  const notes = read();
  if (!notes[orderId]) return;
  delete notes[orderId];
  write(notes);
}

/** A line of the order changed kind in place (its notes edited): its share of the note moves with it (movedLine). */
export function moveUnprinted(orderId: string, lines: CartLine[], before: CartLine, after: CartLine): void {
  const notes = read();
  const kinds = usable(notes[orderId]?.kinds);
  if (!kinds) return;
  const next = movedLine(kinds, lines, before, after);
  if (next !== kinds) save(notes, orderId, next);
}
