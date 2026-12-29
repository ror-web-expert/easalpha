import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Session } from "@/lib/types";
import { ApiError, api } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import { useToastStore } from "@/store/toast";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ usePathname: () => "/admin/customers/campaigns/new", useRouter: () => ({ replace, push: vi.fn() }), useSearchParams: () => new URLSearchParams(), useParams: () => ({}) }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));

import NewCampaignPage from "./page";

// 29 Dec 2026 review: Save draft with "At a set time" chosen sent the time along, the server stores a campaign with a
// time as scheduled, and an hour later the unfinished text went to every customer in the segment, after a toast that
// said "Draft saved".
const signIn = () =>
  useAuthStore.setState({ session: { access_token: "t", refresh_token: "r", user: { name: "Owner" }, business: { id: "biz", name: "Karachi Grill" }, branch: { id: "b1" }, membership: { id: "m1", role: { name: "Owner", system_key: "owner" } }, permissions: ["app.admin", "MARKETING_CAMPAIGN"], businesses: [], modules: {} } as unknown as Session, branchId: "b1" });
const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><NewCampaignPage /></QueryClientProvider>);

let posted: Record<string, unknown>[] = [];
let answer: unknown = null;
beforeEach(() => {
  posted = [];
  answer = null;
  replace.mockReset();
  useToastStore.setState({ toasts: [] });
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation((async (path: string, opts: { method?: string; body?: Record<string, unknown> } = {}) => {
    if (path === "/campaigns" && opts.method === "POST") {
      posted.push(opts.body ?? {});
      if (answer instanceof Error) throw answer;
      return { id: "c1", status: opts.body?.scheduled_at ? "scheduled" : opts.body?.send_now ? "sent" : "draft", sent_count: 3 };
    }
    if (path === "/campaigns/audience") return { total: 3, reachable: 3, not_opted_in: 0 };
    return { data: [] };
  }) as typeof api);
  signIn();
});
afterEach(() => { cleanup(); useAuthStore.setState({ session: null, branchId: null }); });

const fill = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.type(screen.getByLabelText("Campaign name"), "Eid offer");
  await user.selectOptions(screen.getByLabelText("Send"), "At a set time");
};
const toasts = () => useToastStore.getState().toasts.map((t) => t.title);

describe("New campaign: Save draft and Schedule with a set time", () => {
  it("saves a draft as a draft: no time is sent, so it cannot go out by itself", async () => {
    const user = userEvent.setup();
    show();
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({ name: "Eid offer", scheduled_at: null, send_now: false });
    await waitFor(() => expect(toasts()).toEqual(["Draft saved"]));
  });

  it("still schedules when Schedule is pressed", async () => {
    const user = userEvent.setup();
    show();
    await fill(user);
    await user.click(screen.getByRole("button", { name: /Schedule/ }));
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({ send_now: true });
    expect(typeof posted[0].scheduled_at).toBe("string");
    expect(new Date(posted[0].scheduled_at as string).getTime()).toBeGreaterThan(Date.now());
    await waitFor(() => expect(toasts()).toEqual(["Campaign scheduled"]));
  });

  it("says the campaign was not sent, with the server's reason, when WhatsApp is not connected", async () => {
    answer = new ApiError("whatsapp.not_connected", "Link a WhatsApp phone in Settings, then send again.", 409);
    const user = userEvent.setup();
    show();
    await user.type(screen.getByLabelText("Campaign name"), "Eid offer");
    await user.click(screen.getByRole("button", { name: /Send now/ }));
    await waitFor(() => expect(useToastStore.getState().toasts).toHaveLength(1));
    expect(useToastStore.getState().toasts[0]).toMatchObject({ title: "Campaign not sent", description: "Link a WhatsApp phone in Settings, then send again." });
    expect(replace).not.toHaveBeenCalled(); // the form stays, with the text, to save as a draft or send again
  });
});
