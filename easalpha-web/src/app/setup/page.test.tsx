import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Owner's report, 22 Dec 2026: the desktop app (up to 0.6.1) opens /setup on Reload, and /setup sent every till to the
// menu. A till now opens where its PIN pad would send it, or the page it was on before the reload.
const h = vi.hoisted(() => ({ replace: vi.fn(), params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: h.replace, push: vi.fn() }), useSearchParams: () => h.params }));
vi.mock("next/image", () => ({ default: (p: { alt: string }) => <span role="img" aria-label={p.alt} /> }));
vi.mock("@/components/rider/store", () => {
  const state = { hydrated: true, deviceToken: null };
  const useRiderStore = Object.assign((sel: (s: typeof state) => unknown) => sel(state), { persist: { rehydrate: () => {} } });
  return { useRiderStore };
});

import SetupPage from "./page";
import { useDeviceStore } from "@/store/device";
import { useCatalogStore } from "@/store/catalog";

/** A paired machine of this kind whose saved catalogue carries these settings. */
const paired = (kind: string, settings: Record<string, unknown> = {}) => {
  useDeviceStore.setState({ hydrated: true, deviceToken: "device-token", device: { kind, name: "Counter 1" } as never });
  useCatalogStore.setState({ loadLocal: async () => { useCatalogStore.setState({ catalog: { business: { settings } } as never, loaded: true }); } });
};

beforeEach(() => { h.replace.mockReset(); h.params = new URLSearchParams(); sessionStorage.clear(); });
afterEach(() => { cleanup(); useDeviceStore.setState({ deviceToken: null, device: null }); useCatalogStore.setState({ catalog: null, loaded: false }); });

describe("/setup on a machine that is already set up", () => {
  it("opens the simple till on Home, as its PIN pad does", async () => {
    paired("till", { "pos.simple_mode": "true" });
    render(<SetupPage />);
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith("/pos/home"));
  });

  it("brings a till back to the page it was on when the desktop app's Reload opened /setup", async () => {
    paired("till", { "pos.simple_mode": "true" });
    sessionStorage.setItem("easalpha.till.screen", "/pos/orders?show=unpaid");
    render(<SetupPage />);
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith("/pos/orders?show=unpaid"));
    expect(h.replace).toHaveBeenCalledTimes(1);
  });

  it("opens the classic till, and a simple till whose start screen is the menu, on the Sell screen", async () => {
    paired("tablet", {});
    render(<SetupPage />);
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith("/pos"));
    cleanup(); h.replace.mockReset();
    paired("till", { "pos.simple_mode": "true", "pos.simple_mode.start": "menu" });
    render(<SetupPage />);
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith("/pos"));
  });

  it("still opens a kitchen screen on the kitchen display, whatever the till noted", async () => {
    paired("kitchen");
    sessionStorage.setItem("easalpha.till.screen", "/pos/orders");
    render(<SetupPage />);
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith("/kitchen"));
  });

  it("goes to its first screen when the saved catalogue cannot be read", async () => {
    paired("till");
    useCatalogStore.setState({ loadLocal: async () => { throw new Error("no IndexedDB"); } });
    render(<SetupPage />);
    await waitFor(() => expect(h.replace).toHaveBeenCalledWith("/pos"));
  });

  it("sets the machine up again with ?again=1 instead of forwarding", async () => {
    paired("till", { "pos.simple_mode": "true" });
    h.params = new URLSearchParams("again=1");
    render(<SetupPage />);
    expect(await screen.findByLabelText(/email/i)).toBeTruthy();
    expect(h.replace).not.toHaveBeenCalled();
  });
});
