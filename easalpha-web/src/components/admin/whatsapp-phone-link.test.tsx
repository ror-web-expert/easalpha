import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PhoneLinkPanel, type PhoneLink } from "./whatsapp-phone-link";

// 29 Dec 2026 review: what the connection card of a linked phone shows and offers in each state.
const link = (over: Partial<PhoneLink>): PhoneLink => ({ status: "disconnected", qr: null, phone: null, connected_at: null, last_error: null, linked: false, gateway_configured: true, ...over });
const show = (c: PhoneLink) => {
  const on = { onStart: vi.fn(), onLogout: vi.fn(), onRetry: vi.fn() };
  render(<PhoneLinkPanel c={c} whose="the shop's WhatsApp" {...on} />);
  return on;
};
const buttons = () => screen.getAllByRole("button").map((b) => b.textContent);

afterEach(cleanup);

describe("PhoneLinkPanel", () => {
  it("offers Start pairing when no phone is linked", () => {
    const on = show(link({}));
    expect(screen.getByText("No phone is linked. Start pairing, then scan the code with the shop's WhatsApp.")).toBeTruthy();
    expect(buttons()).toEqual(["Start pairing"]);
    fireEvent.click(screen.getByRole("button", { name: "Start pairing" }));
    expect(on.onStart).toHaveBeenCalledTimes(1);
  });

  it("says why the last pairing ended, and lets the owner start again", () => {
    show(link({ last_error: "The code ran out before it was scanned. Start pairing for a new one." }));
    expect(screen.getByText("The code ran out before it was scanned. Start pairing for a new one.")).toBeTruthy();
    expect(buttons()).toEqual(["Start pairing"]);
  });

  it("shows the code and a way to cancel while it waits for the scan", () => {
    const on = show(link({ status: "qr", qr: "data:image/png;base64,AAAA" }));
    expect(screen.getByAltText("WhatsApp pairing code").getAttribute("src")).toBe("data:image/png;base64,AAAA");
    expect(buttons()).toEqual(["Waiting for the phone", "Cancel"]);
    expect((screen.getByRole("button", { name: "Waiting for the phone" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(on.onLogout).toHaveBeenCalledTimes(1);
  });

  it("names the number once connected and offers only Disconnect", () => {
    show(link({ status: "connected", linked: true, phone: "+923001234567", connected_at: "2026-12-29T10:00:00Z" }));
    expect(screen.getByText("+923001234567")).toBeTruthy();
    expect(screen.getByText(/even while the phone is off/)).toBeTruthy();
    expect(buttons()).toEqual(["Disconnect"]);
  });

  // The fault: this state read "Not connected" with a Start pairing button, and a second start opened a second connection.
  it("reads reconnecting for a linked phone that lost its connection, with no Start pairing", () => {
    show(link({ status: "connecting", linked: true, last_error: "The connection to WhatsApp closed (408). Reconnecting." }));
    expect(screen.getByText(/the server is opening it again by itself/)).toBeTruthy();
    expect(screen.getByText("The connection to WhatsApp closed (408). Reconnecting.")).toBeTruthy();
    expect(buttons()).toEqual(["Disconnect"]);
  });

  it("stays on Connecting between the scan and the connection", () => {
    show(link({ status: "connecting", linked: true }));
    expect(screen.getByText("The phone is linked and the connection to WhatsApp is opening. This takes a few seconds.")).toBeTruthy();
    expect(buttons()).toEqual(["Disconnect"]);
  });

  it("offers Connect again and Disconnect when a linked phone was stopped", () => {
    const on = show(link({ linked: true, last_error: "Another connection took over this WhatsApp link. Press Connect again." }));
    expect(screen.getByText("Another connection took over this WhatsApp link. Press Connect again.")).toBeTruthy();
    expect(buttons()).toEqual(["Connect again", "Disconnect"]);
    fireEvent.click(screen.getByRole("button", { name: "Connect again" }));
    expect(on.onStart).toHaveBeenCalledTimes(1);
  });

  it("asks the server again, not for a new pairing, when the gateway cannot be reached", () => {
    const on = show(link({ status: "unavailable", last_error: "Gateway unreachable: connection refused" }));
    expect(buttons()).toEqual(["Try again"]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(on.onRetry).toHaveBeenCalledTimes(1);
    expect(on.onStart).not.toHaveBeenCalled();
  });

  it("says linking is not set up on the server, with nothing to press", () => {
    show(link({ status: "unavailable", gateway_configured: false, last_error: "Gateway not configured: set WHATSAPP_GATEWAY_URL" }));
    expect(screen.getByText(/The phone gateway is not configured on the server/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Try again" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText("Gateway not configured: set WHATSAPP_GATEWAY_URL")).toBeNull();
  });
});
