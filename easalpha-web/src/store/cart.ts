"use client";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { editLine, type CartLine } from "@/lib/pricing";
import type { Address, OrderDiscount, OrderType, TaxChoice } from "@/lib/types";
import { uuid } from "@/lib/utils";

/** One applied order-level discount line as the server reports it (the fields the till shows). */
export type CartDiscount = Pick<OrderDiscount, "id" | "kind" | "value" | "amount_minor" | "reason" | "order_item_id">;

/** last_order_at and is_walk_in let the till work out a regular customer's discount itself while offline (pos-regular). */
export interface CartCustomer { id: string; name: string; phone: string | null; balance_minor?: number; credit_limit_minor?: number | null; addresses?: Address[]; last_order_at?: string | null; is_walk_in?: boolean }

export interface Cart {
  id: string;
  /** true once the order exists on the server (or in the local queue) */
  saved: boolean;
  local_only: boolean;
  status: string;
  order_type: OrderType;
  lines: CartLine[];
  customer: CartCustomer | null;
  table_id: string | null;
  table_code: string | null;
  guest_name: string;
  covers: number | null;
  notes: string;
  is_staff_meal: boolean;
  staff_meal_reason: string;
  label: string | null;
  client_created_at: string;
  /** Delivery orders: chosen customer address and the zone quote (editable). */
  address_id?: string | null;
  address_text?: string | null;
  delivery_charge_minor?: number;
  zone_name?: string | null;
  /** Order-level discount already applied on the server: the sum of `discounts` (loyalty points, vouchers, regular tiers, promotions). */
  discount_minor?: number;
  /** SPEC discounts: the applied discount lines as the server reports them, so the till shows each by kind. Server-side,
   *  except the regular discount the till works out itself while offline (id LOCAL_REGULAR_ID, pos-regular). */
  discounts?: CartDiscount[];
  /** SPEC reopen flow: set when the order was reopened on the server and is being edited; it must go back through payment. */
  reopened?: boolean;
  reopen_count?: number;
  /** Money already taken against this order (part payments, or the payments of a reopened order). */
  paid_minor?: number;
  /** Cash rounding and tips the server stored with earlier payments; they stay in the order's total (Orders::Pricing). */
  /** The cash rounding an earlier cash payment stored on the order (the server's cash_rounding_minor). The whole-rupee
   *  rounding is worked out again from the lines every time, so it is not kept here. */
  rounding_minor?: number;
  tip_minor?: number;
  /** "cash:4500,khata:2000" from the server; a reopened order pre-selects its original method from it. */
  payment_method_summary?: string | null;
  /** SPEC Charges: the cashier's per-order service / delivery charge. Undefined means the settings default applies; zero removes it. */
  service_charge_percent?: number | null;
  service_charge_fixed_minor?: number | null;
  delivery_charge_percent?: number | null;
  /** SPEC Tax: the No Tax / linked-rate choice made on the payment page (server-side; never queued offline). */
  tax_choice?: TaxChoice | null;
  tax_rate_id?: string | null;
  /** Set when a manager took the regular discount off on the server: the till then works none out itself (pos-regular). */
  regular_discount_removed_at?: string | null;
  /**
   * The lines the order had when this cart was opened from it or last saved (the server's ids, or the till's for lines
   * it added). An update queued offline names the ones no longer on the cart as removed (pos-actions queuedLines), so
   * the server cancels those and not a line this till never held.
   */
  known_line_ids?: string[];
  /** The waiter (SPEC Order Taker) who took the order, picked on the till (docs/FLOWS.md). */
  waiter_id?: string | null;
  waiter_name?: string | null;
}

// A new order starts as Dine-in unless the business chose another type (Settings, Point of Sale, Order Behavior).
// Its client_created_at here is only when the empty cart was made (the moment the order before it finished, or the
// sign-in): the order's own time is stamped when its first line goes on (addLine) and again when it is first stored
// (pos-actions storeOrder). The server dates the order and its business day from that stamp, and the first order
// after a quiet night carried last night's (29 Dec 2026 review, sync-offline-till-0).
const fresh = (orderType: OrderType = "dine_in"): Cart => ({
  id: uuid(), saved: false, local_only: false, status: "draft", order_type: orderType, lines: [], customer: null, table_id: null, table_code: null,
  guest_name: "", covers: null, notes: "", is_staff_meal: false, staff_meal_reason: "", label: null, client_created_at: new Date().toISOString(),
});

interface CartState {
  cart: Cart;
  defaultType: OrderType;
  /** The membership whose cart this is. Persisted with it, so the next sign-in knows whether to keep it. */
  owner: string | null;
  reset: (orderType?: OrderType) => void;
  /**
   * PIN sign-in: the same cashier (back from a lock) carries on with the cart; anyone else starts from an empty one, so
   * nobody pays the previous cashier's order, with their customer or staff-meal flag, under their own name. True when reset.
   */
  signIn: (membershipId: string) => boolean;
  /** Unpair or clear till data: nothing of the last order survives for the next pairing. */
  clear: () => void;
  load: (c: Cart) => void;
  patch: (p: Partial<Cart>) => void;
  addLine: (line: Omit<CartLine, "key">) => void;
  updateLine: (key: string, p: Partial<CartLine>) => void;
  removeLine: (key: string) => void;
  /** Puts a removed line back where it was (the undo after a delete). */
  restoreLine: (line: CartLine, index: number) => void;
  setQty: (key: string, qty: number) => void;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      cart: fresh(),
      defaultType: "dine_in",
      owner: null,
      reset: (orderType) => set({ cart: fresh(orderType ?? get().defaultType) }),
      signIn: (membershipId) => {
        // Hydration is deferred (skipHydration); read the stored owner before deciding, in case a sign-in comes first.
        if (!useCartStore.persist.hasHydrated()) void useCartStore.persist.rehydrate();
        if (get().owner === membershipId) return false;
        set({ cart: fresh(get().defaultType), owner: membershipId });
        return true;
      },
      clear: () => set({ cart: fresh(get().defaultType), owner: null }),
      load: (cart) => set({ cart }),
      patch: (p) => set({ cart: { ...get().cart, ...p } }),
      addLine: (line) => {
        // The first line of a new order is when the order begins, not when the empty cart was made (see fresh()).
        const held = get().cart;
        const cart = !held.saved && held.lines.length === 0 ? { ...held, client_created_at: new Date().toISOString() } : held;
        // Merge with an identical unsent line (same product/variant, no notes, same modifiers). A scale-label line stays
        // its own line: each label is one pack at its printed price.
        const same = !line.label_price_minor && cart.lines.find((l) => !l.sent && !l.open_item && !l.label_price_minor && l.product_id && l.product_id === line.product_id && (l.variant_id ?? null) === (line.variant_id ?? null) && !l.notes && !line.notes && !l.price_override_minor && !line.price_override_minor && JSON.stringify(l.modifiers) === JSON.stringify(line.modifiers));
        // Weighed items carry decimals (0.45 kg): keep the sum to 3 places so two scans never read 0.9330000000000001.
        if (same) return set({ cart: { ...cart, lines: cart.lines.map((l) => (l === same ? { ...l, quantity: Math.round((l.quantity + line.quantity) * 1000) / 1000 } : l)) } });
        set({ cart: { ...cart, lines: [...cart.lines, { ...line, key: uuid() }] } });
      },
      // editLine keeps a scale label only while the line still is what the label says.
      updateLine: (key, p) => set({ cart: { ...get().cart, lines: get().cart.lines.map((l) => (l.key === key ? editLine(l, p) : l)) } }),
      removeLine: (key) => set({ cart: { ...get().cart, lines: get().cart.lines.filter((l) => l.key !== key) } }),
      restoreLine: (line, index) => {
        const lines = get().cart.lines.filter((l) => l.key !== line.key);
        lines.splice(Math.min(Math.max(0, index), lines.length), 0, line);
        set({ cart: { ...get().cart, lines } });
      },
      setQty: (key, qty) => {
        if (qty <= 0) return get().removeLine(key);
        set({ cart: { ...get().cart, lines: get().cart.lines.map((l) => (l.key === key ? editLine(l, { quantity: qty }) : l)) } });
      },
    }),
    { name: "easalpha.cart", storage: createJSONStorage(() => localStorage), skipHydration: true },
  ),
);
