import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PaymentMethod } from "@/lib/types";

const h = vi.hoisted(() => ({ state: {} as Record<string, unknown>, receive: vi.fn(), balance: vi.fn() }));
vi.mock("@/store/catalog", () => ({ useCatalogStore: (sel: (s: Record<string, unknown>) => unknown) => sel(h.state) }));
vi.mock("@/lib/customer-payments", () => ({ receiveCustomerPayment: (...a: unknown[]) => h.receive(...a), accountPaymentReceipt: () => ({}) }));
vi.mock("@/lib/api", async (real) => ({ ...(await real<typeof import("@/lib/api")>()), api: (...a: unknown[]) => h.balance(...a) }));
vi.mock("@/lib/print", () => ({ printJob: async () => ({ ok: true }), paymentReceiptLines: () => [] }));
vi.mock("@/components/approval", () => ({ useApproval: () => ({ run: (fn: () => Promise<unknown>) => fn(), dialog: null }) }));

import { ReceivePaymentDialog } from "./receive-payment";
import { useSyncStore } from "@/store/sync";
import { ApiError } from "@/lib/api";

const method = (code: string, kind: string, name: string, works_offline: boolean): PaymentMethod =>
  ({ id: `m-${code}`, code, name, kind, payment_account_id: null, active: true, works_offline, needs_reference: false, sort_order: 0 }) as PaymentMethod;
const methods = () => [method("cash", "cash", "Cash", true), method("bank", "bank", "Bank transfer", false)];
const sadia = { id: "c-1", name: "Sadia Akhtar", khata_no: "32", balance_minor: 500000 } as never;
const dialog = () => <ReceivePaymentDialog open onClose={() => {}} customer={sadia} />;

beforeEach(() => {
  h.receive.mockReset();
  h.balance.mockReset().mockResolvedValue({ balance_minor: 500000 });
  h.state = { paymentMethods: methods(), catalog: { business: { currency: "PKR", settings: {} } } };
  useSyncStore.setState({ status: "online" });
});

describe("Receive payment while the method list refreshes (web-till#8)", () => {
  // Every background refresh (a new array) or the till going offline reset the form: Rs 0, no reference, back to cash.
  it("keeps the method, the amount and the reference through a refresh of the list", async () => {
    const { rerender } = render(dialog());
    await act(async () => {});
    fireEvent.change(screen.getByLabelText("Method"), { target: { value: "bank" } });
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "5000" } });
    fireEvent.change(screen.getByLabelText("Reference (required)"), { target: { value: "IBFT-7781" } });
    h.state = { ...h.state, paymentMethods: methods() };
    rerender(dialog());
    expect(screen.getByLabelText("Method")).toHaveValue("bank");
    expect(screen.getByLabelText("Amount")).toHaveValue(5000);
    expect(screen.getByLabelText("Reference (required)")).toHaveValue("IBFT-7781");
  });

  it("falls back to cash, keeping the amount, when the chosen method needs the internet and the till goes offline", async () => {
    render(dialog());
    await act(async () => {}); // the balance is read first
    fireEvent.change(screen.getByLabelText("Method"), { target: { value: "bank" } });
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "5000" } });
    act(() => useSyncStore.setState({ status: "offline" }));
    expect(screen.getByLabelText("Method")).toHaveValue("cash");
    expect(screen.getByLabelText("Amount")).toHaveValue(5000);
  });

  it("sends the same payment id on a retry after a refresh", async () => {
    h.receive.mockRejectedValue(new ApiError("server", "Something went wrong", 500));
    const { rerender } = render(dialog());
    await act(async () => {});
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "5000" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Receive Rs 5,000/ })); });
    h.state = { ...h.state, paymentMethods: methods() };
    rerender(dialog());
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Receive Rs 5,000/ })); });
    const ids = h.receive.mock.calls.map((c) => c[3]);
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
  });
});

// Owner's request, 30 Dec 2026: Rs 15,000 typed for a Rs 1,500 khata went through without a word.
describe("Receive payment above the khata", () => {
  it("says how much is extra and takes it only after a second yes", async () => {
    h.receive.mockResolvedValue({ offline: false, new_balance_minor: -4500000 });
    render(dialog());
    await act(async () => {}); // the balance is read first
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "50000" } });
    expect(screen.getByRole("alert")).toHaveTextContent("The khata owes Rs 5,000. Rs 45,000 extra would stay as an advance.");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Receive Rs 50,000" })); });
    expect(h.receive).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Receive Rs 50,000 anyway" })); });
    expect(h.receive).toHaveBeenCalledTimes(1);
  });

  it("asks nothing for the exact balance", async () => {
    h.receive.mockResolvedValue({ offline: false, new_balance_minor: 0 });
    render(dialog());
    await act(async () => {}); // the balance is read first
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "5000" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Receive Rs 5,000" })); });
    expect(h.receive).toHaveBeenCalledTimes(1);
  });
});

// Khata audit of 30 Dec 2026, findings 01, 02 and 05.
describe("Receive payment by the khata audit's rules", () => {
  it("checks the amount against the balance the server has now, not the row it was opened from", async () => {
    h.balance.mockResolvedValue({ balance_minor: 100000 });
    render(dialog());
    expect(screen.getByText("Reading the balance…")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "3000" } });
    expect(screen.getByRole("button", { name: "Receive Rs 3,000" })).toBeDisabled();
    await act(async () => {});
    expect(screen.getByRole("alert")).toHaveTextContent("The khata owes Rs 1,000.");
  });

  it("does not take a bank payment without its reference", async () => {
    render(dialog());
    await act(async () => {});
    fireEvent.change(screen.getByLabelText("Method"), { target: { value: "bank" } });
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "500" } });
    expect(screen.getByRole("button", { name: "Receive Rs 500" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Reference (required)"), { target: { value: "TRX-1" } });
    expect(screen.getByRole("button", { name: "Receive Rs 500" })).toBeEnabled();
  });

  it("names the receipt that has the reference and records it only when told it is other money", async () => {
    h.receive.mockRejectedValueOnce(new ApiError("khata.reference_used", "Reference TRX-1 is already on receipt #2 of Ali.", 409)).mockResolvedValueOnce({ offline: false, new_balance_minor: 0 });
    render(dialog());
    await act(async () => {});
    fireEvent.change(screen.getByLabelText("Method"), { target: { value: "bank" } });
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "500" } });
    fireEvent.change(screen.getByLabelText("Reference (required)"), { target: { value: "TRX-1" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Receive Rs 500" })); });
    expect(screen.getByText("Reference TRX-1 is already on receipt #2 of Ali.")).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "It is other money, receive it" })); });
    expect(h.receive).toHaveBeenCalledTimes(2);
    expect(h.receive.mock.calls[1][4]).toBe(true);
  });
});
