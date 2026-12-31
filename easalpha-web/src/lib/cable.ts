"use client";
// Minimal Action Cable client: subscribe to one channel and get its messages. Reconnects with backoff.
import { CABLE_URL } from "@/lib/api";

/** Action Cable pings every 3 seconds. After this long with nothing heard the connection is dead, though the browser may not say so for minutes. */
export const CABLE_SILENT_MS = 12_000;

export interface CableSubscription { close: () => void }

export function subscribe(channel: string, token: string, onMessage: (msg: Record<string, unknown>) => void, onStatus?: (s: "open" | "closed") => void, params: Record<string, string> = {}): CableSubscription {
  let ws: WebSocket | null = null;
  let closed = false;
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let heard = 0;
  let watch: ReturnType<typeof setInterval> | null = null;
  const identifier = JSON.stringify({ channel, ...params });

  // Lets go of the socket without waiting for its own close event, which a cut line can hold back for minutes: the
  // kitchen screen went on reading "Live" with no internet (31 Dec 2026 audit).
  const drop = () => {
    if (watch) { clearInterval(watch); watch = null; }
    const dead = ws;
    ws = null;
    if (!dead) return;
    dead.onopen = dead.onmessage = dead.onclose = dead.onerror = null;
    try { dead.close(); } catch {}
    onStatus?.("closed");
    schedule();
  };

  const connect = () => {
    if (closed) return;
    try {
      ws = new WebSocket(`${CABLE_URL}?token=${encodeURIComponent(token)}`);
    } catch {
      schedule();
      return;
    }
    heard = Date.now();
    if (watch) clearInterval(watch);
    watch = setInterval(() => { if (Date.now() - heard > CABLE_SILENT_MS) drop(); }, 3000);
    ws.onopen = () => {
      attempt = 0;
      ws?.send(JSON.stringify({ command: "subscribe", identifier }));
      onStatus?.("open");
    };
    ws.onmessage = (ev) => {
      heard = Date.now();
      try {
        const data = JSON.parse(ev.data as string) as { type?: string; identifier?: string; message?: Record<string, unknown> };
        if (data.type === "ping" || data.type === "welcome" || data.type === "confirm_subscription") return;
        if (data.type === "reject_subscription" || data.type === "disconnect") { drop(); return; }
        if (data.message && typeof data.message === "object") onMessage(data.message);
      } catch {}
    };
    ws.onclose = drop;
    ws.onerror = drop;
  };
  const schedule = () => {
    if (closed) return;
    attempt += 1;
    const wait = Math.min(30000, 1000 * 2 ** Math.min(attempt, 5));
    timer = setTimeout(connect, wait);
  };
  const offline = () => drop();
  if (typeof window !== "undefined") window.addEventListener("offline", offline);
  connect();
  return {
    close: () => {
      closed = true;
      if (timer) clearTimeout(timer);
      if (watch) clearInterval(watch);
      if (typeof window !== "undefined") window.removeEventListener("offline", offline);
      try { ws?.close(); } catch {}
    },
  };
}
