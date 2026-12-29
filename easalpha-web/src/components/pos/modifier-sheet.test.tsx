import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Catalog, Product } from "@/lib/types";
import type { CartLine } from "@/lib/pricing";
import { ModifierSheet } from "./modifier-sheet";
import { useToastStore } from "@/store/toast";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

// Review of 22 Dec 2026: editing only the quantity or notes of a line rebuilt it from the menu, so a size or an extra
// since taken off the menu changed the item, and the server cancelled the line and sent it to the kitchen again.
afterEach(() => cleanup());

const cheese = { id: "m-cheese", name: "Cheese", price_minor: 5000, active: true };
const olives = { id: "m-olives", name: "Olives", price_minor: 3000, active: false }; // since taken off the menu
const pizza = {
  id: "p-pizza", name: "Pizza", base_price_minor: 90000, station_id: null, discount_value: null, discount_type: null, prices: [],
  variants: [{ id: "v-small", product_id: "p-pizza", name: "Small", price_minor: 90000, sku: null, sort_order: 1 }, { id: "v-large", product_id: "p-pizza", name: "Large", price_minor: 150000, sku: null, sort_order: 2 }],
  modifier_group_ids: ["g-1"],
} as unknown as Product;
const catalog = {
  business: { currency: "PKR", settings: {} }, branch: null, products: [pizza], deals: [], tax_rates: [],
  modifier_groups: [{ id: "g-1", name: "Toppings", required: false, min_select: 0, max_select: 3, modifiers: [cheese, olives] }],
} as unknown as Catalog;
/** A sent line of a size the menu no longer has, with an extra the menu no longer offers. */
const line: CartLine = {
  key: "srv-1", id: "srv-1", product_id: "p-pizza", variant_id: "v-family", name: "Pizza (Family)", unit_price_minor: 200000, quantity: 1, notes: null,
  modifiers: [{ modifier_id: "m-olives", name: "Olives", price_minor: 3000, quantity: 1 }], tax_rate: 0, tax_inclusive: false, sent: true, sent_quantity: 1,
};

function edit(over: Partial<CartLine> = {}) {
  const onAdd = vi.fn();
  render(<ModifierSheet product={pizza} deal={null} catalog={catalog} orderType="dine_in" onClose={() => {}} onAdd={onAdd} editing={{ ...line, ...over }} />);
  return onAdd;
}

describe("ModifierSheet editing a line", () => {
  it("keeps the line's size, name, price and extras when only the quantity changes", () => {
    const onAdd = edit();
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("button", { name: /^Update/ }));
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ id: "srv-1", variant_id: "v-family", name: "Pizza (Family)", unit_price_minor: 200000, quantity: 2, modifiers: line.modifiers }));
  });

  it("keeps them when only the notes change", () => {
    const onAdd = edit();
    fireEvent.change(screen.getByPlaceholderText(/No onions/), { target: { value: "Well done" } });
    fireEvent.click(screen.getByRole("button", { name: /^Update/ }));
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ variant_id: "v-family", modifiers: line.modifiers, notes: "Well done" }));
  });

  it("takes the size picked, and the extras as picked once they are changed", () => {
    const onAdd = edit();
    fireEvent.click(screen.getByRole("button", { name: /^Large/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Cheese/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Update/ }));
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ variant_id: "v-large", name: "Pizza (Large)", unit_price_minor: 150000, modifiers: [{ modifier_id: "m-cheese", name: "Cheese", price_minor: 5000, quantity: 1 }] }));
  });

  it("keeps the extras when only the size changes", () => {
    const onAdd = edit();
    fireEvent.click(screen.getByRole("button", { name: /^Small/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Update/ }));
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ variant_id: "v-small", name: "Pizza (Small)", modifiers: line.modifiers }));
  });
});

// Review of 22 Dec 2026: opened from the menu search with Enter, the focus stayed in that search behind the page, so
// its arrows and Enter did nothing and typing went to the hidden search.
describe("the simple size page and the keyboard", () => {
  // The page tells a scanner's keys from a person's by their times (performance.now, as the till's scanner does).
  let clock = 1000;
  beforeEach(() => { clock = 1000; vi.spyOn(performance, "now").mockImplementation(() => clock); useToastStore.setState({ toasts: [] }); });
  afterEach(() => vi.restoreAllMocks());
  const Host = ({ open, onAdd, byScan }: { open: boolean; onAdd: () => void; byScan?: boolean }) => (
    <><input aria-label="Menu search" /><ModifierSheet simple product={open ? pizza : null} deal={null} catalog={catalog} orderType="dine_in" onClose={() => {}} onAdd={onAdd} openedByScan={byScan} /></>
  );

  it("takes the focus from the menu search, so its arrows and Enter work, and gives it back when it closes", () => {
    const onAdd = vi.fn();
    const view = render(<Host open={false} onAdd={onAdd} />);
    const search = screen.getByLabelText("Menu search");
    search.focus();
    view.rerender(<Host open onAdd={onAdd} />);
    expect(screen.getByRole("dialog", { name: "Pizza" })).toBeInTheDocument();
    expect(document.activeElement).not.toBe(search);
    clock += 2000; // the cashier reads the page
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "ArrowRight" });
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Enter" });
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ variant_id: "v-large", name: "Pizza (Large)", unit_price_minor: 150000 }));
    view.rerender(<Host open={false} onAdd={onAdd} />);
    expect(document.activeElement).toBe(search);
  });

  // Review of 22 Dec 2026 (focus-1): a drink scanned while the page waited for a size added the pizza in the size picked
  // by default, which nobody chose, and lost the drink without a word.
  it("adds nothing on a scanned code's Enter, or the late Enter of the scan that opened it, and says what to do", () => {
    const onAdd = vi.fn();
    render(<Host open onAdd={onAdd} byScan />);
    const page = screen.getByRole("dialog", { name: "Pizza" });
    clock += 40; // a scanner's late Enter, just after the page it opened
    fireEvent.keyDown(page, { key: "Enter" });
    expect(onAdd).not.toHaveBeenCalled();
    clock += 2000;
    for (const key of "11112222") { clock += 10; fireEvent.keyDown(page, { key }); }
    clock += 10;
    fireEvent.keyDown(page, { key: "Enter" });
    expect(onAdd).not.toHaveBeenCalled();
    expect(useToastStore.getState().toasts).toEqual([expect.objectContaining({ title: "Scan not added", description: "Choose a size for this item first, then scan again.", variant: "error" })]);
    expect(screen.getByRole("dialog", { name: "Pizza" })).toBeInTheDocument();
    // The cashier then picks the size: Enter adds it.
    clock += 2000;
    fireEvent.keyDown(page, { key: "Enter" });
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ variant_id: "v-small" }));
  });

  // Round 5 check: opened from the search with Enter, a quick second Enter keeps the size shown and adds it.
  it("adds on a quick Enter when the cashier opened it, not a scan", () => {
    const onAdd = vi.fn();
    render(<Host open onAdd={onAdd} />);
    clock += 200;
    fireEvent.keyDown(screen.getByRole("dialog", { name: "Pizza" }), { key: "Enter" });
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ variant_id: "v-small" }));
  });
});

// 30 Dec 2026, the client's report: wrong ingredient deductions in deals with optional products. The till never asked
// which option the customer took. A deal with options cannot be added until each group has its one choice.
describe("ModifierSheet with a deal that has options", () => {
  const meal = {
    id: "d-meal", name: "Burger meal", description: null, price_minor: 65000,
    items: [{ product_id: "p-burger", variant_id: null, quantity: 1, choice_group: null }, { product_id: "p-cola", variant_id: null, quantity: 1, choice_group: "Drink", name: "Cola" }, { product_id: "p-chai", variant_id: null, quantity: 1, choice_group: "Drink", name: "Chai" }],
  } as unknown as import("@/lib/types").Deal;
  const withBurger = { ...catalog, products: [pizza, { id: "p-burger", name: "Zinger Burger" }] } as unknown as Catalog;

  for (const simple of [false, true]) {
    it(`asks for the drink before it adds the deal (${simple ? "simple page" : "popup"})`, () => {
      const onAdd = vi.fn();
      render(<ModifierSheet simple={simple} product={null} deal={meal} catalog={withBurger} orderType="takeaway" onClose={() => {}} onAdd={onAdd} />);
      const add = screen.getByRole("button", { name: /^Add/ });
      expect(add).toBeDisabled();
      expect(screen.getByText("Includes 1× Zinger Burger")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Cola" }));
      fireEvent.click(screen.getByRole("button", { name: "Chai" }));
      expect(screen.getByRole("button", { name: "Chai" })).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("button", { name: "Cola" })).toHaveAttribute("aria-pressed", "false");
      fireEvent.click(add);
      expect(onAdd).toHaveBeenCalledTimes(1);
      expect(onAdd.mock.calls[0][0]).toMatchObject({ deal_id: "d-meal", deal_choices: [{ product_id: "p-chai", variant_id: null, name: "Chai", group: "Drink" }] });
    });
  }

  it("does not add the deal on Enter while the drink is not chosen", () => {
    const onAdd = vi.fn();
    render(<ModifierSheet simple product={null} deal={meal} catalog={withBurger} orderType="takeaway" onClose={() => {}} onAdd={onAdd} />);
    fireEvent.keyDown(window, { key: "Enter" });
    expect(onAdd).not.toHaveBeenCalled();
    expect(screen.getByText("Drink: choose one to continue.")).toBeInTheDocument();
  });

  it("opens a deal line with the drink it was sold with", () => {
    const onAdd = vi.fn();
    const sold: CartLine = { key: "srv-9", id: "srv-9", deal_id: "d-meal", name: "Burger meal", unit_price_minor: 65000, quantity: 1, notes: null, modifiers: [], tax_rate: 0, tax_inclusive: false, deal_choices: [{ product_id: "p-cola", variant_id: null, name: "Cola", group: "Drink" }] };
    render(<ModifierSheet product={null} deal={meal} catalog={withBurger} orderType="takeaway" onClose={() => {}} onAdd={onAdd} editing={sold} />);
    expect(screen.getByRole("button", { name: "Cola" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: /^Update/ }));
    expect(onAdd.mock.calls[0][0]).toMatchObject({ id: "srv-9", deal_choices: [{ product_id: "p-cola", group: "Drink" }] });
  });
});
