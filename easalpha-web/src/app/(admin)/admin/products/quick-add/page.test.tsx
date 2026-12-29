import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api, type RequestOptions } from "@/lib/api";
import type { Product, QuickAddItem } from "@/lib/types";
import QuickAddPage from "@/app/(admin)/admin/products/quick-add/page";

// 29 Dec 2026 review (recipes-analysis-screens-6): after Save the page dropped its pinned list and took it again from
// the query, which still held the list from before the edit. With Roti and Water saved, adding Cola and pressing Save
// showed Roti and Water with "unsaved changes"; a second Save then removed Cola from the till. The pinned list now
// comes from what the PUT answered.
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));

const product = (id: string, name: string): Product => ({ id, name, base_price_minor: 5_000, image_key: null, active: true, variants: [] } as unknown as Product);
const products = [product("p1", "Roti"), product("p2", "Water"), product("p3", "Cola")];
const item = (p: Product, position: number): QuickAddItem => ({ id: `q-${p.id}`, product_id: p.id, variant_id: null, position, name: p.name, variant_name: null, price_minor: p.base_price_minor, image_key: null, active: true });

let server: QuickAddItem[];
let puts: string[][];
let gate: Promise<void> | null;
let lists: number;
let qc: QueryClient;

beforeEach(() => {
  server = [item(products[0], 0), item(products[1], 1)];
  puts = [];
  gate = null;
  lists = 0;
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation((async (path: string, opts?: RequestOptions) => {
    if (path === "/products") return { data: products, next_cursor: null };
    if (path !== "/quick_add_items") throw new Error(`unexpected ${path}`);
    if (opts?.method === "PUT") {
      const ids = (opts.body as { items: { product_id: string }[] }).items.map((i) => i.product_id);
      puts.push(ids);
      server = ids.map((id, i) => item(products.find((p) => p.id === id)!, i));
      return { data: server };
    }
    lists += 1;
    const answer = { data: server };
    if (gate) await gate;
    return answer;
  }) as typeof api);
});
afterEach(cleanup);

/** The names in the Pinned list card, in order. */
const pinned = () => {
  const card = screen.getByText("Pinned list").closest("div[class*='rounded']")!.parentElement as HTMLElement;
  return within(card).queryAllByLabelText("Remove from Quick Add").map((b) => b.parentElement!.querySelector(".font-medium")!.textContent);
};
const save = () => screen.getByRole("button", { name: "Save" });

describe("Quick Add Menu, the saved list", () => {
  it("keeps the saved list on screen while it is refetched and has nothing left to save when it lands", async () => {
    render(<QueryClientProvider client={qc}><QuickAddPage /></QueryClientProvider>);
    await waitFor(() => expect(pinned()).toEqual(["Roti", "Water"]));
    fireEvent.click(await screen.findByRole("button", { name: /Cola/ }));
    expect(pinned()).toEqual(["Roti", "Water", "Cola"]);
    expect(screen.getByText("unsaved changes")).toBeInTheDocument();

    let open!: () => void;
    gate = new Promise<void>((r) => { open = r; });
    fireEvent.click(save());
    await waitFor(() => expect(puts).toEqual([["p1", "p2", "p3"]]));
    await waitFor(() => expect(lists).toBe(2)); // the list is being refetched
    await waitFor(() => expect(screen.getByText("pinned on the till")).toBeInTheDocument());
    expect(pinned()).toEqual(["Roti", "Water", "Cola"]); // it fell back to Roti, Water here

    open();
    await waitFor(() => expect(qc.isFetching()).toBe(0));
    expect(pinned()).toEqual(["Roti", "Water", "Cola"]);
    expect(screen.getByText("pinned on the till")).toBeInTheDocument(); // it read "unsaved changes", and Save sent Roti, Water
    expect(save()).toBeDisabled();
    expect(puts).toHaveLength(1);
  });

  it("takes the list saved elsewhere on Refresh instead of calling the old one unsaved changes", async () => {
    render(<QueryClientProvider client={qc}><QuickAddPage /></QueryClientProvider>);
    await waitFor(() => expect(pinned()).toEqual(["Roti", "Water"]));
    server = [...server, item(products[2], 2)]; // Cola pinned from another browser
    let open!: () => void;
    gate = new Promise<void>((r) => { open = r; });
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(lists).toBe(2));
    open();
    await waitFor(() => expect(pinned()).toEqual(["Roti", "Water", "Cola"]));
    expect(screen.getByText("pinned on the till")).toBeInTheDocument();
    expect(save()).toBeDisabled();
  });
});
