import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { explainPrintError, toastPrintFailed } from "./print";
import { useToastStore } from "@/store/toast";

// Owner's report, 22 Dec 2026: "No printers are set up. Open Printers from the app menu to add one." flashed past in the
// bottom corner and nobody knew what to do. A failed print now says what happened and what to do, in plain words.
describe("explainPrintError", () => {
  it("turns the desktop app's no-printer error into what to do, with the Printers window as the fix", () => {
    const r = explainPrintError({ via: "desktop", error: "No printers are set up. Open Printers from the app menu to add one." });
    expect(r.openPrinters).toBe(true);
    expect(r.text).toBe("No printer has been added on this computer yet, so nothing printed. Press Open Printers, add the receipt printer, then print again.");
  });
  it("reads desktop 0.6.1's own plain wording the same way", () => {
    const r = explainPrintError({ via: "desktop", error: "No printer has been added on this computer yet, so nothing printed. Open the EasAlpha menu, choose Printers and add the receipt printer, then print again." });
    expect(r).toEqual({ openPrinters: true, text: "No printer has been added on this computer yet, so nothing printed. Press Open Printers, add the receipt printer, then print again." });
  });
  it("on a tablet printing through another computer, sends the cashier to that computer's Printers", () => {
    const r = explainPrintError({ via: "server", error: "No printers are set up. Open Printers from the app menu to add one." });
    expect(r.openPrinters).toBe(false);
    expect(r.text).toBe("The computer that prints for this till has no printer added for this yet, so nothing printed. On that computer, open the EasAlpha menu, choose Printers and add the printer, then print again.");
    expect(explainPrintError({ via: "server", error: "Print server token missing or wrong. It is shown on the till under Printers; enter it in Admin, Settings, Print Server." }).text).toMatch(/^The print server refused this till \(Print server token missing or wrong/);
  });
  it("names the printer checks for any other desktop failure and keeps the reason for whoever helps", () => {
    const r = explainPrintError({ via: "desktop", error: "Paper out" });
    expect(r.openPrinters).toBe(true);
    expect(r.text).toBe("The printer did not print (Paper out). Check it is switched on, has paper and its cable or Wi-Fi is connected, then print again.");
  });
  it("cuts a very long technical reason short", () => {
    const r = explainPrintError({ via: "desktop", error: "x".repeat(400) });
    expect(r.text).toContain(`(${"x".repeat(117)}...)`);
    expect(r.text.length).toBeLessThan(260);
  });
  it("sends a print server failure to the computer with the printer, with no desktop button", () => {
    const r = explainPrintError({ via: "server", error: "Print server unreachable: Failed to fetch" });
    expect(r.openPrinters).toBe(false);
    expect(r.text).toBe("The print server did not take the job (Print server unreachable: Failed to fetch). Check the computer with the printer is switched on and the EasAlpha app is open on it. If it is, open the till from its usual web address, then print again.");
  });
  // Review of 22 Dec 2026: the print server answers 422 with its printer's own reason once it has taken the job, so the
  // advice is the printer's; a reason that merely mentions a "Token Printer" is not a wrong token.
  it("tells a tablet to check the printer, not the computer, when the computer that prints took the job and its printer failed", () => {
    const r = explainPrintError({ via: "server", status: 422, error: "Timed out after 5 s talking to the printer at 192.168.1.50:9100. Is it on and on the same network?" });
    expect(r.openPrinters).toBe(false);
    expect(r.text).toMatch(/^The printer did not print \(Timed out after 5 s talking to the printer/);
    expect(r.text).toMatch(/Check it is switched on, has paper and its cable or Wi-Fi is connected, then print again\.$/);
    expect(explainPrintError({ via: "server", status: 422, error: "Raw print to Token Printer failed: Cannot open printer 'Token Printer' (Windows error 1801)" }).text).toMatch(/^The printer did not print/);
  });
  it("reads the print server's status: 401 is the token, anything else the server itself", () => {
    expect(explainPrintError({ via: "server", status: 401, error: "Unauthorized" }).text).toMatch(/^The print server refused this till \(Unauthorized\)\. Copy the token/);
    expect(explainPrintError({ via: "server", status: 500, error: "boom" }).text).toBe("The print server did not take the job (boom). Check the computer with the printer is switched on and the EasAlpha app is open on it, then print again.");
    expect(explainPrintError({ via: "server", status: 422, error: "No printer has been added on this computer yet, so nothing printed." }).text).toMatch(/^The computer that prints for this till has no printer added/);
  });
  it("points a browser that cannot print at the desktop app or a print server", () => {
    expect(explainPrintError({ via: "browser", error: "No printer available" }).text).toBe("This browser could not print (No printer available). Print from the EasAlpha desktop app, or set a print server under Settings, Printers.");
  });
});

describe("toastPrintFailed", () => {
  beforeEach(() => useToastStore.setState({ toasts: [] }));
  afterEach(() => { delete window.easalphaDesktop; useToastStore.setState({ toasts: [] }); });

  it("on the desktop app, shows the error with an Open Printers button that opens the Printers window", () => {
    const openPrinterSettings = vi.fn();
    window.easalphaDesktop = { version: "0.5.0", print: vi.fn(), listPrinters: vi.fn(), openPrinterSettings, printServer: vi.fn() };
    toastPrintFailed("Could not print the slip", { via: "desktop", error: "No printers are set up. Open Printers from the app menu to add one." });
    const [t] = useToastStore.getState().toasts;
    expect(t).toMatchObject({ variant: "error", title: "Could not print the slip", description: expect.stringContaining("Press Open Printers"), action: { label: "Open Printers" } });
    t.action!.onClick();
    expect(openPrinterSettings).toHaveBeenCalledTimes(1);
  });
  it("offers no button where there is no desktop app to open", () => {
    toastPrintFailed("Could not print", { via: "server", error: "Print server replied 500" });
    expect(useToastStore.getState().toasts[0].action).toBeUndefined();
  });
});
