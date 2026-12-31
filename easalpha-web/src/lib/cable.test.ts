import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CABLE_SILENT_MS, subscribe } from "./cable";

class FakeSocket {
  static all: FakeSocket[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  close = vi.fn(); // a cut line: the browser never answers with a close event
  send = vi.fn();
  constructor() { FakeSocket.all.push(this); }
}

// 31 Dec 2026 audit: the kitchen screen read "Live" long after its internet had gone.
describe("a live connection that goes silent", () => {
  beforeEach(() => { vi.useFakeTimers(); FakeSocket.all = []; vi.stubGlobal("WebSocket", FakeSocket); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  const start = () => {
    const status: string[] = [];
    const sub = subscribe("KitchenChannel", "t", () => {}, (s) => status.push(s));
    FakeSocket.all[0].onopen?.();
    return { status, sub };
  };

  it("is closed and tried again once the pings stop", () => {
    const { status, sub } = start();
    vi.advanceTimersByTime(CABLE_SILENT_MS + 3000);
    expect(status).toEqual(["open", "closed"]);
    vi.advanceTimersByTime(3000);
    expect(FakeSocket.all).toHaveLength(2);
    sub.close();
  });

  it("stays open while the pings arrive", () => {
    const { status, sub } = start();
    for (let i = 0; i < 20; i++) { vi.advanceTimersByTime(3000); FakeSocket.all[0].onmessage?.({ data: '{"type":"ping"}' }); }
    expect(status).toEqual(["open"]);
    sub.close();
  });

  it("is closed at once when the browser says it is offline, and not tried again after close()", () => {
    const { status, sub } = start();
    window.dispatchEvent(new Event("offline"));
    expect(status).toEqual(["open", "closed"]);
    sub.close();
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(1);
  });
});
