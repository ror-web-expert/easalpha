import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Session } from "@/lib/types";
import { api } from "@/lib/api";
import { downloadFile } from "@/components/admin/phase3";
import { useAuthStore } from "@/store/auth";
import { useToastStore } from "@/store/toast";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/orders", useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams(), useParams: () => ({}) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));
vi.mock("@/components/admin/phase3", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/components/admin/phase3")>()), downloadFile: vi.fn() }));
vi.mock("@/components/admin/order-drawer", () => ({ OrderDrawer: ({ id }: { id: string | null }) => (id ? <div role="dialog" aria-label="Order panel">{id}</div> : null) }));

import OrdersPage from "./page";

const signIn = () =>
  useAuthStore.setState({ session: { access_token: "t", refresh_token: "r", user: { name: "Owner" }, business: { id: "biz", name: "Karachi Grill" }, branch: { id: "b1" }, membership: { id: "m1", role: { name: "Owner", system_key: "owner" } }, permissions: ["app.admin", "settings.manage", "reports.view_all", "orders.create"], businesses: [], modules: {} } as unknown as Session, branchId: "b1" });
const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><OrdersPage /></QueryClientProvider>);

beforeEach(() => {
  useToastStore.setState({ toasts: [] });
  vi.mocked(downloadFile).mockReset();
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation((async (path: string) => {
    if (path === "/payment_methods") return { data: [{ code: "cash", name: "Cash" }, { code: "card", name: "Card" }] };
    if (path === "/riders") return { data: [{ id: "r1", name: "Asif" }] };
    if (path === "/orders/summary") return {};
    return { data: [], next_cursor: null };
  }) as typeof api);
  signIn();
});
afterEach(() => { cleanup(); useAuthStore.setState({ session: null, branchId: null }); window.history.replaceState({}, "", "/"); });

describe("Orders Management", () => {
  // 29 Dec 2026 review: Export CSV sent the dates only, so the file ignored every filter shown as applied on screen.
  it("exports with the filters the screen shows", async () => {
    const user = userEvent.setup();
    show();
    await user.selectOptions(screen.getByLabelText("Order type"), "delivery");
    await user.selectOptions(screen.getByLabelText("Status"), "cancelled");
    await user.selectOptions(await screen.findByLabelText("Source"), "online");
    await waitFor(() => expect(screen.getByRole("option", { name: "Asif" })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText("Rider"), "r1");
    await user.selectOptions(screen.getByLabelText("Payment method"), "card");
    await user.click(screen.getByRole("button", { name: /Export CSV/ }));
    await waitFor(() => expect(downloadFile).toHaveBeenCalledTimes(1));
    const [path, query] = vi.mocked(downloadFile).mock.calls[0];
    expect(path).toBe("/exports/orders.csv");
    expect(query).toMatchObject({ order_type: "delivery", status: "cancelled", source: "online", rider_id: "r1", payment_method: "card" });
    expect(query.from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(query.to).toBe(query.from);
    expect(query).not.toHaveProperty("sort"); // the file has its own order: day, then serial
  });

  it("exports On Khata, Complimentary and Unpaid as the payment status they are, as the list asks for them", async () => {
    const user = userEvent.setup();
    show();
    await user.selectOptions(screen.getByLabelText("Payment method"), "status:unpaid");
    await user.click(screen.getByRole("button", { name: /Export CSV/ }));
    await waitFor(() => expect(downloadFile).toHaveBeenCalledTimes(1));
    expect(vi.mocked(downloadFile).mock.calls[0][1]).toMatchObject({ payment_status: "unpaid", payment_method: "" });
  });

  // A notification about one order (a big void, a pre-order due) links to /admin/orders?order=<id>.
  it("opens the order named in the address, whatever day it is from", async () => {
    window.history.replaceState({}, "", "/admin/orders?order=o-77");
    show();
    expect(await screen.findByRole("dialog", { name: "Order panel" })).toHaveTextContent("o-77");
  });

  it("opens no order when the address names none", async () => {
    show();
    await screen.findByRole("button", { name: /Export CSV/ });
    expect(screen.queryByRole("dialog", { name: "Order panel" })).toBeNull();
  });
});
