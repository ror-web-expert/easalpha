import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Session } from "@/lib/types";
import { api } from "@/lib/api";
import { useAuthStore } from "@/store/auth";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/inventory/stock-actions/new", useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams(), useParams: () => ({}) }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));

import NewStockActionPage from "./page";

// 29 Dec 2026 review (inventory-screens-7): the branch's day ends at 02:01, so at 00:40 on 30 Dec the business day is
// still 29 Dec. The form offered 30 Dec, the calendar date, as the posting date, allowed it and showed no warning; the
// server then refused the post with "The posting date cannot be after today". Closing waste is entered at that hour.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 30, 0, 40));
  useAuthStore.setState({ session: { access_token: "t", refresh_token: "r", permissions: ["stock.actions"], branch: { id: "b1", day_end_time: "02:01" } } as unknown as Session });
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation(async (path: string) => (path.startsWith("/inventory_settings") ? { counting_open: true, day_lock_date: null } : { data: [] }) as never);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  useAuthStore.setState({ session: null });
});

function postingDate(): HTMLInputElement {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><NewStockActionPage /></QueryClientProvider>);
  return screen.getByLabelText("Posting date") as HTMLInputElement;
}

describe("New stock action, posting date", () => {
  it("starts on the business day, not the calendar date, before the branch's day end", () => {
    const input = postingDate();
    expect(input.value).toBe("2026-12-29");
    expect(input.max).toBe("2026-12-29");
  });

  it("says so when the calendar date is picked while the business day is still yesterday", () => {
    const input = postingDate();
    expect(screen.queryByText("The posting date cannot be after today.")).toBeNull();
    fireEvent.change(input, { target: { value: "2026-12-30" } });
    expect(screen.getByText("The posting date cannot be after today.")).toBeInTheDocument();
  });

  it("is the calendar date once the day has ended", () => {
    vi.setSystemTime(new Date(2026, 11, 30, 2, 30));
    const input = postingDate();
    expect(input.value).toBe("2026-12-30");
    expect(input.max).toBe("2026-12-30");
  });
});
