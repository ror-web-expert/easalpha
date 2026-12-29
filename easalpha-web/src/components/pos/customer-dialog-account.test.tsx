import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Customer } from "@/lib/types";

// 29 Dec 2026 review (ledger-screens-1): a customer picked in the Customer dialog from "Recent on this till" went on
// the order with the figures the list had kept. Online, the dialog now takes the server's copy of the customer: it
// comes with the last-order lookup the dialog already makes (GET /customers/:id for a customer with no phone).

const apiMock = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: (...args: unknown[]) => apiMock(...args) };
});

import { CustomerDialog } from "./dialogs";
import { ApiError } from "@/lib/api";
import { useCustomerStore } from "@/store/customers";

const RECENT = "easalpha.pos.recent_customers";
const customer = (over: Partial<Customer>): Customer => ({
  id: "c1", khata_no: "12", name: "Sadia Akhtar", phone: "+923001112233", email: null, company: null, group_id: null, source: "in_store", status: "active", is_walk_in: false,
  credit_limit_minor: 500_000, balance_minor: 490_000, loyalty_points: 0, birthday: null, whatsapp_opt_in: false, orders_count: 24, net_spent_minor: 0,
  last_order_at: null, notes: null, archived_at: null, created_at: "2026-10-01T00:00:00Z", ...over,
});
const recentRow = (c: Customer) => ({ id: c.id, name: c.name, phone: c.phone, khata_no: c.khata_no, room: null, member_no: null, balance_minor: 0, orders_count: 4, last_order_at: null, status: "active" });

function renderDialog() {
  const onPick = vi.fn();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><CustomerDialog open onClose={vi.fn()} onPick={onPick} onRepeat={vi.fn()} /></QueryClientProvider>);
  return onPick;
}

beforeEach(() => { apiMock.mockReset(); useCustomerStore.setState({ list: [], byId: new Map(), loaded: true }); });
afterEach(() => { cleanup(); localStorage.removeItem(RECENT); });

describe("Customer dialog: the account of the customer picked", () => {
  it("puts the server's balance and limit on the order for a recent pick", async () => {
    const sadia = customer({});
    localStorage.setItem(RECENT, JSON.stringify([recentRow(sadia)]));
    apiMock.mockImplementation((path: string) => (path === "/customers/lookup" ? Promise.resolve({ found: true, customer: sadia, last_order: null }) : Promise.reject(new Error(`unexpected ${path}`))));
    const onPick = renderDialog();
    fireEvent.click(await screen.findByRole("option", { name: /Sadia Akhtar/ }));
    expect(await screen.findByText("Rs 4,900")).toBeInTheDocument(); // the Owes tile, once the lookup answers
    fireEvent.click(screen.getByRole("button", { name: "Use this customer" }));
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: "c1", balance_minor: 490_000, credit_limit_minor: 500_000 }), undefined);
  });

  it("asks for a customer with no phone by id", async () => {
    const student = customer({ id: "c2", name: "Hamza Ali", phone: null, balance_minor: 120_000, credit_limit_minor: 0 });
    localStorage.setItem(RECENT, JSON.stringify([recentRow(student)]));
    apiMock.mockImplementation((path: string) => (path === "/customers/c2" ? Promise.resolve(student) : Promise.reject(new Error(`unexpected ${path}`))));
    const onPick = renderDialog();
    fireEvent.click(await screen.findByRole("option", { name: /Hamza Ali/ }));
    expect(await screen.findByText("Rs 1,200")).toBeInTheDocument();
    expect(apiMock).toHaveBeenCalledWith("/customers/c2", { auth: "pos" });
    fireEvent.click(screen.getByRole("button", { name: "Use this customer" }));
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: "c2", balance_minor: 120_000, credit_limit_minor: 0 }), undefined);
  });

  it("keeps the till's own figures when the server cannot be reached", async () => {
    const sadia = customer({});
    localStorage.setItem(RECENT, JSON.stringify([{ ...recentRow(sadia), balance_minor: 30_000, credit_limit_minor: 500_000 }]));
    apiMock.mockRejectedValue(new ApiError("network", "No connection", 0));
    const onPick = renderDialog();
    fireEvent.click(await screen.findByRole("option", { name: /Sadia Akhtar/ }));
    await waitFor(() => expect(apiMock).toHaveBeenCalled());
    fireEvent.click(await screen.findByRole("button", { name: "Use this customer" }));
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: "c1", balance_minor: 30_000, credit_limit_minor: 500_000 }), undefined);
  });
});
