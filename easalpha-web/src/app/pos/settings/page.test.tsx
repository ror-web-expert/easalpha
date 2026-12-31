import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import TillSettingsPage from "./page";
import { useAuthStore } from "@/store/auth";
import { useSettingsPin } from "@/store/settings-pin";

// EASALPHA_POS_SPEC 1.12: the till's Settings screen.
const h = vi.hoisted(() => ({ api: vi.fn(), push: vi.fn(), perms: ["settings.manage"] as string[], status: "online", pull: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: h.push, replace: vi.fn() }), usePathname: () => "/pos/settings" }));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), api: h.api }));
vi.mock("@/lib/sync", () => ({ pullChanges: h.pull }));
vi.mock("@/store/device", () => {
  const state = { session: { membership: { id: "m1" } }, lock: vi.fn() };
  return { useDeviceStore: Object.assign((sel: (s: typeof state) => unknown) => sel(state), { getState: () => state }), usePosCan: () => (...c: string[]) => c.some((x) => h.perms.includes(x)) };
});
vi.mock("@/store/sync", () => ({ useSyncStore: Object.assign((sel: (s: unknown) => unknown) => sel({ status: h.status, pending: 0 }), { getState: () => ({ status: h.status }) }) }));
const key = (k: string, type: string, value: unknown) => ({ key: k, type, value, default: value, group: "point_of_sale", screen: "x", label: k });
beforeEach(() => {
  useSettingsPin.getState().clear(); useAuthStore.getState().leaveTill();
  h.perms = ["settings.manage"]; h.status = "online"; h.push.mockReset(); h.pull.mockReset().mockResolvedValue(undefined);
  h.api.mockReset().mockImplementation(async (_p: string, o?: { method?: string }) => (o?.method === "PATCH" ? { version: 2 } : { version: 1, groups: { point_of_sale: { name: "", screens: { x: [
    key("pos.order_behavior.confirmation_popup", "boolean", true), key("pos.lock_minutes", "integer", 5),
    key("pos.auto_print.token_order_types", "json", ["dine_in", "takeaway", "delivery"]), key("pos.auto_print.receipt_order_types", "json", ["dine_in", "takeaway", "delivery"]),
  ] } } } }));
});
const draw = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TillSettingsPage /></QueryClientProvider>);
const patched = () => h.api.mock.calls.filter(([, o]) => o?.method === "PATCH").map(([, o]) => o.body.values);

describe("the till's settings", () => {
  it("counts the changes, saves only those, and the till takes them at once", async () => {
    draw();
    const popup = within(await screen.findByRole("group", { name: "Order confirmation popup" })).getByRole("switch");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    fireEvent.click(popup);
    fireEvent.change(screen.getByLabelText("Lock the till after (minutes)"), { target: { value: "8" } });
    expect(screen.getByText("2 changes not saved")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    await waitFor(() => expect(patched()).toEqual([{ "pos.order_behavior.confirmation_popup": false, "pos.lock_minutes": 8 }]));
    await waitFor(() => expect(h.pull).toHaveBeenCalled());
  });
  it("switches one order type's receipt off", async () => {
    draw();
    fireEvent.click(await screen.findByRole("button", { name: "Auto-print" }));
    fireEvent.click(within(await screen.findByRole("group", { name: "Receipt on Delivery" })).getByRole("switch"));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(patched()).toEqual([{ "pos.auto_print.receipt_order_types": ["dine_in", "takeaway"] }]));
  });
  it("does not save a number out of range, and asks before leaving changes", async () => {
    draw();
    fireEvent.change(await screen.findByLabelText("Lock the till after (minutes)"), { target: { value: "-3" } });
    expect(screen.getByRole("alert")).toHaveTextContent("0 or more");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Auto-print" }));
    expect(screen.getByText("Leave without saving?")).toBeInTheDocument();
  });
  it("gives a cashier only what is theirs or this computer's, and reads nothing from the server", async () => {
    h.perms = [];
    draw();
    const nav = screen.getByRole("navigation", { name: "Categories" });
    expect(within(nav).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Appearance", "Updates", "Backup & recovery", "Keyboard shortcuts"]);
    expect(h.api).not.toHaveBeenCalled();
    fireEvent.click(within(nav).getByRole("button", { name: "Keyboard shortcuts" }));
    fireEvent.change(await screen.findByLabelText("New order"), { target: { value: "F5" } });
    expect(JSON.parse(localStorage.getItem("easalpha.keys.m1")!).F1).toBe("F5");
  });
  it("shows a manager every tab, read-only until the owner's PIN", async () => {
    h.perms = ["app.admin", "customers.manage", "staff.manage"];
    const base = h.api.getMockImplementation()!;
    h.api.mockImplementation(async (p: string, o?: { method?: string }) => (p === "/devices/pin_unlock" ? { access_token: "pin-token", expires_in: 900, membership: { id: "boss" } } : base(p, o)));
    draw();
    const nav = screen.getByRole("navigation", { name: "Categories" });
    expect(within(nav).getAllByRole("button")).toHaveLength(16);
    const popup = () => within(screen.getByRole("group", { name: "Order confirmation popup" })).getByRole("switch");
    await screen.findByRole("group", { name: "Order confirmation popup" });
    expect(popup()).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Enter PIN" }));
    for (const k of "3333") fireEvent.keyDown(window, { key: k });
    await waitFor(() => expect(popup()).toBeEnabled());
    fireEvent.click(popup());
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(patched()).toEqual([{ "pos.order_behavior.confirmation_popup": false }]));
    expect(h.api.mock.calls.find(([, o]) => o?.method === "PATCH")![1].bearer).toBe("pin-token");
  });
  it("asks for the PIN before a store page, and gives the page a way back to its tab", async () => {
    h.perms = ["app.admin", "customers.manage"];
    h.api.mockImplementation(async (p: string) => (p === "/devices/pin_unlock" ? { access_token: "pin-token", expires_in: 900, membership: { id: "boss" } } : { version: 1, groups: {} }));
    draw();
    const nav = screen.getByRole("navigation", { name: "Categories" });
    fireEvent.click(within(nav).getByRole("button", { name: "Store profile" }));
    expect(h.push).not.toHaveBeenCalled();
    for (const k of "3333") fireEvent.keyDown(window, { key: k });
    await waitFor(() => expect(h.push).toHaveBeenCalledWith("/admin/settings/store"));
    expect(useAuthStore.getState().till).toMatchObject({ area: "settings", back: "/pos/settings?tab=pos.order-behavior" });
    fireEvent.click(within(nav).getByRole("button", { name: "Customer groups" }));
    expect(h.push).toHaveBeenLastCalledWith("/admin/customers/groups");
    fireEvent.click(within(nav).getByRole("button", { name: "Customers" }));
    expect(h.push).toHaveBeenLastCalledWith("/pos/customers?from=settings");
  });
});
