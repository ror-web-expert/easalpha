import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api, type RequestOptions } from "@/lib/api";
import type { Product } from "@/lib/types";
import { bySavedOrder } from "@/components/admin/catalog-helpers";

// 29 Dec 2026 review (recipes-analysis-screens-9): GET /products comes newest first (the paginator re-sorts it), and
// Arrange mode showed it as it came. So the screen opened in the reverse of the till's order, a drop was saved but the
// list snapped back to creation order, and the next drop sent creation order with one move: it undid the first. The
// list is now sorted by the saved order (sort_order, then name, as the till shows it) and keeps a dropped order on
// screen until the saved list has come back.
vi.mock("next/navigation", () => ({ usePathname: () => "/admin", useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams(), useParams: () => ({}) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));
// The drag itself is dnd-kit's; the list here hands its rows and its onReorder to the test, which drops by calling it.
const sortable = vi.hoisted(() => ({ items: [] as { id: string; name: string }[], onReorder: (() => {}) as (items: unknown[]) => void, disabled: false as boolean | undefined }));
vi.mock("@/components/admin/catalog-sortable", () => ({
  DragHandle: () => null,
  SortableRow: (props: { handle: unknown } & React.HTMLAttributes<HTMLTableRowElement>) => <tr data-testid="arrange-row" className={props.className}>{props.children}</tr>,
  SortableList: ({ items, onReorder, disabled, children }: { items: { id: string; name: string }[]; onReorder: (items: unknown[]) => void; disabled?: boolean; children: (item: unknown, index: number, handle: unknown) => React.ReactNode }) => {
    Object.assign(sortable, { items, onReorder, disabled });
    return <>{items.map((it, i) => children(it, i, { ref: () => {}, style: {}, handleProps: {}, dragging: false }))}</>;
  },
}));

import CatalogPage from "@/app/(admin)/admin/products/catalog/page";

const product = (id: string, name: string, sort_order: number, created: number): Product & { created: number } =>
  ({ id, name, category_id: "c1", base_price_minor: 50_000, active: true, show_online: true, archived_at: null, image_key: null, variants: [], sort_order, created } as unknown as Product & { created: number });

describe("bySavedOrder", () => {
  it("sorts by sort_order, then by name, and leaves the list it was given alone", () => {
    const newestFirst = [product("4", "Fish", 3, 4), product("3", "Chicken", 2, 3), product("2", "Beef", 1, 2), product("1", "Zinger", 0, 1)];
    expect(bySavedOrder(newestFirst).map((p) => p.name)).toEqual(["Zinger", "Beef", "Chicken", "Fish"]);
    expect(newestFirst.map((p) => p.name)).toEqual(["Fish", "Chicken", "Beef", "Zinger"]);
    // An imported menu has every product at 0: Arrange lists them by name. (The till has no rule for a tie; the
    // first drop here gives every product its own place, and the till follows from then on.)
    expect(bySavedOrder([product("1", "Zinger", 0, 1), product("2", "Beef", 0, 2), product("3", "Chicken", 0, 3)]).map((p) => p.name)).toEqual(["Beef", "Chicken", "Zinger"]);
  });
});

/** The server: four burgers created in this order, each new one at the end, listed newest first as GET /products sends them. */
let saved: (Product & { created: number })[];
let reorders: string[][];
let gate: Promise<void> | null;
let lists: number;
let qc: QueryClient;

beforeEach(() => {
  saved = [product("1", "Zinger", 0, 1), product("2", "Beef", 1, 2), product("3", "Chicken", 2, 3), product("4", "Fish", 3, 4)];
  reorders = [];
  gate = null;
  lists = 0;
  localStorage.clear();
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation((async (path: string, opts?: RequestOptions) => {
    if (path === "/categories") return { data: [{ id: "c1", name: "Burgers", product_count: 4, menu_id: "m1", archived_at: null }] };
    if (path === "/products/reorder") {
      const ids = (opts?.body as { ids: string[] }).ids;
      reorders.push(ids);
      saved = saved.map((p) => ({ ...p, sort_order: ids.indexOf(p.id) }));
      return undefined;
    }
    if (path === "/products" && opts?.query?.category_id === "c1" && opts.query.limit === 200) {
      lists += 1;
      const answer = { data: [...saved].sort((a, b) => b.created - a.created), next_cursor: null };
      if (gate) await gate;
      return answer;
    }
    return { data: [], next_cursor: null };
  }) as typeof api);
});
afterEach(cleanup);

const shown = () => screen.queryAllByTestId("arrange-row").map((r) => r.querySelector(".font-medium")!.textContent);
const tillOrder = () => [...saved].sort((a, b) => a.sort_order - b.sort_order).map((p) => p.name);
const drop = (names: string[]) => act(() => { sortable.onReorder(names.map((n) => sortable.items.find((p) => p.name === n)!)); });

async function openArrange() {
  render(<QueryClientProvider client={qc}><CatalogPage /></QueryClientProvider>);
  fireEvent.click(await screen.findByRole("tab", { name: /Burgers/ }));
  fireEvent.click(screen.getByRole("button", { name: /Arrange/ }));
  await waitFor(() => expect(shown()).toHaveLength(4));
}

describe("Product Catalog, Arrange mode", () => {
  it("opens in the saved order the till shows, not newest first", async () => {
    await openArrange();
    expect(shown()).toEqual(["Zinger", "Beef", "Chicken", "Fish"]);
    expect(shown()).toEqual(tillOrder());
  });

  it("keeps the first move when a second one is saved", async () => {
    await openArrange();
    drop(["Fish", "Zinger", "Beef", "Chicken"]); // Fish to the top
    await waitFor(() => expect(reorders).toHaveLength(1));
    await waitFor(() => expect(qc.isFetching()).toBe(0));
    expect(shown()).toEqual(["Fish", "Zinger", "Beef", "Chicken"]);
    expect(tillOrder()).toEqual(["Fish", "Zinger", "Beef", "Chicken"]);

    drop(["Fish", "Chicken", "Zinger", "Beef"]); // Chicken up to second place, in the list the screen shows
    await waitFor(() => expect(reorders).toHaveLength(2));
    await waitFor(() => expect(qc.isFetching()).toBe(0));
    expect(reorders[1]).toEqual(["4", "3", "1", "2"]);
    expect(shown()).toEqual(["Fish", "Chicken", "Zinger", "Beef"]);
    expect(tillOrder()).toEqual(["Fish", "Chicken", "Zinger", "Beef"]); // Fish was sent back down here
  });

  it("shows the dropped order while the saved list is on its way back", async () => {
    await openArrange();
    let open!: () => void;
    gate = new Promise<void>((r) => { open = r; });
    drop(["Fish", "Zinger", "Beef", "Chicken"]);
    await waitFor(() => expect(reorders).toHaveLength(1));
    await waitFor(() => { expect(lists).toBe(2); expect(sortable.disabled).toBe(false); }); // saved; the refetch is held back
    expect(shown()).toEqual(["Fish", "Zinger", "Beef", "Chicken"]); // a drag started now must start from this order
    open();
    await waitFor(() => expect(qc.isFetching()).toBe(0));
    expect(shown()).toEqual(["Fish", "Zinger", "Beef", "Chicken"]);
  });
});
