import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import type { Session } from "@/lib/types";
import { useAuthStore } from "@/store/auth";
import { DateRangePicker, useBusinessToday } from "./page";

// The branch day ends at 02:01, so 01:30 on 22 Dec still belongs to 21 Dec: the date the API files orders under.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 22, 1, 30));
  useAuthStore.setState({ session: { branch: { id: "b1", day_end_time: "02:01" } } as unknown as Session });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  useAuthStore.setState({ session: null });
});

function pick(preset: string) {
  const onChange = vi.fn();
  render(<DateRangePicker value={{ from: "", to: "" }} onChange={onChange} />);
  fireEvent.change(screen.getByLabelText("Date preset"), { target: { value: preset } });
  return onChange.mock.calls[0][0];
}

describe("business day in the admin", () => {
  it("is still the previous date before the branch's day end time, and the calendar date after it", () => {
    expect(renderHook(() => useBusinessToday()).result.current).toBe("2026-12-21");
    vi.setSystemTime(new Date(2026, 11, 22, 2, 30));
    expect(renderHook(() => useBusinessToday()).result.current).toBe("2026-12-22");
  });

  it("falls back to the calendar date when the branch has no day end time", () => {
    useAuthStore.setState({ session: { branch: { id: "b1", day_end_time: null } } as unknown as Session });
    expect(renderHook(() => useBusinessToday()).result.current).toBe("2026-12-22");
  });

  it("counts every date preset back from the business day", () => {
    expect(pick("Today")).toEqual({ from: "2026-12-21", to: "2026-12-21" });
    cleanup();
    expect(pick("Yesterday")).toEqual({ from: "2026-12-20", to: "2026-12-20" });
    cleanup();
    expect(pick("Last 7 days")).toEqual({ from: "2026-12-15", to: "2026-12-21" });
    cleanup();
    expect(pick("Last 30 days")).toEqual({ from: "2026-11-22", to: "2026-12-21" });
    cleanup();
    expect(pick("This month")).toEqual({ from: "2026-12-01", to: "2026-12-21" });
  });
});
