import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Customer } from "@/lib/types";

// 29 Dec 2026 review (ledger-screens-1): "Recent on this till" showed and handed on the balance saved at an earlier
// pick, with no credit limit. The list now reads the account figures from the till's saved copy of each customer.

const apiMock = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: (...args: unknown[]) => apiMock(...args) };
});

import { CustomerSearch } from "./customer-search";
import { toCachedCustomer } from "@/lib/offline-customers";
import { accountSummary, toCartCustomer } from "@/lib/pos-customers";
import { useCustomerStore } from "@/store/customers";

const RECENT = "easalpha.pos.recent_customers";
const sadia: Customer = {
  id: "c1", khata_no: "12", name: "Sadia Akhtar", phone: "+923001112233", email: null, company: null, group_id: null, source: "in_store", status: "active", is_walk_in: false,
  credit_limit_minor: 500_000, balance_minor: 490_000, loyalty_points: 0, birthday: null, whatsapp_opt_in: false, orders_count: 24, net_spent_minor: 0,
  last_order_at: "2026-12-28T08:00:00Z", notes: null, archived_at: null, created_at: "2026-10-01T00:00:00Z",
};
// As the list stored her at a pick weeks ago: nothing owed, and no limit kept.
const storedLongAgo = { id: "c1", name: "Sadia Akhtar", phone: "+923001112233", khata_no: "12", room: null, member_no: null, balance_minor: 0, orders_count: 4, last_order_at: "2026-12-01T08:00:00Z", status: "active" };

function save(list: Customer[]) {
  const rows = list.map(toCachedCustomer);
  useCustomerStore.setState({ list: rows, byId: new Map(rows.map((c) => [c.id, c])), loaded: true });
}

function renderSearch() {
  const onPick = vi.fn();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><CustomerSearch onPick={onPick} /></QueryClientProvider>);
  return onPick;
}

beforeEach(() => { apiMock.mockReset(); localStorage.setItem(RECENT, JSON.stringify([storedLongAgo])); });
afterEach(() => { cleanup(); localStorage.removeItem(RECENT); save([]); });

describe("Recent on this till", () => {
  it("shows what the customer owes now and hands on the saved balance and limit, without asking the server", async () => {
    save([sadia]);
    const onPick = renderSearch();
    const recent = await screen.findByRole("listbox", { name: "Recent customers" });
    expect(recent).toHaveTextContent("owes Rs 4,900");
    fireEvent.click(screen.getByRole("option", { name: /Sadia Akhtar/ }));
    expect(onPick).toHaveBeenCalledTimes(1);
    const picked = onPick.mock.calls[0][0] as Customer;
    expect(picked).toMatchObject({ id: "c1", balance_minor: 490_000, credit_limit_minor: 500_000 });
    // A Rs 2,000 khata sale would end at Rs 6,900 against Rs 5,000: the offline check can see it now.
    expect(accountSummary(toCartCustomer(picked), 200_000).over).toBe(true);
    expect(apiMock).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem(RECENT)!)[0]).toMatchObject({ id: "c1", balance_minor: 490_000, credit_limit_minor: 500_000 });
  });

  it("follows the saved copy when a sync changes it while the list is open", async () => {
    save([sadia]);
    renderSearch();
    const recent = await screen.findByRole("listbox", { name: "Recent customers" });
    expect(recent).toHaveTextContent("owes Rs 4,900");
    act(() => save([{ ...sadia, balance_minor: 20_000 }]));
    expect(recent).toHaveTextContent("owes Rs 200");
  });

  it("keeps the stored row for a customer the till has no saved copy of, with the limit unknown", async () => {
    save([]);
    const onPick = renderSearch();
    fireEvent.click(await screen.findByRole("option", { name: /Sadia Akhtar/ }));
    const picked = onPick.mock.calls[0][0] as Customer;
    expect(picked).toMatchObject({ id: "c1", balance_minor: 0 });
    expect(picked.credit_limit_minor).toBeUndefined();
  });
});
