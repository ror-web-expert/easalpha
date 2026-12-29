import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Users } from "lucide-react";
import type { Session } from "@/lib/types";
import { api } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import { StaffList } from "./staff-list";

// 29 Dec 2026 review: Add Staff saved "All branches" off with no branch ticked, a member who can work nowhere (every
// request of theirs answered 403 "You cannot work at this branch"). The Edit dialog already kept Save off in that state;
// the Add dialog does now too, and the server refuses it (422 staff.no_branch).
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => "/admin/staff/cashiers" }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));

beforeEach(() => {
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation((async (path: string) => {
    if (path === "/roles") return { data: [{ id: "r1", name: "Cashier", system_key: "cashier", permissions: [] }] };
    if (path === "/branches") return { data: [{ id: "b1", name: "Main" }, { id: "b2", name: "Branch Two" }] };
    return { data: [] };
  }) as typeof api);
  useAuthStore.setState({ session: { access_token: "t", refresh_token: "r", user: { name: "Sana" }, business: { id: "biz", name: "Two Branches" }, branch: { id: "b1" }, membership: { id: "m1", role: { name: "Owner", system_key: "owner" } }, permissions: ["app.admin", "staff.manage"], businesses: [] } as unknown as Session, branchId: "b1" });
});
afterEach(() => { cleanup(); useAuthStore.setState({ session: null, branchId: null }); });

describe("Add Staff and branches", () => {
  it("keeps Add off while All branches is off and no branch is ticked", async () => {
    const user = userEvent.setup();
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><StaffList staffType="cashier" title="Cashiers" description="Till staff." icon={Users} /></QueryClientProvider>);
    await user.click(await screen.findByRole("button", { name: /Add Cashier/ }));
    await user.type(screen.getByLabelText("Name"), "Ali");
    const add = screen.getByRole("button", { name: "Add" });
    expect(add).toBeEnabled();
    await user.click(screen.getByLabelText("All branches"));
    expect(add).toBeDisabled();
    await user.click(await screen.findByLabelText("Branch Two"));
    expect(add).toBeEnabled();
    await user.click(screen.getByLabelText("Branch Two"));
    expect(add).toBeDisabled();
    await user.click(screen.getByLabelText("All branches"));
    expect(add).toBeEnabled();
  });
});
