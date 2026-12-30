// The till's customer search helpers (pure, tested in pos-customers.test.ts).
import type { Customer } from "@/lib/types";
import type { CartCustomer } from "@/store/cart";
import type { CachedCustomer } from "@/lib/offline-customers";
import { formatMoney } from "@/lib/money";

/** Search once the cashier has typed two letters, or any digit (a khata or roll number can be one digit). */
export function searchReady(term: string): boolean {
  const t = term.trim();
  return t.length >= 2 || /\d/.test(t);
}

/** What the New customer form starts with: a typed number becomes the phone, typed words the name. */
export function newCustomerPrefill(query: string): { name: string; phone: string } {
  const q = query.trim();
  if (/^[+\d\s-]+$/.test(q) && /\d{4,}/.test(q.replace(/\D/g, ""))) return { name: "", phone: q };
  return { name: q, phone: "+92" };
}

/** The customer as the cart keeps it. */
export function toCartCustomer(c: Pick<Customer, "id" | "name" | "phone" | "balance_minor" | "credit_limit_minor"> & Partial<Pick<Customer, "last_order_at" | "is_walk_in">>): CartCustomer {
  return { id: c.id, name: c.name, phone: c.phone, balance_minor: c.balance_minor, credit_limit_minor: c.credit_limit_minor, last_order_at: c.last_order_at ?? null, is_walk_in: c.is_walk_in ?? false };
}

/** "Old name: Ali Ahmed", or both when there were two; null when the name never changed. */
export function oldNameText(c: { old_names?: readonly { name: string }[] | null }): string | null {
  const names = (c.old_names ?? []).map((o) => o.name).filter(Boolean);
  return names.length ? `Old name: ${names.join(", ")}` : null;
}

/** "Khata 12 · Roll R-12 · Room C-7 · 0300 1112233", leaving out what is missing. */
export function customerDetails(c: Pick<Customer, "khata_no" | "member_no" | "room" | "phone" | "guardian_phone"> & Pick<Partial<Customer>, "old_names">): string {
  return [
    oldNameText(c),
    c.khata_no ? `Khata ${c.khata_no}` : null,
    c.member_no ? `Roll ${c.member_no}` : null,
    c.room ? `Room ${c.room}` : null,
    c.phone ? c.phone : c.guardian_phone ? `Guardian ${c.guardian_phone}` : null,
  ].filter(Boolean).join(" · ");
}

/**
 * The account line on the payment screen: what they owe now, their limit, and what this sale leaves them owing. A
 * customer that came with a saved order carries no account figures: a missing balance or limit is unknown (null
 * here), never "owes nothing" or "no limit", and no over-limit warning is given without both.
 */
export function accountSummary(c: { balance_minor?: number; credit_limit_minor?: number | null }, saleMinor: number, currency?: string) {
  const balance = c.balance_minor;
  const limit = c.credit_limit_minor; // null: no limit; undefined: not known
  const after = balance === undefined ? null : balance + Math.max(0, saleMinor);
  const owes = balance === undefined ? null : balance > 0 ? `owes ${formatMoney(balance, currency)}` : balance < 0 ? `${formatMoney(-balance, currency)} in advance` : "owes nothing";
  const limitText = limit === undefined ? null : limit === null ? "no limit" : limit === 0 ? "khata not allowed" : `limit ${formatMoney(limit, currency)}`;
  const over = after !== null && limit != null && after > limit;
  return { owes, limitText, after, afterText: after === null ? null : `${after < 0 ? `${formatMoney(-after, currency)} in advance` : formatMoney(after, currency)} after this sale`, over,
    overText: over ? (limit === 0 ? "Khata is not allowed for this customer. The till will refuse it." : `This passes the limit of ${formatMoney(limit as number, currency)} by ${formatMoney((after as number) - (limit as number), currency)}. The till will refuse it.`) : null };
}

// ---- Recent customers on this till ----
// The customer dialog opens on the last eight people picked at this till, so a regular is one tap away before anything
// is typed. Kept in localStorage, newest first; the server is never asked.
const RECENT_KEY = "easalpha.pos.recent_customers";
export const RECENT_LIMIT = 8;
// credit_limit_minor: null is no limit; missing (a row stored before the list kept it) is not known, never "no limit".
export type RecentCustomer = Pick<Customer, "id" | "name" | "phone" | "khata_no" | "room" | "member_no" | "balance_minor" | "orders_count" | "last_order_at" | "status"> & Pick<Partial<Customer>, "old_names"> & { credit_limit_minor?: number | null };

export function readRecentCustomers(storage: Pick<Storage, "getItem"> | null = typeof localStorage === "undefined" ? null : localStorage): RecentCustomer[] {
  try {
    const raw = storage?.getItem(RECENT_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? list.filter((c): c is RecentCustomer => !!c && typeof c === "object" && typeof (c as RecentCustomer).id === "string" && typeof (c as RecentCustomer).name === "string").slice(0, RECENT_LIMIT) : [];
  } catch { return []; }
}

/** Forgets the list (unpair, clear till data), so the next pairing or business starts with no one's customers. */
export function clearRecentCustomers(storage: Pick<Storage, "removeItem"> | null = typeof localStorage === "undefined" ? null : localStorage) {
  try { storage?.removeItem(RECENT_KEY); } catch {}
}

/** Puts the customer at the top of the recent list (dropping an older entry for the same person) and returns the new list. */
export function rememberRecentCustomer(c: Customer | RecentCustomer, storage: Pick<Storage, "getItem" | "setItem"> | null = typeof localStorage === "undefined" ? null : localStorage): RecentCustomer[] {
  const entry: RecentCustomer = { id: c.id, name: c.name, phone: c.phone ?? null, khata_no: c.khata_no ?? null, room: c.room ?? null, member_no: c.member_no ?? null, old_names: c.old_names ?? [], balance_minor: c.balance_minor ?? 0, orders_count: c.orders_count ?? 0, last_order_at: c.last_order_at ?? null, status: c.status ?? "active",
    // The limit goes with the balance (29 Dec 2026 review: without it the offline over-limit check never fired for a recent pick).
    ...(c.credit_limit_minor === undefined ? {} : { credit_limit_minor: c.credit_limit_minor }) };
  const next = [entry, ...readRecentCustomers(storage).filter((r) => r.id !== c.id)].slice(0, RECENT_LIMIT);
  try { storage?.setItem(RECENT_KEY, JSON.stringify(next)); } catch {}
  return next;
}

/**
 * A recent row as the till shows and uses it. The list's own copy is only as new as the last pick (29 Dec 2026 review:
 * a regular picked from it went on the order with the balance of weeks ago and no limit), so what the customer owes,
 * the limit and the rest come from the till's saved copy of the customer (offline-customers.ts), which the sync keeps
 * current and an offline sale or payment adds to. With no saved copy the row stays as stored.
 */
export function withSavedAccount<T extends RecentCustomer>(row: T, saved: CachedCustomer | undefined): T | (T & CachedCustomer) {
  return saved ? { ...row, ...saved } : row;
}
