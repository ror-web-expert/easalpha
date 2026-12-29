import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Session } from "@/lib/types";
import { api, type RequestOptions } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import { AdminShell } from "./sidebar";

// 29 Dec 2026 review: the top bar's branch picker offered every branch of the business. A member limited to some of
// them who picked another got 403 "You cannot work at this branch" on every page, the picker's own list included, so
// there was no way back. GET /branches now says which branches the member may work at, and the picker offers those.
const nav = vi.hoisted(() => ({ pathname: "/admin/orders", router: { replace: vi.fn(), push: vi.fn() } }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname, useRouter: () => nav.router }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("./help-support", () => ({ AnnouncementBanner: () => null, NeedHelpFab: () => null, PoweredBy: () => null }));
vi.mock("./dashboard-pills", () => ({ HeaderPills: () => null }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));

const OFF = { customer_accounts: false, payroll: false };
const session = {
  access_token: "t", refresh_token: "r", user: { name: "Branch Manager", email: "bm@example.com" },
  business: { id: "biz1", name: "Two Branches", plan: null }, branch: { id: "b2", name: "Branch Two", day_end_time: "02:01" }, businesses: [],
  membership: { role: { name: "Manager", system_key: "manager" }, all_branches: false, branch_ids: ["b2", "b3"] }, permissions: ["orders.create", "reports.view_all"], modules: OFF,
} as unknown as Session;

let branches: { id: string; name: string; allowed?: boolean }[];

beforeEach(() => {
  branches = [{ id: "b1", name: "Main", allowed: false }, { id: "b2", name: "Branch Two", allowed: true }, { id: "b3", name: "Branch Three", allowed: true }];
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation((async (path: string, opts?: RequestOptions) => (path === "/me" ? { modules: OFF } : path === "/branches" ? { data: branches } : opts?.method === "POST" ? undefined : { data: [] })) as typeof api);
  useAuthStore.setState({ session, branchId: "b2" });
});
afterEach(() => {
  cleanup();
  useAuthStore.setState({ session: null, branchId: null });
});

function picker() {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><AdminShell><p>orders</p></AdminShell></QueryClientProvider>);
  return screen.getByRole("combobox", { name: "Branch" }) as HTMLSelectElement;
}
const offered = (select: HTMLSelectElement) => Array.from(select.options).map((o) => o.textContent);

describe("the admin's branch picker", () => {
  it("offers only the branches the member may work at", async () => {
    const select = picker();
    expect(offered(select)).toEqual(["Branch Two"]); // the session's branch, until the list is read
    fireEvent.focus(select);
    await waitFor(() => expect(offered(select)).toEqual(["Branch Two", "Branch Three"]));
    expect(select.value).toBe("b2");
  });

  it("offers every branch to a member who may work at all of them, and when the server does not say", async () => {
    branches = [{ id: "b1", name: "Main", allowed: true }, { id: "b2", name: "Branch Two" }];
    const select = picker();
    fireEvent.focus(select);
    await waitFor(() => expect(offered(select)).toEqual(["Main", "Branch Two"]));
  });
});
