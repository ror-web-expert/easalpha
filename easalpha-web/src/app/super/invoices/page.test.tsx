import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useSuperStore } from "@/store/super";
import { useToastStore } from "@/store/toast";

vi.mock("next/navigation", () => ({ usePathname: () => "/super/invoices", useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams(), useParams: () => ({}) }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));

import SuperInvoicesPage from "./page";

// 29 Dec 2026 check: "Run billing lifecycle" runs every business, where a business that fails is only logged. The
// API answered 204 and the page said "Billing lifecycle ran" while some businesses were not reminded, invoiced or
// moved. The API now names them and the page must say so.
function show(runAnswer: unknown) {
  vi.mocked(api).mockImplementation(async (path: string) => (path === "/super/billing/run_lifecycle" ? runAnswer : { data: [], next_cursor: null }) as never);
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><SuperInvoicesPage /></QueryClientProvider>);
}

async function runLifecycle() {
  fireEvent.click(screen.getByRole("button", { name: /Run billing lifecycle/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Run now" }));
  await waitFor(() => expect(useToastStore.getState().toasts).toHaveLength(1));
  return useToastStore.getState().toasts[0];
}

beforeEach(() => {
  useSuperStore.setState({ token: "super-token", admin: null, hydrated: true });
  useToastStore.setState({ toasts: [] });
  vi.mocked(api).mockReset();
});
afterEach(() => { cleanup(); useSuperStore.setState({ token: null }); useToastStore.setState({ toasts: [] }); });

describe("Super invoices page, Run billing lifecycle", () => {
  it("names the businesses whose step failed instead of saying it ran", async () => {
    show({ failed: [{ id: "b1", name: "Lahore Tikka", error: "ActiveRecord::RecordInvalid: Validation failed" }, { id: "b3", name: "Third Cafe", error: "ActiveRecord::RecordInvalid: Validation failed" }] });
    const toast = await runLifecycle();
    expect(toast.variant).toBe("error");
    expect(toast.title).toBe("The billing lifecycle failed for 2 businesses");
    expect(toast.description).toContain("Lahore Tikka, Third Cafe");
    expect(toast.description).toContain("ActiveRecord::RecordInvalid: Validation failed");
    expect(toast.description).toContain("run the billing lifecycle again");
    expect(vi.mocked(api).mock.calls.some(([path, opts]) => path === "/super/billing/run_lifecycle" && opts?.method === "POST")).toBe(true);
  });

  it("says it ran when no business failed", async () => {
    show({ failed: [] });
    const toast = await runLifecycle();
    expect(toast).toMatchObject({ variant: "success", title: "Billing lifecycle ran" });
  });

  it("says it ran for an API that still answers with no content", async () => {
    show(undefined);
    const toast = await runLifecycle();
    expect(toast).toMatchObject({ variant: "success", title: "Billing lifecycle ran" });
  });
});
