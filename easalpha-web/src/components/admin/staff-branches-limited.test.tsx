import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Users } from "lucide-react";
import type { Session } from "@/lib/types";
import { api } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import { StaffList } from "./staff-list";

// 29 Dec 2026 check: a manager limited to some branches gave himself All branches, or placed staff at branches he does
// not work at. The API now refuses that (403 staff.branch_not_yours). Add Staff opened with All branches ticked, so a
// limited manager's first Add would be refused: the dialogs offer him only what will be accepted.
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => "/admin/staff/cashiers" }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));

const cashier = (id: string, name: string, all: boolean, branches: string[]) =>
  ({ id, business_id: "biz", user_id: `u-${id}`, role: { id: "r1", name: "Cashier", system_key: "cashier" }, status: "active", all_branches: all, branch_ids: branches, staff_type: "cashier", cashier_role: "cashier", has_pin: true, user: { id: `u-${id}`, name } });

function signIn(roleKey: string, allowed: Record<string, boolean>) {
  vi.mocked(api).mockImplementation((async (path: string, opts?: { method?: string }) => {
    if (opts?.method) return {};
    if (path === "/roles") return { data: [{ id: "r1", name: "Cashier", system_key: "cashier", permissions: [] }] };
    if (path === "/branches") return { data: [{ id: "b1", name: "Main", allowed: allowed.b1 }, { id: "b2", name: "Branch Two", allowed: allowed.b2 }, { id: "b3", name: "Branch Three", allowed: allowed.b3 }] };
    if (path === "/staff") return { data: [cashier("c1", "Hina", false, ["b1"]), cashier("c2", "Omar", true, [])] };
    return { data: [] };
  }) as typeof api);
  useAuthStore.setState({ session: { access_token: "t", refresh_token: "r", user: { name: "Bilal" }, business: { id: "biz", name: "Three Branches" }, branch: { id: "b2" }, membership: { id: "m1", role: { name: roleKey, system_key: roleKey } }, permissions: ["app.admin", "staff.manage"], businesses: [] } as unknown as Session, branchId: "b2" });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><StaffList staffType="cashier" title="Cashiers" description="Till staff." icon={Users} /></QueryClientProvider>);
}

beforeEach(() => { vi.mocked(api).mockReset(); });
afterEach(() => { cleanup(); useAuthStore.setState({ session: null, branchId: null }); });

describe("Staff branches for a manager who works at Branch Two only", () => {
  it("opens Add with All branches off and out of reach, offers his branch only, and sends that", async () => {
    const user = userEvent.setup();
    signIn("manager", { b1: false, b2: true, b3: false });
    await screen.findByText("Hina");
    await user.click(screen.getByRole("button", { name: /Add Cashier/ }));
    await user.type(screen.getByLabelText("Name"), "Ali");
    await user.type(screen.getByLabelText("Email"), "ali@example.com");
    expect(screen.getByLabelText("All branches")).not.toBeChecked();
    expect(screen.getByLabelText("All branches")).toBeDisabled();
    expect(screen.getByLabelText("Main")).toBeDisabled();
    expect(screen.getByLabelText("Branch Three")).toBeDisabled();
    expect(screen.getByText(/You work at some branches only/)).toBeInTheDocument();
    const add = screen.getByRole("button", { name: "Add" });
    expect(add).toBeDisabled();
    await user.click(screen.getByLabelText("Branch Two"));
    expect(add).toBeEnabled();
    await user.click(add);
    await waitFor(() => expect(vi.mocked(api).mock.calls.some(([path, opts]) => path === "/staff" && opts?.method === "POST")).toBe(true));
    const sent = vi.mocked(api).mock.calls.find(([path, opts]) => path === "/staff" && opts?.method === "POST")?.[1]?.body;
    expect(sent).toMatchObject({ all_branches: false, branch_ids: ["b2"] });
  });

  it("lets Edit keep or take what a member has, and add only his own branch", async () => {
    const user = userEvent.setup();
    signIn("manager", { b1: false, b2: true, b3: false });
    await screen.findByText("Hina");
    await user.click(screen.getAllByRole("button", { name: /Edit/ })[0]); // Hina works at Main
    expect(screen.getByLabelText("All branches")).toBeDisabled();
    expect(screen.getByLabelText("Main")).toBeChecked();
    expect(screen.getByLabelText("Main")).toBeEnabled(); // hers already: he may take it away
    expect(screen.getByLabelText("Branch Two")).toBeEnabled();
    expect(screen.getByLabelText("Branch Three")).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getAllByRole("button", { name: /Edit/ })[1]); // Omar works everywhere
    expect(screen.getByLabelText("All branches")).toBeChecked();
    expect(screen.getByLabelText("All branches")).toBeEnabled();
  });
});

describe("Staff branches for an owner", () => {
  it("opens Add with All branches ticked and every branch within reach, as before", async () => {
    const user = userEvent.setup();
    signIn("owner", { b1: true, b2: true, b3: true });
    await screen.findByText("Hina");
    await user.click(screen.getByRole("button", { name: /Add Cashier/ }));
    expect(screen.getByLabelText("All branches")).toBeChecked();
    expect(screen.getByLabelText("All branches")).toBeEnabled();
    await user.click(screen.getByLabelText("All branches"));
    expect(screen.getByLabelText("Main")).toBeEnabled();
    expect(screen.getByLabelText("Branch Three")).toBeEnabled();
    expect(screen.queryByText(/You work at some branches only/)).toBeNull();
  });
});
