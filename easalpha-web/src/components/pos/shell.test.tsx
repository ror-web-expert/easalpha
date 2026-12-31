import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Catalog } from "@/lib/types";

// Owner's report, 22 Dec 2026: Rider orders, QR orders and Marketing, opened from the simple Home, showed the classic
// tab bar, whose way back led to the menu rather than Home.
const h = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/pos/delivery", useRouter: () => ({ push: h.push, replace: h.replace }) }));
vi.mock("next/image", () => ({ default: (p: { alt: string }) => <span role="img" aria-label={p.alt} /> }));
vi.mock("./live", () => ({ useTillLive: () => ({ available: false, pending: [], requests: [] }) }));
vi.mock("./sync-badge", () => ({ SyncBadge: () => null }));
vi.mock("@/lib/pos-actions", () => ({ refreshOpenCounts: vi.fn() }));

import { PosShell } from "./shell";
import { useCatalogStore } from "@/store/catalog";

const withSettings = (settings: Record<string, unknown>) => useCatalogStore.setState({ catalog: { business: { settings } } as unknown as Catalog });

beforeEach(() => { h.push.mockReset(); h.replace.mockReset(); });
afterEach(() => { cleanup(); useCatalogStore.setState({ catalog: null }); });

describe("PosShell", () => {
  it("keeps the classic tab bar when simple mode is off", () => {
    withSettings({ "pos.simple_mode": "false" });
    render(<PosShell title="Delivery · 0 unassigned" simple={{ title: "Rider orders" }}><p>rows</p></PosShell>);
    expect(screen.getByRole("link", { name: "Sell" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Orders" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Home/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Rider orders" })).toBeNull();
    expect(screen.getByText("rows")).toBeTruthy();
  });

  it("gives a simple till's screen the navy bar with its name, the way back to the dashboard and F1, and no classic tabs", () => {
    withSettings({ "pos.simple_mode": "true" });
    render(<PosShell title="Delivery · 2 unassigned · 1 on the road" simple={{ title: "Rider orders", subtitle: "2 unassigned · 1 on the road" }}><p>rows</p></PosShell>);
    expect(screen.getByRole("heading", { name: "Rider orders" })).toBeTruthy();
    expect(screen.getByText("2 unassigned · 1 on the road")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Sell" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Campaign" })).toBeNull();
    expect(screen.getByText("rows")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute("href", "/pos/home");
    expect(screen.getByRole("contentinfo")).toHaveTextContent("F1 New order");
    fireEvent.keyDown(window, { key: "F1" });
    expect(h.push).toHaveBeenCalledWith("/pos");
  });

  it("falls back to a plain-text title when a screen names no simple bar", () => {
    withSettings({ "pos.simple_mode": "true" });
    render(<PosShell title="Shift"><p>rows</p></PosShell>);
    expect(screen.getByRole("heading", { name: "Shift" })).toBeTruthy();
  });
});
