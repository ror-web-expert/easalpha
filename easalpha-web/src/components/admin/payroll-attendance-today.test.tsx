import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AttendanceDay, AttendanceToday } from "@/lib/types";
import { api } from "@/lib/api";

// 29 Dec 2026 review (payroll-screens-6): with an earlier business day chosen on the Today tab, Check in and Manual
// check out still acted on the present moment. Ali, not in today, got a row for today that was absent by the hour the
// button was pressed (a day's pay); Bano, in since 10:00 today, was checked out; and the day shown did not change.
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));

import { TodayTab } from "./payroll-attendance";

const TODAY = "2026-10-06", EARLIER = "2026-10-05";
const counters = { scans: 0, currently_in: 0, checked_out: 0, not_checked_in: 0, late: 0, half_day: 0, absent: 0 };
const open = (day: string): AttendanceDay => ({
  id: `a-${day}`, employee_id: "e-bano", employee_name: "Bano", business_day: day, checked_in_at: `${day}T05:00:00Z`, checked_out_at: null, source: "manual", late_minutes: 0, worked_minutes: 0, overtime_minutes: 0,
  missing_punch: false, auto_closed: false, fine_minor: 0, status: "present", note: null, marked_by_membership_id: null,
} as unknown as AttendanceDay);
const dayOf = (day: string): AttendanceToday => ({ business_day: day, counters, data: [open(day)], not_checked_in: [{ id: "e-ali", name: "Ali", designation: "Cook" }] });

const calls: { path: string; method?: string; body?: Record<string, unknown> }[] = [];
beforeEach(() => {
  calls.length = 0;
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation((async (path: string, opts: { method?: string; body?: Record<string, unknown>; query?: Record<string, string | undefined> } = {}) => {
    calls.push({ path, method: opts.method, body: opts.body });
    if (path === "/attendance/today") return dayOf(opts.query?.business_day ?? TODAY);
    if (path === "/attendance/scan") return { result: "check_in", message: "Check in", attendance: { ...open(TODAY), status: "present" }, employee: { id: "e-ali", name: "Ali" } };
    return {};
  }) as typeof api);
});
afterEach(cleanup);

const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TodayTab hideCounters /></QueryClientProvider>);
const posts = () => calls.filter((c) => c.method === "POST").map((c) => c.path);
// Picks a day and waits for that day's list (the tab shows a loader, without Ali, while it is fetched).
async function pick(day: string) {
  fireEvent.change(screen.getByLabelText("Business day"), { target: { value: day } });
  await waitFor(() => expect(screen.getByLabelText("Business day")).toHaveValue(day));
  await screen.findByText("Ali");
}

describe("the attendance Today tab", () => {
  it("offers Check in and Manual check out on the business day that is running", async () => {
    show();
    expect(await screen.findByRole("button", { name: /Check in/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Manual check out/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Check in/ }));
    await waitFor(() => expect(posts()).toContain("/attendance/scan"));
  });

  it("offers only Mark on an earlier day, and says why", async () => {
    show();
    await screen.findByRole("button", { name: /Check in/ });
    await pick(EARLIER);
    expect(screen.queryByRole("button", { name: /Check in/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Manual check out/ })).toBeNull();
    expect(document.body.textContent).toContain("Check in and check out work on the current business day only");

    // Mark still records the day that is shown.
    const ali = screen.getByText("Ali").closest("div.flex") as HTMLElement;
    fireEvent.click(within(ali).getByRole("button", { name: /Mark/ }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Mark" }));
    await waitFor(() => expect(calls.find((c) => c.path === "/attendance/mark")?.body).toMatchObject({ employee_id: "e-ali", business_day: EARLIER }));
    expect(posts()).not.toContain("/attendance/scan");
    expect(posts()).not.toContain("/attendance/check_out");
  });

  it("offers them again when the current day is picked by its date", async () => {
    show();
    await screen.findByRole("button", { name: /Check in/ });
    await pick(EARLIER);
    expect(screen.queryByRole("button", { name: /Check in/ })).toBeNull();
    await pick(TODAY);
    expect(screen.getByRole("button", { name: /Check in/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Manual check out/ })).toBeInTheDocument();
  });
});
