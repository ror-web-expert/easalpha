import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const sapi = vi.fn();
const replace = vi.fn();
let params = "";
vi.mock("@/components/super/api", () => ({ useSuperApi: () => sapi, superKey: (...p: unknown[]) => ["super", ...p] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }), useSearchParams: () => new URLSearchParams(params), usePathname: () => "/super/activity" }));

import { activityDetails } from "@/components/super/activity-details";
import SuperActivityPage from "./page";

const row = (over = {}) => ({ id: "1", action: "void", table_name: "orders", entity: "Orders", record_id: "r1", user_id: "u1", user_name: "Bilal", device_id: null, approved_by_user_id: null, approved_by_name: "Sana", before: { status: "open" }, after: { status: "voided" }, ip: null, occurred_at: "2026-12-31T10:00:00Z", business: { id: "b1", name: "Karachi Grill" }, branch_name: "Gulberg", device_name: "Counter 1", ...over });

beforeEach(() => {
  params = ""; replace.mockReset(); sapi.mockReset();
  sapi.mockImplementation((path: string, o?: { query: { by: string } }) => Promise.resolve(path.endsWith("/options")
    ? { sections: [{ table: "products", label: "Products" }], businesses: [{ id: "b1", name: "Karachi Grill" }, { id: "b2", name: "Lahore Tikka" }], actions: ["void"], action_labels: { void: "Void", store_open: "Store opened by EasAlpha" }, days: 30 }
    : { data: [o?.query.by === "super" ? row({ id: "2", action: "store_open", user_name: "Hina" }) : row()], next_cursor: null }));
});
const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><SuperActivityPage /></QueryClientProvider>);
const asked = () => sapi.mock.calls.filter((c) => c[0] === "/super/activity").at(-1)![1].query;

describe("super admin Activity", () => {
  it("lists every store's activity with the store, who did it and who approved it", async () => {
    show();
    expect(await screen.findByText("Bilal")).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Karachi Grill" })).toBeInTheDocument();
    expect(screen.getByText("Sana")).toBeInTheDocument();
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Date and time", "Store", "Location", "Done by", "Action performed", "Section", "Item or details", "Approved by"]);
    expect(screen.getByText("Gulberg")).toBeInTheDocument();
    expect(screen.getByText("Counter 1")).toBeInTheDocument();
    fireEvent.change(await screen.findByLabelText("Section"), { target: { value: "products" } });
    await waitFor(() => expect(asked()).toMatchObject({ by: "stores", business_id: "" }));
    await screen.findByRole("option", { name: "Lahore Tikka" });
    fireEvent.change(screen.getByLabelText("Store"), { target: { value: "b2" } });
    expect(replace).toHaveBeenCalledWith("/super/activity?business_id=b2");
  });
  it("asks for one store from the address, and for the super admins' own actions on their tab", async () => {
    params = "business_id=b1";
    show();
    await screen.findByText("Bilal");
    expect(asked()).toMatchObject({ business_id: "b1" });
    fireEvent.click(screen.getByText("Super admin"));
    await waitFor(() => expect(asked()).toMatchObject({ by: "super", business_id: "b1" }));
    expect(await screen.findByText("Hina")).toBeInTheDocument();
    expect(screen.getByText("Store opened by EasAlpha")).toBeInTheDocument();
  });
  it("names a product that was added, with its price", () => {
    expect(activityDetails({ before: null, after: { name: "Zinger Burger", base_price_minor: 45000 } })).toBe("Zinger Burger · Rs 450");
    expect(activityDetails({ before: null, after: { id: "o1", total_minor: 99000 } })).toBe("Rs 990");
    expect(activityDetails({ before: { name: "a" }, after: { name: "b" } })).toBe("Changed name");
  });
});
