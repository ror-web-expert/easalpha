import { describe, expect, it } from "vitest";
import type { Customer } from "@/lib/types";
import { toCachedCustomer } from "@/lib/offline-customers";
import { accountSummary, readRecentCustomers, rememberRecentCustomer, toCartCustomer, withSavedAccount, type RecentCustomer } from "./pos-customers";

// 29 Dec 2026 review (ledger-screens-1): a customer picked from "Recent on this till" went on the order with the
// balance of an earlier pick and with no credit limit, so the till showed a wrong "owes" figure and the offline
// credit-limit check (docs/FLOWS.md 7.3) never fired.

function memoryStorage() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } };
}

const customer = (over: Partial<Customer> = {}): Customer => ({
  id: "c1", khata_no: "12", name: "Sadia Akhtar", phone: "+923001112233", email: null, company: null, group_id: null, source: "in_store", status: "active", is_walk_in: false,
  credit_limit_minor: 500_000, balance_minor: 0, loyalty_points: 0, birthday: null, whatsapp_opt_in: false, orders_count: 4, net_spent_minor: 0,
  last_order_at: null, notes: null, archived_at: null, created_at: "2026-10-01T00:00:00Z", ...over,
});

describe("the recent list keeps the credit limit", () => {
  it("stores a limit, a limit of zero and no limit as they are", () => {
    const storage = memoryStorage();
    rememberRecentCustomer(customer({ id: "a", credit_limit_minor: 500_000 }), storage);
    rememberRecentCustomer(customer({ id: "b", credit_limit_minor: 0 }), storage);
    rememberRecentCustomer(customer({ id: "c", credit_limit_minor: null }), storage);
    const byId = Object.fromEntries(readRecentCustomers(storage).map((r) => [r.id, r]));
    expect(byId.a.credit_limit_minor).toBe(500_000);
    expect(byId.b.credit_limit_minor).toBe(0);
    expect(byId.c.credit_limit_minor).toBeNull();
  });

  it("leaves the limit unknown for a row stored before the list kept it, never reading it as no limit", () => {
    const storage = memoryStorage();
    const old = { id: "c1", name: "Sadia Akhtar", phone: null, khata_no: "12", room: null, member_no: null, balance_minor: 490_000, orders_count: 4, last_order_at: null, status: "active" } as RecentCustomer;
    const [row] = rememberRecentCustomer(old, storage);
    expect(row.credit_limit_minor).toBeUndefined();
    expect(readRecentCustomers(storage)[0].credit_limit_minor).toBeUndefined();
    const account = accountSummary(toCartCustomer(row as Customer), 200_000);
    expect(account.limitText).toBeNull();
    expect(account.over).toBe(false);
  });
});

describe("a recent row takes the till's saved copy of the customer", () => {
  const stale = { id: "c1", name: "Sadia Akhtar", phone: "+923001112233", khata_no: "12", room: null, member_no: null, balance_minor: 0, orders_count: 4, last_order_at: null, status: "active" } as RecentCustomer;

  it("carries the saved balance and limit, so a sale over the limit is caught offline", () => {
    const saved = toCachedCustomer(customer({ balance_minor: 490_000, credit_limit_minor: 500_000, orders_count: 24 }));
    const row = withSavedAccount(stale, saved);
    expect(row).toMatchObject({ id: "c1", balance_minor: 490_000, credit_limit_minor: 500_000, orders_count: 24 });
    const account = accountSummary(toCartCustomer(row as Customer), 200_000);
    expect(account.owes).toBe("owes Rs 4,900");
    expect(account.limitText).toBe("limit Rs 5,000");
    expect(account.over).toBe(true);
    // As it was: the stored row alone says nothing is owed and knows no limit.
    expect(accountSummary(toCartCustomer(stale as Customer), 200_000)).toMatchObject({ owes: "owes nothing", limitText: null, over: false });
  });

  it("knows a customer who may not buy on khata at all", () => {
    const row = withSavedAccount(stale, toCachedCustomer(customer({ credit_limit_minor: 0 })));
    expect(accountSummary(toCartCustomer(row as Customer), 20_000)).toMatchObject({ limitText: "khata not allowed", over: true });
  });

  it("stays as stored when the till has no saved copy of that customer", () => {
    expect(withSavedAccount(stale, undefined)).toBe(stale);
  });
});
