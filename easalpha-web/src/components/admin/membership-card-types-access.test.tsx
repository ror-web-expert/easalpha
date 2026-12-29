import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Session } from "@/lib/types";
import { api } from "@/lib/api";
import { useAuthStore } from "@/store/auth";

// 29 Dec 2026 review: customers.manage (the default Cashier holds it) made and changed membership card types, so a
// cashier made a 99% card and sold at 1% with no manager PIN. The API now keeps card types to Settings, Manage or
// Marketing, as regular discounts and vouchers are; customers.manage still gives a customer a card and suspends one.
// The page follows: the card type controls are off, with a note, for a session that could not save them.
vi.mock("next/navigation", () => ({ usePathname: () => "/admin/settings/membership-cards", useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams(), useParams: () => ({}) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));

import MembershipCardsPage from "@/app/(admin)/admin/settings/membership-cards/page";

const gold = { id: "t1", name: "Gold", kind: "percent", value: 10, validity_months: 12, max_discount_minor: null, min_order_minor: 0, colour: "#C9A227", active: true, live_holders: 0 };
const signIn = (permissions: string[]) =>
  useAuthStore.setState({ session: { access_token: "t", refresh_token: "r", user: { name: "Sana" }, business: { id: "biz", name: "Card Cafe", settings: {} }, branch: { id: "b1" }, membership: { id: "m1", role: { name: "Clerk", system_key: null } }, permissions, businesses: [] } as unknown as Session, branchId: "b1" });
const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MembershipCardsPage /></QueryClientProvider>);

beforeEach(() => {
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation((async (path: string) => (path === "/membership_card_types" ? { data: [gold], summary: { active_holders: 0, expiring_30: 0, types_on: 1, discount_this_month_minor: 0 } } : { data: [], next_cursor: null })) as typeof api);
});
afterEach(() => { cleanup(); useAuthStore.setState({ session: null, branchId: null }); });

describe("Membership Cards for a session with customers.manage and neither Settings nor Marketing", () => {
  it("still assigns cards, and shows the card types with every control off and a note that says what is needed", async () => {
    signIn(["app.admin", "customers.view", "customers.manage"]);
    const user = userEvent.setup();
    show();
    await waitFor(() => expect(screen.getAllByRole("button", { name: /Assign card to customer/ })[0]).toBeEnabled()); // once a card type is read
    expect(screen.getByRole("button", { name: /New card type/ })).toBeDisabled();
    await user.click(screen.getByRole("tab", { name: "Card types" }));
    expect(screen.getByRole("note").textContent).toContain("Changing it needs Settings, Manage or Marketing");
    const row = (await screen.findByText("Gold")).closest("tr")!;
    expect(within(row).getByRole("button", { name: "Edit" })).toBeDisabled();
    expect(within(row).getByRole("button", { name: "Delete" })).toBeDisabled();
    expect(within(row).getByRole("switch")).toBeDisabled();
    await user.click(screen.getByRole("tab", { name: "Ready-made cards" }));
    for (const b of screen.getAllByRole("button", { name: "Use this card" })) expect(b).toBeDisabled();
    expect(screen.getByRole("button", { name: /Design your own/ })).toBeDisabled();
  });

  it("leaves the card types editable for Marketing and for Settings, Manage", async () => {
    signIn(["app.admin", "customers.manage", "MARKETING"]);
    const user = userEvent.setup();
    show();
    expect(await screen.findByRole("button", { name: /New card type/ })).toBeEnabled();
    await user.click(screen.getByRole("tab", { name: "Card types" }));
    expect(screen.queryByRole("note")).toBeNull();
    const row = (await screen.findByText("Gold")).closest("tr")!;
    expect(within(row).getByRole("button", { name: "Edit" })).toBeEnabled();
    cleanup();
    signIn(["app.admin", "settings.manage"]);
    show();
    expect(await screen.findByRole("button", { name: /New card type/ })).toBeEnabled();
  });
});
