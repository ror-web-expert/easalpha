import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ push: vi.fn(), api: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: h.push }), usePathname: () => "/pos/home" }));
vi.mock("@tanstack/react-query", async (o) => ({ ...(await o<typeof import("@tanstack/react-query")>()), useQueryClient: () => ({ removeQueries: vi.fn() }) }));
vi.mock("@/lib/api", async (o) => ({ ...(await o<typeof import("@/lib/api")>()), api: h.api }));

import { adoptSavedSession, ApiError } from "@/lib/api";
import { lastTillArea, useAuthStore } from "@/store/auth";
import { useSyncStore } from "@/store/sync";
import type { Session } from "@/lib/types";
import { PinUnlock } from "./pin-unlock";
import { areaPages, inTillArea } from "./till-frame";

const session = (id: string, over = {}) => ({ access_token: `t-${id}`, refresh_token: null, expires_in: 900, app: "pos", user: { name: id }, branch: { id: "b1" }, business: { id: "biz" }, membership: { id }, permissions: [], ...over }) as unknown as Session;
const type = (pin: string) => { for (const k of pin) fireEvent.keyDown(window, { key: k }); };

beforeEach(() => {
  useAuthStore.getState().leaveTill();
  localStorage.clear(); h.push.mockReset(); h.api.mockReset();
  useAuthStore.setState({ session: null, branchId: null });
  useSyncStore.getState().set({ status: "online" });
});

describe("the PIN before Expenses and Reports", () => {
  it("opens the page on the fourth digit", async () => {
    h.api.mockResolvedValue(session("manager"));
    render(<PinUnlock area="reports" onClose={() => {}} />);
    expect(screen.getByText("4-digit PIN required to open Reports")).toBeInTheDocument();
    type("222"); expect(h.api).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    await waitFor(() => expect(h.push).toHaveBeenCalledWith("/admin/reports"));
    expect(h.api).toHaveBeenCalledTimes(1);
    expect(h.api.mock.calls[0][1]).toMatchObject({ auth: "pos", body: { pin: "2222", area: "reports" } });
    expect(useAuthStore.getState().till?.area).toBe("reports");
  });
  it("says a wrong PIN is wrong and takes another try", async () => {
    h.api.mockRejectedValueOnce(new ApiError("pin.invalid", "Wrong PIN", 401)).mockResolvedValueOnce(session("manager"));
    render(<PinUnlock area="expenses" onClose={() => {}} />);
    type("1234");
    expect(await screen.findByText("Wrong PIN")).toBeInTheDocument();
    expect(h.push).not.toHaveBeenCalled();
    type("2222");
    await waitFor(() => expect(h.push).toHaveBeenCalledWith("/admin/expenses"));
  });
  it("asks for no PIN while offline", () => {
    act(() => useSyncStore.getState().set({ status: "offline" }));
    render(<PinUnlock area="reports" onClose={() => {}} />);
    type("2222");
    expect(h.api).not.toHaveBeenCalled();
    expect(screen.getByText(/Reports needs the internet/)).toBeInTheDocument();
  });
});

describe("the session a PIN opens", () => {
  it("is never saved, leaves the admin login alone and gives it back", () => {
    useAuthStore.getState().setSession(session("owner", { refresh_token: "r1" }));
    const saved = localStorage.getItem("easalpha.auth");
    useAuthStore.getState().enterFromTill(session("manager"), { area: "reports", expiresAt: 1 });
    expect(useAuthStore.getState().session?.access_token).toBe("t-manager");
    expect(localStorage.getItem("easalpha.auth")).toBe(saved);
    expect(lastTillArea()).toBe("reports");
    expect(adoptSavedSession("admin")).toBe(false);
    useAuthStore.getState().leaveTill();
    expect(useAuthStore.getState().session?.access_token).toBe("t-owner");
    expect(useAuthStore.getState().till).toBeNull();
    expect(lastTillArea()).toBeNull();
  });
  it("leaves nobody signed in when there was no admin login", () => {
    useAuthStore.getState().enterFromTill(session("manager"), { area: "expenses", expiresAt: 1 });
    useAuthStore.getState().leaveTill();
    expect(useAuthStore.getState().session).toBeNull();
  });
  it("covers its own area's pages only", () => {
    expect(inTillArea("reports", "/admin/reports/sales")).toBe(true);
    expect(inTillArea("reports", "/admin/reports-old")).toBe(false);
    expect(inTillArea("expenses", "/admin/settings")).toBe(false);
  });
});

it("lists the area's other pages the session may open, since the till has no admin menu", () => {
  const reports = areaPages("reports", ["reports.view_all"], {}).map((p) => p.href);
  expect(reports).toContain("/admin/reports/sales");
  expect(reports.length).toBeGreaterThan(8);
  expect(reports.every((h) => inTillArea("reports", h))).toBe(true);
  expect(areaPages("reports", [], {})).toHaveLength(0);
});
