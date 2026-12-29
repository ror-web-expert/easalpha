import { beforeEach, describe, expect, it, vi } from "vitest";

// 29 Dec 2026 review and check (sync-offline-till-5): before that day the change feed left out a modifier group whose
// modifiers changed, and a till paired earlier has its cursor past the change, so the feed will never send it. Every
// paired till therefore reads the whole catalogue once (pullChanges, CATALOG_WHOLE), and goes on with the feed from
// where it was. The till's key-value store is in memory and the API is recorded.
const h = vi.hoisted(() => ({
  kv: new Map<string, unknown>(),
  /** Every request: [path, since]. */
  calls: [] as [string, string | undefined][],
  /** A test sets this to make GET /catalog fail once (no connection in the middle of the pull). */
  failCatalog: false,
  group: (price: number) => ({ id: "g-spice", name: "Spice", modifiers: [{ id: "m-hot", name: "Extra hot", price_minor: price }] }),
}));
const FEED_CURSOR = "2026-12-29T09:00:00.000000Z";
const CATALOG_STAMP = "2026-12-29T09:00:00.400000Z"; // the whole read is a moment later than the feed's answer

vi.mock("@/lib/db", () => ({
  db: { queue: { toArray: async () => [], count: async () => 0 }, attention: { toArray: async () => [], count: async () => 0 } },
  kvGet: async (key: string) => h.kv.get(key),
  kvSet: async (key: string, value: unknown) => void h.kv.set(key, value),
}));
vi.mock("@/store/customers", () => ({ useCustomerStore: { getState: () => ({ download: async () => undefined, apply: async () => undefined, downloadIfStale: async () => undefined }) } }));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    api: async (path: string, opts: { query?: { since?: string } } = {}) => {
      h.calls.push([path, opts.query?.since]);
      // The feed has nothing to say about the group: it changed before this till's cursor.
      if (path === "/sync/changes") return { cursor: FEED_CURSOR, staff: [] };
      if (path === "/catalog") {
        if (h.failCatalog) { h.failCatalog = false; throw new actual.ApiError("network", "Cannot reach the server", 0); }
        return { ...catalog(6_000), generated_at: CATALOG_STAMP }; // Rs 60 on the server
      }
      return { data: [] };
    },
  };
});

import { pullChanges } from "./sync";
import { useCatalogStore } from "@/store/catalog";
import type { Catalog } from "@/lib/types";

/** The catalogue with "Extra hot" at the given price. */
function catalog(price: number): Catalog {
  return { business: { name: "Test Cafe", settings: {} }, branch: { id: "b-1" }, menus: [], categories: [], products: [], modifier_groups: [h.group(price)], deals: [], promotions: [], tax_rates: [], stations: [] } as unknown as Catalog;
}
const hotPrice = () => (useCatalogStore.getState().catalog?.modifier_groups[0] as unknown as { modifiers: { price_minor: number }[] }).modifiers[0].price_minor;
const paths = () => h.calls.map(([path]) => path);
const wholeReads = () => paths().filter((p) => p === "/catalog").length;

beforeEach(() => {
  h.kv.clear(); h.calls.length = 0; h.failCatalog = false;
  // A till paired in November: "Extra hot" still at Rs 20, its cursor past the day the owner made it Rs 60.
  useCatalogStore.setState({ catalog: catalog(2_000), paymentMethods: [], tables: [], cursor: "2026-12-20T00:00:00.000000Z", loaded: true });
});

describe("pullChanges: the one-time read of the whole catalogue (sync-offline-till-5)", () => {
  it("reads the whole catalogue once on the first pull after the update, keeps the feed's cursor and remembers it did", async () => {
    await pullChanges();
    expect(h.calls[0]).toEqual(["/sync/changes", "2026-12-20T00:00:00.000000Z"]);
    expect(wholeReads()).toBe(1);
    expect(hotPrice()).toBe(6_000);
    // The feed goes on from its own cursor, not from the whole read's later stamp.
    expect(useCatalogStore.getState().cursor).toBe(FEED_CURSOR);
    expect(h.kv.get("sync_cursor")).toBe(FEED_CURSOR);
    expect(h.kv.get("catalog_read_whole")).toBe(1);

    h.calls.length = 0;
    await pullChanges();
    expect(h.calls).toEqual([["/sync/changes", FEED_CURSOR]]);
  });

  it("does not read it again on a till that already has", async () => {
    h.kv.set("catalog_read_whole", 1);
    await pullChanges();
    expect(paths()).toEqual(["/sync/changes"]);
    expect(hotPrice()).toBe(2_000); // nothing in the feed, nothing changed
  });

  it("tries again on the next pull when the whole read failed", async () => {
    h.failCatalog = true;
    await pullChanges();
    expect(h.kv.get("catalog_read_whole")).toBeUndefined();
    expect(hotPrice()).toBe(2_000);
    await pullChanges();
    expect(wholeReads()).toBe(2);
    expect(hotPrice()).toBe(6_000);
    expect(h.kv.get("catalog_read_whole")).toBe(1);
  });

  it("counts a till's very first download as the whole read", async () => {
    useCatalogStore.setState({ catalog: null, cursor: null });
    await pullChanges();
    expect(paths()).not.toContain("/sync/changes");
    expect(wholeReads()).toBe(1);
    expect(h.kv.get("catalog_read_whole")).toBe(1);
    h.calls.length = 0;
    await pullChanges();
    expect(paths()).toEqual(["/sync/changes"]);
  });
});
