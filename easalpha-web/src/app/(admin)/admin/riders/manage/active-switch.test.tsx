import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Rider, Session } from "@/lib/types";
import { ApiError, api } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import { useToastStore } from "@/store/toast";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/riders/manage", useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams(), useParams: () => ({}) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));

import RidersPage from "./page";

// 29 Dec 2026 review (screens-ops-1): the Active switch was one-way. The list asked only for active riders, so a rider
// switched off left the page with the switch, and the "Inactive" badge the page has could never show.
const signIn = () =>
  useAuthStore.setState({ session: { access_token: "t", refresh_token: "r", user: { name: "Owner" }, business: { id: "biz", name: "Victim Grill" }, branch: { id: "b1" }, membership: { id: "m1", role: { name: "Owner", system_key: "owner" } },
    permissions: ["app.admin", "RIDERS", "RIDER_VIEW", "RIDER_CREATE", "RIDER_EDIT", "RIDER_DELETE", "riders.manage", "cash.in_out"], businesses: [], modules: {} } as unknown as Session, branchId: "b1" });
const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RidersPage /></QueryClientProvider>);

const rider = (over: Partial<Rider>): Rider => ({
  id: "r-asad", branch_id: "b1", membership_id: null, name: "Asad", phone: "+923122222222", vehicle: "bike", vehicle_no: null, address: null, charge_per_delivery_minor: 0, float_minor: 0, status: "available",
  last_lat: null, last_lng: null, last_seen_at: null, active: true, archived_at: null, open_deliveries: 0, temporary: false, assigned_count: 0, completed_count: 0, ...over,
});

let listQueries: Record<string, unknown>[] = [];
let patches: { path: string; body: Record<string, unknown> }[] = [];
let patchAnswer: unknown = null;
beforeEach(() => {
  listQueries = [];
  patches = [];
  patchAnswer = null;
  useToastStore.setState({ toasts: [] });
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation((async (path: string, opts: { method?: string; body?: Record<string, unknown>; query?: Record<string, unknown> } = {}) => {
    if (path.startsWith("/riders/") && opts.method === "PATCH") { patches.push({ path, body: opts.body ?? {} }); if (patchAnswer instanceof Error) throw patchAnswer; return patchAnswer; }
    if (path === "/riders") { listQueries.push(opts.query ?? {}); return { data: [rider({}), rider({ id: "r-bilal", name: "Bilal", active: false })] }; }
    return { data: [] };
  }) as typeof api);
});
afterEach(() => { cleanup(); useAuthStore.setState({ session: null, branchId: null }); });

const row = (name: string) => screen.getByRole("button", { name }).closest("tr")!;

describe("Manage Riders: the Active switch", () => {
  it("asks for the switched-off riders too and shows them as Inactive, apart from the Active and Available counts", async () => {
    signIn();
    show();
    await screen.findByRole("button", { name: "Bilal" });
    expect(listQueries[0]).toMatchObject({ include_inactive: "true", temporary: "false" });
    expect(within(row("Bilal")).getByText("Inactive")).toBeInTheDocument();
    expect(within(row("Asad")).getByText("Available")).toBeInTheDocument();
    expect(within(row("Bilal")).getByRole("switch")).toHaveAttribute("aria-checked", "false");
    expect(within(row("Asad")).getByRole("switch")).toHaveAttribute("aria-checked", "true");
    // A summary card is its label (the small capitals) over its figure.
    const card = (label: string) => screen.getAllByText(label).find((el) => el.className.includes("uppercase"))!.parentElement!.textContent;
    expect(card("Total")).toBe("Total2Riders");
    expect(card("Active")).toBe("Active1");
    expect(card("Available")).toBe("Available1"); // Bilal's status still reads available, but he is switched off
  });

  it("switches a rider back on", async () => {
    signIn();
    const user = userEvent.setup();
    show();
    await screen.findByRole("button", { name: "Bilal" });
    patchAnswer = rider({ id: "r-bilal", name: "Bilal", active: true });
    await user.click(within(row("Bilal")).getByRole("switch"));
    await waitFor(() => expect(patches).toHaveLength(1));
    expect(patches[0]).toEqual({ path: "/riders/r-bilal", body: { id: "r-bilal", active: true } });
  });

  it("says why a rider holding float cannot be switched off", async () => {
    signIn();
    const user = userEvent.setup();
    show();
    await screen.findByRole("button", { name: "Asad" });
    patchAnswer = new ApiError("rider.has_float", "Asad still holds Rs 2000; settle first", 409);
    await user.click(within(row("Asad")).getByRole("switch"));
    await waitFor(() => expect(useToastStore.getState().toasts.some((t) => t.variant === "error")).toBe(true));
    expect(useToastStore.getState().toasts.find((t) => t.variant === "error")).toMatchObject({ description: "Asad still holds Rs 2000; settle first" });
  });
});
