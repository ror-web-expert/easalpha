// ARFAPOS "people" screens (24 Dec 2026): Customers, Staff and Riders. Answers of the new GET /customers/duplicate_groups,
// /staff/cashier_sessions and /riders/summary endpoints (app/controllers/api/v1/people_controller.rb).
import type { Customer, CustomerPaymentRow, ID, Shift } from "@/lib/types";

/** A customer on the list: GET /customers also carries the default saved address as one line. */
export type ListCustomer = Customer & { address?: string | null };

/** One group of customers who look like the same person: the same name written differently, or the same guardian phone. */
export interface DuplicateGroup { reason: string; value: string; customers: Customer[] }

/** A cashier session is a till shift, Login to Logout, without its cash movements. */
export type CashierSessionRow = Omit<Shift, "movements"> & { duration_seconds: number };
export interface CashierSessionsResponse { from: string; to: string; cards: { total: number; active: number; ended: number; cashiers: number }; truncated: boolean; data: CashierSessionRow[] }

/** Per-rider deliveries and charges for the range, and the vault's movements over every rider. */
export interface RiderSummary {
  from: string; to: string;
  cards: { deliveries: number; completed: number; charges_minor: number; out_with_riders_minor: number; issued_minor: number; returned_minor: number; spent_minor: number; adjustment_minor: number; settled_minor: number };
  riders: { rider_id: ID; deliveries: number; completed: number; charges_minor: number }[];
}

/** GET /customer_payments rows name who collected the money; totals count the customers paid. */
export type PeoplePaymentRow = CustomerPaymentRow & { collected_by_name?: string | null };
export interface PeoplePaymentsTotals { received_minor: number; paid_minor: number; count: number; customers?: number }
