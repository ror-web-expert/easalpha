import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api, type RequestOptions } from "@/lib/api";
import type { OrderTypeConsumable, OrderTypeConsumableInput } from "@/lib/types";
import { ConsumablesTab } from "@/components/admin/catalog-consumables";

// 29 Dec 2026 review (recipes-analysis-screens-6): after a save the tab dropped its rows and took them again from the
// query, which still held the list from before the edit (the refetch had only started). The screen fell back to the
// old list, and once the refetch landed Save turned active again with that old list: a second Save wrote it over the
// one just saved. The rows now come from what the PUT answered.
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));

const pcs = { id: "pcs", code: "pcs", name: "Piece", kind: "count", factor_to_base: "1.0", is_base: true, archived_at: null };
const box = { id: "i1", name: "Box", base_unit: pcs, purchase_unit: null, avg_cost_minor_per_base: "1500.0" };
const row = (over: Partial<OrderTypeConsumable>): OrderTypeConsumable => ({ id: "c1", product_id: "p1", variant_id: null, variant_name: null, order_type: "delivery", stock_item_id: "i1", item_name: "Box", quantity: "1.0", unit_id: "pcs", unit_code: "pcs", ...over });

/** What the server holds, the PUT bodies it was sent, and a gate that holds back the list refetched after a save. */
let server: OrderTypeConsumable[];
let puts: OrderTypeConsumableInput[][];
let gate: Promise<void> | null;
let lists: number;

let qc: QueryClient;
beforeEach(() => {
  server = [row({})];
  puts = [];
  gate = null;
  lists = 0;
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation((async (path: string, opts?: RequestOptions) => {
    if (path === "/units") return { data: [pcs] };
    if (path === "/stock_items/i1") return box;
    if (path !== "/products/p1/consumables") throw new Error(`unexpected ${path}`);
    if (opts?.method === "PUT") {
      const rows = (opts.body as { rows: OrderTypeConsumableInput[] }).rows;
      puts.push(rows);
      server = rows.map((r, i) => row({ id: `s${puts.length}-${i}`, order_type: r.order_type, quantity: `${Number(r.quantity)}.0` }));
      return { data: server };
    }
    lists += 1;
    const answer = { data: server };
    if (gate) await gate;
    return answer;
  }) as typeof api);
});
afterEach(cleanup);

const show = () => render(<QueryClientProvider client={qc}><ConsumablesTab productId="p1" variants={[]} /></QueryClientProvider>);
const save = () => screen.getByRole("button", { name: "Save order inventory" });
const qty = () => screen.getAllByLabelText("Qty") as HTMLInputElement[];

describe("Order Inventory tab, after a save", () => {
  it("keeps the saved rows on screen while the list is refetched, and leaves Save inactive when it lands", async () => {
    show();
    await waitFor(() => expect(qty()).toHaveLength(1));
    fireEvent.change(qty()[0], { target: { value: "2" } });
    let open!: () => void;
    gate = new Promise<void>((r) => { open = r; });
    fireEvent.click(save());
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]).toEqual([{ variant_id: null, order_type: "delivery", stock_item_id: "i1", quantity: "2", unit_id: "pcs" }]);
    // The save has answered and the refetch of the list is still on its way: the screen must show what was saved.
    await waitFor(() => expect(lists).toBe(2));
    await waitFor(() => expect(qty()[0]).toHaveValue(2));
    expect(save()).toBeDisabled();

    open();
    await waitFor(() => expect(qc.isFetching()).toBe(0));
    expect(qty()[0]).toHaveValue(2);
    expect(save()).toBeDisabled(); // it turned active here with the old quantity, and a second Save sent 1 again
    expect(puts).toHaveLength(1);
  });

  it("keeps a row added for another order type after the save", async () => {
    show();
    await waitFor(() => expect(qty()).toHaveLength(1));
    fireEvent.change(screen.getByLabelText("Copy Delivery rows to another order type"), { target: { value: "takeaway" } });
    expect(qty()).toHaveLength(2);
    let open!: () => void;
    gate = new Promise<void>((r) => { open = r; });
    fireEvent.click(save());
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].map((r) => r.order_type).sort()).toEqual(["delivery", "takeaway"]);
    await waitFor(() => expect(lists).toBe(2));
    // It read "Nothing deducted for takeaway orders" again here, with the box saved on the server.
    await waitFor(() => expect(qty()).toHaveLength(2));
    expect(screen.queryByText("Nothing deducted for takeaway orders.")).not.toBeInTheDocument();

    open();
    await waitFor(() => expect(qc.isFetching()).toBe(0));
    expect(qty()).toHaveLength(2);
    expect(save()).toBeDisabled();
  });
});
