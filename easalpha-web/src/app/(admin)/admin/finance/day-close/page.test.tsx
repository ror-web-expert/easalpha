import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { DayCloseStatus, Session } from "@/lib/types";
import { api } from "@/lib/api";
import { useAuthStore } from "@/store/auth";

// 29 Dec 2026 review (screens-money-0): the Day close page opened on the browser's calendar date. Between midnight and
// the day end (02:01) that is a day that has not started: it read "Ready to lock" with nothing in it, the lock was
// accepted, and the next morning every sale was refused.
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));

import DayClosePage from "./page";

const status = (day: string, locked = false): DayCloseStatus => ({
  business_day: day, locked, locked_at: locked ? "2026-12-29T19:30:00Z" : null, reopened_at: null, shifts: { total: 0, open: 0, unsettled: 0 }, open_orders: 0, drafts: 0, ready: true,
  summary: { orders: 0, paid: 0, voided: 0, net_sales_minor: 0, discount_minor: 0, tax_minor: 0, by_payment_method: {}, refunds_minor: 0, shifts: [] },
});
const calls: { path: string; method?: string; day?: string }[] = [];
let lockedDays: string[] = [];

beforeEach(() => {
  calls.length = 0;
  lockedDays = [];
  // Half past midnight on 30 Dec, on this machine's clock: the branch's day runs until 02:01, so it is still 29 Dec.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 30, 0, 30));
  useAuthStore.setState({ session: { branch: { id: "b1", day_end_time: "02:01" } } as unknown as Session });
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation((async (path: string, opts: { method?: string; body?: { business_day?: string }; query?: { business_day?: string } } = {}) => {
    const day = opts.query?.business_day ?? opts.body?.business_day ?? "";
    calls.push({ path, method: opts.method, day });
    return status(day, lockedDays.includes(day));
  }) as typeof api);
});
afterEach(() => { cleanup(); vi.useRealTimers(); useAuthStore.setState({ session: null }); });

const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><DayClosePage /></QueryClientProvider>);
const dayInput = () => screen.getByLabelText("Business day");

describe("the Day close page", () => {
  it("opens on the branch's business day after midnight, and locks that day", async () => {
    show();
    expect(dayInput()).toHaveValue("2026-12-29");
    fireEvent.click(await screen.findByRole("button", { name: /Lock day/ }));
    await waitFor(() => expect(calls.find((c) => c.method === "POST")).toEqual({ path: "/day_close/lock", method: "POST", day: "2026-12-29" }));
    expect(calls.filter((c) => c.path === "/day_close").map((c) => c.day)).not.toContain("2026-12-30");
  });

  it("does not offer to lock a day that has not started, and says why", async () => {
    show();
    await screen.findByRole("button", { name: /Lock day/ });
    fireEvent.change(dayInput(), { target: { value: "2026-12-30" } });
    await waitFor(() => expect(calls.some((c) => c.path === "/day_close" && c.day === "2026-12-30")).toBe(true));
    const lock = await screen.findByRole("button", { name: /Lock day/ });
    await waitFor(() => expect(lock).toBeDisabled());
    expect(document.body.textContent).toContain("30 Dec 2026 has not started yet, so it cannot be locked. The business day is 29 Dec 2026.");
  });

  it("still lets a day that was locked ahead of time be reopened", async () => {
    lockedDays = ["2026-12-30"];
    show();
    fireEvent.change(dayInput(), { target: { value: "2026-12-30" } });
    expect(await screen.findByRole("button", { name: /Reopen day/ })).toBeEnabled();
    expect(document.body.textContent).not.toContain("has not started yet");
  });
});
