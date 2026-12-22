import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { PaymentMethod } from "@/lib/types";
import type { Cart } from "@/store/cart";
import type { CartLine } from "@/lib/pricing";

const h = vi.hoisted(() => ({ state: {} as Record<string, unknown>, api: vi.fn() }));
vi.mock("@/store/catalog", () => ({ useCatalogStore: Object.assign((sel: (s: Record<string, unknown>) => unknown) => sel(h.state), { getState: () => h.state }) }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api: (...a: unknown[]) => h.api(...a) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

import { PaymentDialog } from "./payment-dialog";
import { useSyncStore } from "@/store/sync";
import { useDeviceStore } from "@/store/device";

const method = (code: string, kind: string, name: string, sort_order: number): PaymentMethod =>
  ({ id: `m-${code}`, code, name, kind, payment_account_id: null, active: true, works_offline: true, needs_reference: false, sort_order });
const line = (name: string, price: number): CartLine => ({ key: name, id: name, name, unit_price_minor: price, quantity: 1, modifiers: [], tax_rate: 0, tax_inclusive: false });
const order = (over: Partial<Cart> = {}): Cart => ({
  id: "o-1", saved: true, local_only: false, status: "placed", order_type: "takeaway", lines: [line("Karahi", 125600)], customer: null, table_id: null, table_code: null,
  guest_name: "", covers: null, notes: "", is_staff_meal: false, staff_meal_reason: "", label: "#7", client_created_at: "2026-10-13T10:00:00Z", ...over,
});
/** The money figure shown beside a label in the totals block. */
const figure = (label: string) => screen.getAllByText(label).map((el) => el.nextElementSibling).find((n) => n?.classList.contains("tabular"))?.textContent;

beforeEach(() => {
  h.api.mockReset();
  h.state = {
    catalog: { business: { currency: "PKR", settings: { cash_rounding: 10, "modules.customer_accounts": true } }, tax_rates: [] },
    paymentMethods: [method("cash", "cash", "Cash", 0), method("card", "card", "Card", 1), method("khata", "khata", "Khata (account)", 2)],
  };
});

describe("PaymentDialog totals", () => {
  it("rounds the first cash payment only", () => {
    render(<PaymentDialog open onClose={() => {}} cart={order()} onPay={vi.fn()} busy={false} />);
    expect(figure("Total due")).toBe("Rs 1,260");
    fireEvent.click(screen.getByRole("button", { name: "Card" }));
    expect(figure("Total due")).toBe("Rs 1,256");
  });

  it("rounds a second cash method (cash on delivery) as it rounds Cash, as the server does", () => {
    (h.state.paymentMethods as PaymentMethod[]).push(method("cod", "cash", "Cash on delivery", 3));
    render(<PaymentDialog open onClose={() => {}} cart={order()} onPay={vi.fn()} busy={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Cash on delivery" }));
    expect(figure("Total due")).toBe("Rs 1,260");
  });

  it("asks for the rest of a rounded total by cash or by card, and passes the amount due it showed", async () => {
    const onPay = vi.fn(async () => {});
    render(<PaymentDialog open onClose={() => {}} cart={order({ paid_minor: 50000, rounding_minor: 400 })} onPay={onPay} busy={false} />);
    expect(figure("Amount due")).toBe("Rs 760");
    expect(figure("Rounding")).toBe("Rs 4");
    fireEvent.click(screen.getByRole("button", { name: "Card" }));
    expect(figure("Amount due")).toBe("Rs 760");
    fireEvent.click(screen.getByRole("button", { name: /Pay Rs 760/ }));
    await waitFor(() => expect(onPay).toHaveBeenCalledWith([{ method_code: "card", amount_minor: 76000, tendered_minor: undefined, reference: undefined }], 0, 76000));
  });

  it("keeps a tip taken with an earlier payment in the total", () => {
    render(<PaymentDialog open onClose={() => {}} cart={order({ lines: [line("Karahi", 100000), line("Naan", 20000)], paid_minor: 110000, tip_minor: 10000, reopened: true })} onPay={vi.fn()} busy={false} />);
    expect(figure("Amount due")).toBe("Rs 200");
    expect(figure("Tip")).toBe("Rs 100");
    expect(figure("Total")).toBe("Rs 1,300");
  });
});

describe("PaymentDialog khata line", () => {
  it("shows only the name for a customer that came with the order, then fetches the account", async () => {
    h.api.mockResolvedValue({ id: "c-1", name: "Ali Raza", phone: "+923001112233", balance_minor: 450000, credit_limit_minor: 500000 });
    const onCustomer = vi.fn();
    const cart = order({ customer: { id: "c-1", name: "Customer", phone: null } });
    const { rerender } = render(<PaymentDialog open onClose={() => {}} cart={cart} onPay={vi.fn()} busy={false} onCustomer={onCustomer} />);
    fireEvent.click(screen.getByRole("button", { name: "Khata (account)" }));
    expect(screen.getByText("Customer")).toBeInTheDocument();
    expect(screen.queryByText(/owes nothing|no limit|after this sale/)).toBeNull();
    await waitFor(() => expect(onCustomer).toHaveBeenCalledWith({ id: "c-1", name: "Ali Raza", phone: "+923001112233", balance_minor: 450000, credit_limit_minor: 500000, last_order_at: null, is_walk_in: false }));
    expect(h.api).toHaveBeenCalledWith("/customers/c-1", { auth: "pos" });
    // Once the page puts the figures on the cart, the line and the limit warning appear.
    rerender(<PaymentDialog open onClose={() => {}} cart={{ ...cart, customer: onCustomer.mock.calls[0][0] }} onPay={vi.fn()} busy={false} onCustomer={onCustomer} />);
    expect(screen.getByText(/owes Rs 4,500 · limit Rs 5,000/)).toBeInTheDocument();
    expect(screen.getByText(/passes the limit of Rs 5,000 by Rs 756/)).toBeInTheDocument();
    expect(h.api).toHaveBeenCalledTimes(1);
  });
});

describe("PaymentDialog khata over the limit", () => {
  // Review item 4: offline, a khata sale over the limit went through here and was lost at replay (the server creates the
  // order, then refuses the payment). The till now refuses it itself while offline; online the server decides.
  const sadia = { id: "c-1", name: "Sadia Akhtar", phone: null, balance_minor: 450000, credit_limit_minor: 500000 };
  const dialog = (cart: Cart) => <PaymentDialog open onClose={() => {}} cart={cart} onPay={vi.fn()} busy={false} />;

  it("refuses an account sale that passes the saved limit while offline, and says why", () => {
    useSyncStore.setState({ status: "offline" });
    render(dialog(order({ customer: sadia })));
    fireEvent.click(screen.getByRole("button", { name: "Khata (account)" }));
    expect(screen.getByText(/With no internet the till cannot put this on account/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Pay Rs 1,256/ })).toBeDisabled();
    act(() => useSyncStore.setState({ status: "online" }));
  });

  it("leaves it to the server online, and allows an amount within the limit offline", () => {
    useSyncStore.setState({ status: "online" });
    const { unmount } = render(dialog(order({ customer: sadia })));
    fireEvent.click(screen.getByRole("button", { name: "Khata (account)" }));
    expect(screen.getByText(/The till will refuse it/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Pay Rs 1,256/ })).toBeEnabled();
    unmount();
    useSyncStore.setState({ status: "offline" });
    render(dialog(order({ customer: { ...sadia, balance_minor: 100000 } })));
    fireEvent.click(screen.getByRole("button", { name: "Khata (account)" }));
    expect(screen.queryByText(/cannot put this on account/)).toBeNull();
    expect(screen.getByRole("button", { name: /Pay Rs 1,256/ })).toBeEnabled();
    act(() => useSyncStore.setState({ status: "online" }));
  });
});

describe("PaymentDialog tendered and change (QA T1, K2)", () => {
  // The screen pre-filled Tendered with the whole amount due and never lowered it: a split, a part payment or a coupon
  // that lowered the total showed and stored change the customer never got (Rs 1,000 cash on Rs 1,736 showed Rs 736).
  const amount = () => screen.getByLabelText("Amount") as HTMLInputElement;
  const tendered = () => screen.getByLabelText("Tendered") as HTMLInputElement;
  const type = (el: HTMLInputElement, rupees: number) => fireEvent.change(el, { target: { value: String(rupees) } });
  const bill = (rupees: number, over: Partial<Cart> = {}) => order({ lines: [line("Karahi", rupees * 100)], ...over });

  it("gives no change on the cash part of a split when no tender was typed", async () => {
    const onPay = vi.fn(async () => {});
    render(<PaymentDialog open onClose={() => {}} cart={bill(520)} onPay={onPay} busy={false} />);
    expect(tendered().value).toBe("520");
    type(amount(), 300);
    expect(tendered().value).toBe("300");
    expect(screen.queryByText("Change")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Add Rs 300 and split/ }));
    fireEvent.click(screen.getByRole("button", { name: "Card" }));
    expect(screen.queryByText("Change")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Pay Rs 220/ }));
    await waitFor(() => expect(onPay).toHaveBeenCalledWith([
      { method_code: "cash", amount_minor: 30000, tendered_minor: 30000, reference: undefined },
      { method_code: "card", amount_minor: 22000, tendered_minor: undefined, reference: undefined },
    ], 0, 52000));
  });

  it("gives no change on a part payment when no tender was typed", async () => {
    const onPay = vi.fn(async () => {});
    render(<PaymentDialog open onClose={() => {}} cart={bill(730)} onPay={onPay} busy={false} />);
    type(amount(), 300);
    expect(screen.queryByText("Change")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Pay Rs 300 now/ }));
    await waitFor(() => expect(onPay).toHaveBeenCalledWith([{ method_code: "cash", amount_minor: 30000, tendered_minor: 30000, reference: undefined }], 0, 73000));
  });

  it("follows a total that a coupon lowered, with nothing typed", async () => {
    const onPay = vi.fn(async () => {});
    const { rerender } = render(<PaymentDialog open onClose={() => {}} cart={bill(560)} onPay={onPay} busy={false} />);
    expect(tendered().value).toBe("560");
    rerender(<PaymentDialog open onClose={() => {}} cart={bill(560, { discount_minor: 27000 })} onPay={onPay} busy={false} />);
    expect(figure("Total due")).toBe("Rs 290");
    expect(tendered().value).toBe("290");
    expect(screen.queryByText("Change")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Pay Rs 290/ }));
    await waitFor(() => expect(onPay).toHaveBeenCalledWith([{ method_code: "cash", amount_minor: 29000, tendered_minor: 29000, reference: undefined }], 0, 29000));
  });

  it("keeps what the cashier typed: change on that part only, and the typed note after the total drops", async () => {
    const onPay = vi.fn(async () => {});
    const { rerender } = render(<PaymentDialog open onClose={() => {}} cart={bill(520)} onPay={onPay} busy={false} />);
    type(amount(), 300);
    type(tendered(), 500);
    expect(figure("Change")).toBe("Rs 200");
    fireEvent.click(screen.getByRole("button", { name: /Add Rs 300 and split/ }));
    // The next part starts again from the amount: the Rs 500 was handed over for the first part.
    expect(tendered().value).toBe("220");
    expect(figure("Change")).toBe("Rs 200");
    fireEvent.click(screen.getByRole("button", { name: /Pay Rs 220/ }));
    await waitFor(() => expect(onPay).toHaveBeenCalledWith([
      { method_code: "cash", amount_minor: 30000, tendered_minor: 50000, reference: undefined },
      { method_code: "cash", amount_minor: 22000, tendered_minor: 22000, reference: undefined },
    ], 0, 52000));
    // A Rs 1,000 note typed for Rs 560 stays Rs 1,000 when a coupon takes the total to Rs 290.
    rerender(<PaymentDialog open={false} onClose={() => {}} cart={bill(560)} onPay={onPay} busy={false} />);
    rerender(<PaymentDialog open onClose={() => {}} cart={bill(560)} onPay={onPay} busy={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Rs 1,000" }));
    rerender(<PaymentDialog open onClose={() => {}} cart={bill(560, { discount_minor: 27000 })} onPay={onPay} busy={false} />);
    expect(figure("Change")).toBe("Rs 710");
  });
});

describe("PaymentDialog on a reopened order with nothing left to pay (QA T5)", () => {
  it("offers Complete order, which hands the page no payments, the way a staff meal completes", async () => {
    const onPay = vi.fn(async () => {});
    render(<PaymentDialog open onClose={() => {}} cart={order({ lines: [line("Karahi", 80000)], paid_minor: 80000, reopened: true })} onPay={onPay} busy={false} />);
    expect(figure("Amount due")).toBe("Rs 0");
    expect(screen.getByText("Paid in full. Complete the order to close it.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Complete order/ }));
    await waitFor(() => expect(onPay).toHaveBeenCalledWith([], 0, 0));
  });

  it("says what was paid above the new total goes back first", () => {
    render(<PaymentDialog open onClose={() => {}} cart={order({ lines: [line("Karahi", 80000)], paid_minor: 100000, reopened: true })} onPay={vi.fn()} busy={false} />);
    expect(screen.getByText(/Rs 200 was paid above the new total. Refund it first \(Orders, Refund overpaid\)/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Complete order/ })).toBeEnabled();
  });
});

describe("PaymentDialog opened again on the same order (QA T13)", () => {
  it("shows the amount due and the tender again, and Pay is enabled", () => {
    const cart = order({ lines: [line("Karahi", 52000)] });
    const { rerender } = render(<PaymentDialog open onClose={() => {}} cart={cart} onPay={vi.fn()} busy={false} />);
    expect((screen.getByLabelText("Amount") as HTMLInputElement).value).toBe("520");
    rerender(<PaymentDialog open={false} onClose={() => {}} cart={cart} onPay={vi.fn()} busy={false} />);
    rerender(<PaymentDialog open onClose={() => {}} cart={cart} onPay={vi.fn()} busy={false} />);
    expect((screen.getByLabelText("Amount") as HTMLInputElement).value).toBe("520");
    expect((screen.getByLabelText("Tendered") as HTMLInputElement).value).toBe("520");
    expect(screen.getByRole("button", { name: /Pay Rs 520/ })).toBeEnabled();
  });
});

describe("PaymentDialog extras (Settings, Point of Sale, Payment Screen)", () => {
  const settings = (s: Record<string, unknown>) => { (h.state.catalog as { business: { settings: Record<string, unknown> } }).business.settings = { cash_rounding: 0, ...s }; };
  const extras = () => screen.queryAllByRole("button", { expanded: false }).map((b) => b.querySelector("span")?.textContent);
  const props = { onClose: () => {}, onPay: vi.fn(), busy: false, onCharges: vi.fn(async () => {}), onDiscount: vi.fn(async () => true) };

  it("shows every extra closed, each with its value, when the owner has them on", () => {
    settings({ "charges.service_charge.value": 5, "charges.service_charge.order_types": ["dine_in"], loyalty_enabled: true });
    render(<PaymentDialog open cart={order({ order_type: "dine_in" })} {...props} />);
    expect(extras()).toEqual(["Split the bill", "Service charge", "Discount", "Loyalty points", "Tip"]);
    expect(screen.queryByLabelText("Discount reason")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Discount/ }));
    expect(screen.getByLabelText("Discount reason")).toBeTruthy();
  });

  it("hides the service charge when none is set, and discounts, loyalty and tip when switched off", () => {
    settings({ "charges.service_charge.value": 0, "pos.payment.discounts": false, "pos.payment.tip": false, "pos.payment.split_bill": false, loyalty_enabled: false });
    render(<PaymentDialog open cart={order({ order_type: "dine_in" })} {...props} />);
    expect(screen.queryByTestId("payment-extras")).toBeNull();
  });

  it("hides the service charge from the cashier when the owner does not let them change it", () => {
    settings({ "charges.service_charge.value": 5, "pos.payment.service_charge_editable": "false" });
    render(<PaymentDialog open cart={order({ order_type: "dine_in" })} {...props} />);
    expect(extras()).toEqual(["Split the bill", "Discount", "Tip"]);
  });
});

describe("the simple payment page and the keyboard (review of 22 Dec 2026)", () => {
  it("takes the focus from the menu search behind it, so Escape goes back to the order, and gives it back", () => {
    const onClose = vi.fn();
    const Host = ({ open }: { open: boolean }) => (
      <>
        <input aria-label="Menu search" />
        {open ? <PaymentDialog open simple onClose={onClose} cart={order()} onPay={vi.fn()} busy={false} /> : null}
      </>
    );
    const view = render(<Host open={false} />);
    const search = screen.getByLabelText("Menu search");
    search.focus();
    view.rerender(<Host open />);
    expect(document.activeElement).not.toBe(search);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    view.rerender(<Host open={false} />);
    expect(document.activeElement).toBe(search);
  });
});

describe("the simple payment page's button and tiles (A1, A2 of the canteen speed work, 22 Dec 2026)", () => {
  it("says Paid + Complete for an order the kitchen already has, and Place order for a new one", () => {
    const view = render(<PaymentDialog open simple onClose={() => {}} cart={order({ saved: true, status: "preparing" })} onPay={vi.fn()} busy={false} />);
    expect(screen.getByRole("button", { name: "Paid + Complete · Rs 1,260" })).toBeInTheDocument();
    view.rerender(<PaymentDialog open simple onClose={() => {}} cart={order({ saved: false, status: "draft" })} onPay={vi.fn()} busy={false} />);
    expect(screen.getByRole("button", { name: "Place order · Rs 1,260" })).toBeInTheDocument();
    view.rerender(<PaymentDialog open simple onClose={() => {}} cart={order({ saved: true, status: "held" })} onPay={vi.fn()} busy={false} />);
    expect(screen.getByRole("button", { name: "Place order · Rs 1,260" })).toBeInTheDocument();
  });

  it("highlights only the picked method: the Unpaid tile is not drawn as selected beside Cash", () => {
    render(<PaymentDialog open simple onClose={() => {}} cart={order()} onPay={vi.fn()} busy={false} onUnpaid={() => {}} />);
    const cash = screen.getByRole("button", { name: "Cash" });
    const unpaid = screen.getByRole("button", { name: /Unpaid, pay later/ });
    expect(cash).toHaveAttribute("aria-pressed", "true");
    expect(cash.className).toContain("border-cta");
    expect(unpaid.className).not.toContain("border-cta ");
    expect(unpaid.className).not.toContain("bg-orange-100");
    fireEvent.click(screen.getByRole("button", { name: "Card" }));
    expect(cash).toHaveAttribute("aria-pressed", "false");
    expect(screen.getAllByRole("button", { pressed: true })).toHaveLength(1);
  });
});

describe("cash with no shift open (A6 of the canteen speed work, 22 Dec 2026)", () => {
  const settings = (s: Record<string, unknown>) => { (h.state.catalog as { business: { settings: Record<string, unknown> } }).business.settings = { cash_rounding: 0, ...s }; };
  beforeEach(() => { h.state.shift = null; useDeviceStore.setState({ session: { permissions: ["shifts.own"] } as never }); });

  it("offers to open the shift inside the payment screen and holds Pay until it is open, when the setting asks for a shift", () => {
    settings({ "pos.shift.required_for_cash": true });
    render(<PaymentDialog open onClose={() => {}} cart={order()} onPay={vi.fn()} busy={false} />);
    expect(screen.getByTestId("open-shift-step")).toHaveTextContent("No shift is open on this till");
    expect(screen.getByRole("button", { name: "Open shift" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Pay Rs/ })).toBeDisabled();
    // Card does not need the drawer.
    fireEvent.click(screen.getByRole("button", { name: "Card" }));
    expect(screen.queryByTestId("open-shift-step")).toBeNull();
    expect(screen.getByRole("button", { name: /^Pay Rs/ })).not.toBeDisabled();
  });

  it("tells a role without shift permission who opens one, with no Open shift button", () => {
    settings({ "pos.shift.required_for_cash": true });
    useDeviceStore.setState({ session: { permissions: [] } as never });
    render(<PaymentDialog open onClose={() => {}} cart={order()} onPay={vi.fn()} busy={false} />);
    expect(screen.getByTestId("open-shift-step")).toHaveTextContent("A cashier with shift permission or a manager opens the shift");
    expect(screen.queryByRole("button", { name: "Open shift" })).toBeNull();
  });

  it("takes cash as before when the setting is off, or a shift is open", () => {
    settings({});
    const view = render(<PaymentDialog open onClose={() => {}} cart={order()} onPay={vi.fn()} busy={false} />);
    expect(screen.queryByTestId("open-shift-step")).toBeNull();
    settings({ "pos.shift.required_for_cash": true });
    h.state.shift = { id: "s-1", status: "open" };
    view.rerender(<PaymentDialog open onClose={() => {}} cart={order({ id: "o-2" })} onPay={vi.fn()} busy={false} />);
    expect(screen.queryByTestId("open-shift-step")).toBeNull();
    expect(screen.getByRole("button", { name: /^Pay Rs/ })).not.toBeDisabled();
  });
});
