import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { rememberedTillScreen, rememberTillScreen, resumable, tillEntry, tillHome, tillLanding, useRememberTillScreen } from "./till-entry";

// Owner's report, 22 Dec 2026: the desktop app's Reload sent the simple till to the menu, from Home and from Orders.
const SIMPLE = { "pos.simple_mode": "true" };

afterEach(() => { sessionStorage.clear(); window.history.replaceState(null, "", "/"); });

describe("where a till opens", () => {
  it("lands the simple till on Home unless its start screen is the menu, the classic till on Sell", () => {
    expect(tillLanding(SIMPLE)).toBe("/pos/home");
    expect(tillLanding({ ...SIMPLE, "pos.simple_mode.start": "home" })).toBe("/pos/home");
    expect(tillLanding({ ...SIMPLE, "pos.simple_mode.start": "menu" })).toBe("/pos");
    expect(tillLanding({ "pos.simple_mode": "false" })).toBe("/pos");
    expect(tillLanding(undefined)).toBe("/pos");
  });

  it("keeps Home as the simple till's hub whatever its start screen", () => {
    expect(tillHome({ ...SIMPLE, "pos.simple_mode.start": "menu" })).toBe("/pos/home");
    expect(tillHome({})).toBe("/pos");
  });

  it("comes back to any till page or the kitchen display, never the PIN pad, pairing or another app", () => {
    for (const ok of ["/pos", "/pos/home", "/pos/orders?show=unpaid", "/pos/orders?focus=o-1", "/pos/delivery", "/kitchen", "/pos?order=o-1&pay=1"]) expect(resumable(ok), ok).toBe(true);
    for (const no of [null, "", "/pos/pin", "/pos/pair", "/pos/pin?x=1", "/admin", "/setup", "/kitchen/extra", "/position", "//evil.test/pos", "https://evil.test/pos"]) expect(resumable(no), String(no)).toBe(false);
  });

  it("prefers the page it was on before a reload, else its first screen", () => {
    expect(tillEntry(SIMPLE, "/pos/orders?show=unpaid")).toBe("/pos/orders?show=unpaid");
    expect(tillEntry(SIMPLE, null)).toBe("/pos/home");
    expect(tillEntry(SIMPLE, "/admin")).toBe("/pos/home");
    expect(tillEntry({}, "/pos/pin")).toBe("/pos");
  });

  it("notes the page as it unloads, and forgets it on a page that is not worth coming back to", () => {
    window.history.replaceState(null, "", "/pos/orders?show=unpaid");
    rememberTillScreen();
    expect(rememberedTillScreen()).toBe("/pos/orders?show=unpaid");
    window.history.replaceState(null, "", "/pos/pin");
    rememberTillScreen();
    expect(rememberedTillScreen()).toBeNull();
  });

  it("ignores a stored value that is not a till page", () => {
    sessionStorage.setItem("easalpha.till.screen", "https://evil.test/");
    expect(rememberedTillScreen()).toBeNull();
  });

  it("the till's root notes the page on pagehide (the desktop app's Reload), and stops when it unmounts", () => {
    const hook = renderHook(() => useRememberTillScreen());
    window.history.replaceState(null, "", "/pos/home");
    window.dispatchEvent(new Event("pagehide"));
    expect(rememberedTillScreen()).toBe("/pos/home");
    hook.unmount();
    window.history.replaceState(null, "", "/pos/delivery");
    window.dispatchEvent(new Event("pagehide"));
    expect(rememberedTillScreen()).toBe("/pos/home");
  });
});
