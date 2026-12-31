import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), lock: vi.fn(), perms: true, check: vi.fn(), print: vi.fn(), api: vi.fn(), wa: undefined as { connected: boolean } | undefined, catalog: { business: { name: "Demo Cafe", plan: { name: "Business" }, settings: {} } } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: h.push, replace: h.replace }) }));
vi.mock("@/store/device", () => ({ useDeviceStore: (sel: (s: unknown) => unknown) => sel({ branch: { name: "Main", business_day_start: "06:01", day_end_time: "02:01" }, device: { name: "Counter 1" }, session: { user: { name: "Bilal" }, membership: { role: { name: "Manager" } } }, lock: h.lock }), usePosCan: () => () => h.perms }));
vi.mock("@/store/catalog", () => ({ useCatalogStore: (sel: (s: unknown) => unknown) => sel({ catalog: h.catalog }) }));
vi.mock("@/lib/print", () => ({ desktopApp: () => undefined, checkPrinter: h.check, printJob: h.print, toastPrintFailed: vi.fn(), row: () => [] }));
vi.mock("@/lib/api", () => ({ api: h.api }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: h.wa }) }));

import { greetingFor, hour12, HomeTopBar } from "./home-top-bar";

const bar = (over = {}) => render(<HomeTopBar openToday={0} carried={0} onRefresh={vi.fn()} onDailySales={vi.fn()} onCash={vi.fn()} {...over} />);
beforeEach(() => { h.wa = undefined; h.check.mockResolvedValue({ state: "ready", name: "Counter printer", connection: "USB · 80 mm paper" }); });
afterEach(() => { cleanup(); h.push.mockClear(); h.replace.mockClear(); h.lock.mockClear(); });

describe("the dashboard top bar (spec 1.3)", () => {
  it("greets by the hour and says who, where and the store's hours", () => {
    expect(greetingFor(new Date("2026-12-31T21:00:00")).word).toBe("Good evening");
    expect(hour12("06:01")).toBe("6:01 am");
    expect(hour12("14:30:00")).toBe("2:30 pm");
    expect(hour12(null)).toBeNull();
    bar();
    expect(screen.getByText("Bilal")).toBeInTheDocument();
    expect(screen.getByText("Demo Cafe · Main · Counter 1")).toBeInTheDocument();
    expect(screen.getByText("Manager")).toBeInTheDocument();
    expect(screen.getByText("Business plan")).toBeInTheDocument();
    expect(screen.getByText("6:01 am - 2:01 am")).toBeInTheDocument();
  });
  it("gives every icon a name for the tooltip and the screen reader", () => {
    bar();
    for (const label of ["Daily sales", "Cash analytics", "Refresh", "Offline orders", "Pending from earlier days", "Printer status", "Help and support", "Settings", "Log out"]) {
      const el = screen.getByLabelText(label);
      expect(el).toHaveAttribute("title", label);
    }
  });
  it("badges the calendar with the earlier days' open orders", () => {
    bar({ carried: 12 });
    expect(screen.getByLabelText("Pending from earlier days")).toHaveTextContent("12");
  });
  it("asks before logging out while today's orders are open, and goes at once when none are", () => {
    const { rerender } = render(<HomeTopBar openToday={3} carried={0} onRefresh={vi.fn()} onDailySales={vi.fn()} onCash={vi.fn()} />);
    fireEvent.click(screen.getByLabelText("Log out"));
    expect(screen.getByText("3 orders are still open today")).toBeInTheDocument();
    expect(h.replace).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Lock anyway" }));
    expect(h.replace).toHaveBeenCalledWith("/pos/pin");
    h.replace.mockClear();
    rerender(<HomeTopBar openToday={0} carried={0} onRefresh={vi.fn()} onDailySales={vi.fn()} onCash={vi.fn()} />);
    fireEvent.click(screen.getByLabelText("Log out"));
    expect(h.lock).toHaveBeenCalled();
    expect(h.replace).toHaveBeenCalledWith("/pos/pin");
  });
  it("hides the settings, analytics and offline icons from a role without them", () => {
    h.perms = false;
    bar();
    for (const label of ["Settings", "Cash analytics", "Offline orders"]) expect(screen.queryByLabelText(label)).toBeNull();
    expect(screen.getByLabelText("Daily sales")).toBeInTheDocument();
    h.perms = true;
  });
  it("shows the WhatsApp dot only when messages can go out", () => {
    const { unmount } = bar();
    expect(screen.queryByTitle("WhatsApp connected")).toBeNull();
    unmount();
    h.wa = { connected: true };
    bar();
    expect(screen.getByTitle("WhatsApp connected")).toBeInTheDocument();
  });
  it("names the printer, and says why when a test slip does not print", async () => {
    h.print.mockResolvedValue({ ok: false, via: "desktop", error: "Printer not found" });
    bar();
    fireEvent.click(screen.getByLabelText("Printer status"));
    expect(await screen.findByText("Counter printer")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Print test slip" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Printer not found");
    expect(screen.getByText(/Last checked/)).toBeInTheDocument();
  });
});
