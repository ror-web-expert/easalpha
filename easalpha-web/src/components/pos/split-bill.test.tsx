import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Customer, PaymentMethod } from "@/lib/types";

const h = vi.hoisted(() => ({ api: vi.fn(), pick: null as null | ((c: Customer) => void), addNew: null as null | ((q: string) => void) }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api: (...a: unknown[]) => h.api(...a) }));
// The search box is its own component (customer-search.test.tsx); here a stub hands back whoever the test picks.
vi.mock("./customer-search", () => ({ CustomerSearch: ({ onPick, onAddNew }: { onPick: (c: Customer) => void; onAddNew?: (q: string) => void }) => { h.pick = onPick; h.addNew = onAddNew ?? null; return <div data-testid="customer-search" />; } }));

import { SplitBillPanel } from "./split-bill";

const method = (code: string, kind: string, name: string, over: Partial<PaymentMethod> = {}): PaymentMethod =>
  ({ id: `m-${code}`, code, name, kind, payment_account_id: null, active: true, works_offline: true, needs_reference: false, sort_order: 0, ...over });
const methods = [method("cash", "cash", "Cash"), method("khata", "khata", "Khata (account)"), method("card", "card", "Card", { needs_reference: true, works_offline: false })];
const customer = (id: string, name: string, over: Partial<Customer> = {}): Customer =>
  ({ id, name, phone: null, khata_no: id, email: null, company: null, group_id: null, source: "in_store", status: "active", is_walk_in: false, credit_limit_minor: null, balance_minor: 0, loyalty_points: 0, birthday: null, whatsapp_opt_in: false, orders_count: 0, net_spent_minor: 0, last_order_at: null, notes: null, room: null, member_no: null, guardian_name: null, guardian_phone: null, notify_guardian: false, archived_at: null, created_at: "", ...over } as Customer);
const host = { id: "c-1", name: "Ali Raza", phone: null, balance_minor: 0, credit_limit_minor: 500000 };

beforeEach(() => { h.api.mockReset(); h.pick = null; h.addNew = null; });

describe("SplitBillPanel", () => {
  it("starts with the host and an empty seat, divides equally in whole rupees, and hands back one part per person", async () => {
    const onApply = vi.fn();
    render(<SplitBillPanel remainingMinor={100_000} methods={methods} offline={false} host={host} onApply={onApply} />);
    expect(screen.getByText("Rs 1,000 between 2 people.")).toBeInTheDocument();
    expect(screen.getByText("Ali Raza")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Take 2 parts/ })).toBeDisabled(); // person 2 is not picked yet
    expect(screen.getByText("Person 2: pick who this part is for.")).toBeInTheDocument();
    h.pick!(customer("c-2", "Bilal Ahmed", { credit_limit_minor: 300000 }));
    await waitFor(() => expect(screen.getByText("Bilal Ahmed")).toBeInTheDocument());
    // A third person: equal shares follow.
    fireEvent.click(screen.getByRole("button", { name: /Add a person/ }));
    h.pick!(customer("c-3", "Hamza Khan"));
    await waitFor(() => expect(screen.getByText("Rs 1,000 between 3 people.")).toBeInTheDocument());
    expect((screen.getByLabelText("Part for Ali Raza") as HTMLInputElement).value).toBe("334");
    expect((screen.getByLabelText("Part for Bilal Ahmed") as HTMLInputElement).value).toBe("333");
    expect((screen.getByLabelText("Part for Hamza Khan") as HTMLInputElement).value).toBe("333");
    // Bilal and Hamza go on khata (the default for people added), the host pays cash.
    expect(screen.getByText(/owes nothing · limit Rs 3,000 · Rs 333 after this sale/)).toBeInTheDocument();
    const take = screen.getByRole("button", { name: /Take 3 parts · Rs 1,000/ });
    expect(take).toBeEnabled();
    fireEvent.click(take);
    expect(onApply).toHaveBeenCalledTimes(1);
    const rows = onApply.mock.calls[0][0];
    expect(rows.map((r: { person: { id: string }; amount_minor: number; method_code: string }) => [r.person.id, r.amount_minor, r.method_code])).toEqual([["c-1", 33400, "cash"], ["c-2", 33300, "khata"], ["c-3", 33300, "khata"]]);
  });

  it("lets the cashier type each part and refuses parts that do not add up", async () => {
    render(<SplitBillPanel remainingMinor={100_000} methods={methods} offline={false} host={host} onApply={vi.fn()} />);
    h.pick!(customer("c-2", "Bilal Ahmed"));
    await waitFor(() => expect(screen.getByText("Bilal Ahmed")).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText("Part for Bilal Ahmed"), { target: { value: "200" } });
    expect(screen.getByText("Rs 300 is still to be split.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Take 2 parts/ })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Part for Ali Raza"), { target: { value: "800" } });
    expect(screen.queryByText(/still to be split/)).toBeNull();
    expect(screen.getByRole("button", { name: /Take 2 parts · Rs 1,000/ })).toBeEnabled();
  });

  it("offline, refuses a card part and a khata part over the saved limit, and cannot add a new customer", async () => {
    render(<SplitBillPanel remainingMinor={100_000} methods={methods} offline host={host} onApply={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Card" })).toBeNull(); // needs the internet: not offered
    h.pick!(customer("c-2", "Bilal Ahmed", { balance_minor: 40000, credit_limit_minor: 50000 }));
    await waitFor(() => expect(screen.getByText(/passes the limit of Rs 500/)).toBeInTheDocument());
    expect(screen.getByRole("button", { name: /Take 2 parts/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /Add a person/ }));
    h.addNew!("Zain");
    await waitFor(() => expect(screen.getByText(/Adding a customer needs the internet/)).toBeInTheDocument());
    expect(screen.getByRole("button", { name: /Add$/ })).toBeDisabled();
  });

  it("adds a new customer by name and phone and seats them", async () => {
    h.api.mockResolvedValue(customer("c-9", "Zain Ali", { phone: "+923001234567" }));
    render(<SplitBillPanel remainingMinor={100_000} methods={methods} offline={false} host={host} onApply={vi.fn()} />);
    h.addNew!("Zain Ali");
    await waitFor(() => expect(screen.getByLabelText("New customer name")).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText("New customer phone"), { target: { value: "0300 1234567" } });
    fireEvent.click(screen.getByRole("button", { name: /Add$/ }));
    await waitFor(() => expect(screen.getByText("Zain Ali")).toBeInTheDocument());
    expect(h.api).toHaveBeenCalledWith("/customers", { method: "POST", auth: "pos", body: { name: "Zain Ali", phone: "03001234567", source: "in_store" } });
  });
});
