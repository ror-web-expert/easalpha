import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { LocalOrder } from "@/lib/db";
import { useReadyAlert } from "./orders-feed";

const row = (over: Partial<LocalOrder>) => ({ id: "o-1", status: "preparing", ready_at: null, ...over }) as LocalOrder;
const now = () => new Date().toISOString();

describe("useReadyAlert (30 Dec 2026)", () => {
  const run = (first: LocalOrder[]) => { const cb = vi.fn(); const r = renderHook(({ rows }) => useReadyAlert(rows, cb), { initialProps: { rows: first } }); return { cb, next: (rows: LocalOrder[]) => r.rerender({ rows }) }; };

  it("tells once when the kitchen finishes an order the till was waiting for, paid or not", () => {
    const { cb, next } = run([row({}), row({ id: "o-2", status: "paid" })]);
    expect(cb).not.toHaveBeenCalled();
    const ready = [row({ status: "ready", ready_at: now() }), row({ id: "o-2", status: "paid", ready_at: now() })];
    next(ready);
    next([...ready]);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb.mock.calls[0][0].map((o: LocalOrder) => o.id)).toEqual(["o-1", "o-2"]);
  });

  it("stays silent for one ready long ago, one completed by the cashier and one cancelled", () => {
    const { cb, next } = run([row({}), row({ id: "o-2" }), row({ id: "o-3" })]);
    next([row({ status: "ready", ready_at: new Date(Date.now() - 600_000).toISOString() }), row({ id: "o-2", status: "closed" }), row({ id: "o-3", status: "voided", ready_at: now() })]);
    expect(cb).not.toHaveBeenCalled();
  });
});
