import { afterEach, describe, expect, it, vi } from "vitest";
import { useDeviceStore } from "@/store/device";
import { tellDesktopBusinessName, tellDesktopShiftClosed, watchDesktopTitle } from "./desktop-shell";

// Desktop app 0.7.0: the till tells the app whose it is (the window's title) and that a shift was just closed (the
// app then asks "Update now?" when a new version is waiting). A browser till, or an older app, has neither call.
type Bridge = { setBusinessName?: (n: string) => void; shiftClosed?: () => Promise<boolean> };
const setBridge = (b: Bridge | undefined) => { (window as unknown as { easalphaDesktop?: Bridge }).easalphaDesktop = b; };

afterEach(() => {
  setBridge(undefined);
  useDeviceStore.setState({ business: null });
});

describe("what the till tells the desktop app", () => {
  it("does nothing in a browser or on an app before 0.7.0", () => {
    setBridge(undefined);
    expect(() => { tellDesktopShiftClosed(); tellDesktopBusinessName("Sky Cafe"); }).not.toThrow();
    setBridge({});
    expect(() => { tellDesktopShiftClosed(); tellDesktopBusinessName("Sky Cafe"); }).not.toThrow();
  });

  it("says a shift was closed, and a failing app never fails the close", async () => {
    const shiftClosed = vi.fn().mockResolvedValue(true);
    setBridge({ shiftClosed });
    tellDesktopShiftClosed();
    expect(shiftClosed).toHaveBeenCalledTimes(1);

    setBridge({ shiftClosed: vi.fn().mockRejectedValue(new Error("This page may not use the EasAlpha desktop app.")) });
    expect(() => tellDesktopShiftClosed()).not.toThrow();
    setBridge({ shiftClosed: () => { throw new Error("gone"); } });
    expect(() => tellDesktopShiftClosed()).not.toThrow();
    await Promise.resolve();
  });

  it("names the business once per change, and follows the pairing", () => {
    const setBusinessName = vi.fn();
    setBridge({ setBusinessName });
    tellDesktopBusinessName(" Sky Cafe ");
    tellDesktopBusinessName("Sky Cafe");
    expect(setBusinessName.mock.calls).toEqual([["Sky Cafe"]]);

    watchDesktopTitle();
    useDeviceStore.setState({ business: { id: "b1", name: "Demo Cafe" } as never });
    expect(setBusinessName).toHaveBeenLastCalledWith("Demo Cafe");
    // Unpaired: the title goes back to plain "EasAlpha POS".
    useDeviceStore.setState({ business: null });
    expect(setBusinessName).toHaveBeenLastCalledWith("");
  });
});
