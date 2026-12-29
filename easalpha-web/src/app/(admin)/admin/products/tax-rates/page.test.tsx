import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Session, TaxRate } from "@/lib/types";
import { api } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import { useToastStore } from "@/store/toast";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));

import TaxRatesPage from "./page";

// 29 Dec 2026 review: Authority "None" was sent as an empty string, which the server refuses ("Authority is not
// included in the list"), so a rate with no authority could not be saved. The server's word for it is "none".
const signIn = () =>
  useAuthStore.setState({ session: { access_token: "t", refresh_token: "r", user: { name: "Owner" }, business: { id: "biz", name: "Karachi Grill" }, branch: { id: "b1" }, membership: { id: "m1", role: { name: "Owner", system_key: "owner" } }, permissions: ["app.admin", "settings.manage"], businesses: [], modules: {} } as unknown as Session, branchId: "b1" });
const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TaxRatesPage /></QueryClientProvider>);
const rate = (over: Partial<TaxRate>): TaxRate => ({ id: "t1", name: "GST 16", rate: 16, inclusive: false, authority: "pra", is_default: true, active: true, payment_account_id: null, ...over } as TaxRate);

let saved: { path: string; method?: string; body?: Record<string, unknown> }[] = [];
let rates: TaxRate[] = [];
beforeEach(() => {
  saved = [];
  rates = [];
  useToastStore.setState({ toasts: [] });
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation((async (path: string, opts: { method?: string; body?: Record<string, unknown> } = {}) => {
    if (opts.method === "POST" || opts.method === "PATCH") { saved.push({ path, method: opts.method, body: opts.body }); return {}; }
    if (path === "/tax_rates") return { data: rates };
    return { data: [] };
  }) as typeof api);
  signIn();
});
afterEach(() => { cleanup(); useAuthStore.setState({ session: null, branchId: null }); });

describe("Tax rates: the Authority field", () => {
  it("saves a new rate with no authority as the word the server accepts", async () => {
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: /New rate/ }));
    await user.type(screen.getByLabelText("Name"), "Service 5");
    await user.selectOptions(screen.getByLabelText("Authority"), "None");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]).toMatchObject({ path: "/tax_rates", method: "POST", body: { name: "Service 5", authority: "none" } });
  });

  it("offers every authority the server accepts, and shows the one a rate has", async () => {
    rates = [rate({ id: "t-none", name: "Service 5", authority: "none" }), rate({ id: "t-vat", name: "VAT 5", authority: "vat", is_default: false })];
    const user = userEvent.setup();
    show();
    const row = (await screen.findByText("VAT 5")).closest("tr")!;
    await user.click(row.querySelector("button[aria-label='Edit']")!);
    const select = screen.getByLabelText("Authority") as HTMLSelectElement;
    expect([...select.options].map((o) => o.value)).toEqual(["none", "fbr", "pra", "srb", "kpra", "bra", "vat"]);
    expect(select.value).toBe("vat");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]).toMatchObject({ path: "/tax_rates/t-vat", method: "PATCH", body: { authority: "vat" } });
  });
});
