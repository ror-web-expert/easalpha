import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import TillCustomersPage from "./page";

// EASALPHA_POS_SPEC 1.11: the till's Customers screen.
const h = vi.hoisted(() => ({ api: vi.fn(), perms: ["customers.view", "customers.manage"] as string[], status: "online", print: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/pos/customers" }));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), api: h.api }));
vi.mock("@/lib/print", async (orig) => ({ ...(await orig<typeof import("@/lib/print")>()), printJob: h.print }));
vi.mock("@/store/device", () => {
  const state = { session: null, branch: { day_end_time: "06:00" }, lock: vi.fn() };
  return { useDeviceStore: Object.assign((sel: (s: typeof state) => unknown) => sel(state), { getState: () => state }), usePosCan: () => (...c: string[]) => c.some((x) => h.perms.includes(x)) };
});
vi.mock("@/store/catalog", () => {
  const state = { paymentMethods: [], shift: null, catalog: { business: { name: "Sky Cafe", currency: "PKR", settings: { "modules.customer_accounts": true } } } };
  return { useCatalogStore: Object.assign((sel: (s: typeof state) => unknown) => sel(state), { getState: () => state }) };
});
vi.mock("@/lib/modules", async (orig) => ({ ...(await orig<typeof import("@/lib/modules")>()), moduleOn: () => true }));
vi.mock("@/store/sync", () => ({ useSyncStore: Object.assign((sel: (s: unknown) => unknown) => sel({ status: h.status, pending: 0, rejected: 0 }), { getState: () => ({ status: h.status }) }) }));

const bilal = { id: "c1", khata_no: "1069", name: "Bilal R.", phone: "+923000000103", group_id: "g1", status: "active", balance_minor: 4739100, orders_count: 4, net_spent_minor: 800000, address: "Hostel 2", last_order_at: null, is_walk_in: false };
const huda = { ...bilal, id: "c2", khata_no: "1070", name: "Huda", balance_minor: 0, group_id: null, address: null };
beforeEach(() => {
  h.perms = ["customers.view", "customers.manage"]; h.status = "online"; h.api.mockReset(); h.print.mockReset().mockResolvedValue({ ok: true });
  h.api.mockImplementation(async (path: string) => {
    if (path === "/customers") return { data: [bilal, huda], next_cursor: null };
    if (path === "/customer_groups") return { data: [{ id: "g1", name: "Students" }] };
    if (path === "/customers/insights") return { rows: [{ customer: bilal, spent_minor: 800000 }], totals: { spent_minor: 900000, balance_minor: 4739100, by_status: { active: 2, deactivated: 1 } } };
    if (path === "/customers/c1/ledger") return { customer: bilal, balance_minor: 4739100, from: "2026-12-01", to: "2026-12-31", brought_forward_minor: 0, entries: [{ at: "", kind: "charge", amount_minor: 4739100, balance_minor: 4739100, business_day: "2026-12-05", order_label: "#6" }] };
    return bilal;
  });
});
const draw = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TillCustomersPage /></QueryClientProvider>);

describe("the till's customers", () => {
  it("shows the totals and a row per customer, and takes a payment only from one who owes", async () => {
    draw();
    const row = (await screen.findByText("Bilal R.", { selector: "th" })).closest("tr")!;
    await waitFor(() => expect(row).toHaveTextContent("#1069Bilal R.+923000000103StudentsHostel 2Rs 47,391"));
    expect(await screen.findByText("Rs 9,000")).toBeInTheDocument();
    expect(screen.getByTestId("customer-count")).toHaveTextContent("2 customers");
    expect(within(row).getByRole("button", { name: /^Receive/ })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Receive payment from Huda" })).toBeDisabled();
  });
  it("asks before it deactivates", async () => {
    draw();
    fireEvent.click(await screen.findByRole("button", { name: "Deactivate Bilal R." }));
    expect(h.api).not.toHaveBeenCalledWith("/customers/c1", expect.objectContaining({ method: "PATCH" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Deactivate" }));
    await waitFor(() => expect(h.api).toHaveBeenCalledWith("/customers/c1", expect.objectContaining({ method: "PATCH", body: { status: "deactivated" } })));
  });
  it("prints this month's ledger from the side panel", async () => {
    draw();
    fireEvent.click(await screen.findByRole("button", { name: "View Bilal R." }));
    expect(await screen.findByText(/Address: Hostel 2/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Print ledger" }));
    await waitFor(() => expect(h.print).toHaveBeenCalled());
    const text = JSON.stringify(h.print.mock.calls[0][0].lines);
    expect(text).toContain("CUSTOMER LEDGER"); expect(text).toContain("#6"); expect(text).toContain("47,391");
  });
  it("adds a customer with an address and an opening balance", async () => {
    draw();
    fireEvent.click(await screen.findByRole("button", { name: "Add customer" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ali" } });
    fireEvent.change(screen.getByLabelText("Address"), { target: { value: "Main Road" } });
    fireEvent.click(screen.getByRole("button", { name: "Save customer" }));
    await waitFor(() => expect(h.api).toHaveBeenCalledWith("/customers", expect.objectContaining({ method: "POST", body: expect.objectContaining({ name: "Ali", phone: null, addresses: [{ line1: "Main Road", is_default: true }] }) })));
  });
  it("hides the totals and the changes from a role that may only look, and says so offline", async () => {
    h.perms = ["customers.view"]; const v = draw();
    await screen.findByText("Bilal R.", { selector: "th" });
    for (const n of ["Add customer", "Import CSV", "Deactivate Bilal R."]) expect(screen.queryByRole("button", { name: n })).toBeNull();
    expect(h.api).not.toHaveBeenCalledWith("/customers/insights", expect.anything());
    v.unmount(); h.status = "offline"; draw();
    expect(screen.getByText("Customers need the internet")).toBeInTheDocument();
  });
});
