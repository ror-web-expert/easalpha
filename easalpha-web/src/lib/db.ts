"use client";
import Dexie, { type Table } from "dexie";
import type { OrderEvent, SyncRecordType } from "@/lib/types";
import type { CartLine } from "@/lib/pricing";
import type { CachedCustomer } from "@/lib/offline-customers";

/** customer_id / customer_name: whose part of a split bill (a group order); absent on an ordinary sale (the order's customer). */
export interface LocalPayment { id: string; method_code: string; amount_minor: number; tendered_minor?: number; change_minor?: number; reference?: string; client_created_at: string; customer_id?: string; customer_name?: string }

/** An order as the till knows it. Server fields are a snapshot; local_only means the server has not accepted it yet. */
export interface LocalOrder {
  /** Where it came from: "online" is the website, "qr" a table card, "till" a cashier or waiter. */
  source?: string | null;
  id: string;
  serial: number | null;
  till_serial: string | null;
  label: string;
  status: string;
  payment_status: string;
  order_type: string;
  table_id: string | null;
  table_code: string | null;
  guest_name: string | null;
  covers: number | null;
  customer_id: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  notes: string | null;
  is_staff_meal: boolean;
  staff_meal_reason: string | null;
  lines: CartLine[];
  subtotal_minor: number;
  discount_minor: number;
  service_charge_minor: number;
  tax_minor: number;
  /** All the rounding in total_minor (whole-rupee plus cash); cash_rounding_minor is the cash part a payment stored. */
  rounding_minor: number;
  cash_rounding_minor?: number;
  tip_minor: number;
  total_minor: number;
  paid_minor: number;
  /** Part refunds made while the order was completed (the server's figure): the order holds paid_minor less this. */
  settled_refunds_minor?: number;
  payments: LocalPayment[];
  /** "cash:4500,khata:2000" from the server: how the order was paid, for the refund's default method. */
  payment_method_summary?: string | null;
  receipt_number: string | null;
  /** The order's number with its day (281226-6), from the server once the order is placed there. */
  day_number?: string | null;
  /** When the kitchen finished it. */
  ready_at?: string | null;
  kitchen_auto?: string | null;
  kitchen_late_at?: string | null;
  void_reason: string | null;
  /** The order's history from the server (Orders::Story), kept from the last full copy. */
  story?: OrderEvent[];
  membership_id: string | null;
  cashier_name: string | null;
  business_day: string;
  client_created_at: string;
  created_at: string;
  updated_at: string;
  local_only: boolean;
  /** 1 when the order is currently open on the till (draft/held/placed...). Index-friendly. */
  open: number;
  /** "rejected" once the server refused the order, or a payment, void, update or refund of it; sync_error says why.
   *  A paid order keeps its paid status (the money was taken) but the Orders screen flags it and leaves it out of the totals. */
  sync_status?: "rejected";
  sync_error?: string | null;
  delivery_charge_minor?: number;
  address_id?: string | null;
  /** The delivery address as the cashier picked it, and its zone from the quote, so the order shows them when it opens again. */
  address_text?: string | null;
  zone_name?: string | null;
  /** SPEC Charges and Tax: per-order charge values and the tax choice, as last known from the server or the cashier. */
  service_charge_percent?: number | null;
  service_charge_fixed_minor?: number | null;
  delivery_charge_percent?: number | null;
  tax_choice?: "none" | "rate" | null;
  tax_rate_id?: string | null;
  /** SPEC discounts: the order-level discount lines the server holds (voucher, loyalty, regular, promotion, percent, fixed). */
  order_discounts?: LocalDiscount[];
  /** The server's count of live lines (its summary rows carry no lines), for an order whose lines this till never fetched. */
  item_count?: number | null;
  /** The server says a line is still being made (order paid at once, kitchen not done): the till's Preparing count. */
  cooking?: boolean | null;
  /** The server's reopen facts, so the till's own copy (an edit queued offline) opens as reopened while it is open. */
  reopened_at?: string | null;
  reopen_count?: number;
  /** A manager took the regular discount off on the server: the till does not put its own back offline (pos-regular). */
  regular_discount_removed_at?: string | null;
  /** The waiter who took the order, as the till picked them or the server reports them. */
  waiter_id?: string | null;
  waiter_name?: string | null;
}

/** One applied discount as the server reports it; discount_minor on the order is the sum of these plus the product discounts. */
export interface LocalDiscount { id: string; kind: string; value: number; amount_minor: number; reason: string | null; order_item_id: string | null }

export interface QueueItem {
  id: string;
  type: SyncRecordType;
  membership_id?: string;
  payload: Record<string, unknown>;
  created_at: string;
  attempts: number;
  next_at: number;
  last_error: string | null;
  /** How many pushes carrying this row the server answered with an error, as against a network failure (sync.ts planBatch). */
  server_errors?: number;
  status: "pending" | "sending";
  /** When the push carrying this row started; a row still "sending" long after that never came back (recoverStuck). */
  sending_at?: number;
  /** The payload as changed (patchQueued) while a push carrying the row was out: applied once that push answers. */
  patched_payload?: Record<string, unknown>;
  /** Who was signed in when that change was made, and their sync key: the records it becomes are theirs. */
  patched_by?: string; patched_key_id?: string; patched_key?: string;
  /** The sync key of the session that made the record, which signs it at every push (lib/sync-sign.ts). None on a
   *  record queued before the signatures, or by a session without a key. */
  sync_key_id?: string; sync_key?: string;
  /** The number of this copy in the desktop app's backup file (lib/till-backup.ts): a later copy has a higher one. */
  backup_v?: number;
}

export interface AttentionItem {
  id: string; type: string; code: string; message: string; payload: Record<string, unknown>; created_at: string;
  /** The order whose rejection holds this record back (a payment for a rejected order): shown under it, retried and dismissed with it. */
  blocked_by?: string;
  /** What a manager must approve for it (the server's details.permissions, after what the last Try again approved), with labels. */
  permissions?: string[]; permission_labels?: Record<string, string>;
  /** The maker's sync key, kept so Try again is signed by them, never by whoever is signed in then. */
  sync_key_id?: string; sync_key?: string;
}

export interface KV { key: string; value: unknown }

export class EasAlphaDB extends Dexie {
  kv!: Table<KV, string>;
  orders!: Table<LocalOrder, string>;
  queue!: Table<QueueItem, string>;
  attention!: Table<AttentionItem, string>;
  /** The customers the till can search with no internet (offline-customers.ts). */
  customers!: Table<CachedCustomer, string>;
  constructor() {
    super("easalpha-till");
    this.version(1).stores({
      kv: "key",
      orders: "id, status, open, business_day, updated_at, local_only",
      queue: "id, status, next_at, created_at",
      attention: "id, created_at",
    });
    this.version(2).stores({ customers: "id" });
  }
}

export const db = new EasAlphaDB();

export async function kvGet<T>(key: string): Promise<T | undefined> {
  try { const row = await db.kv.get(key); return row?.value as T | undefined; } catch { return undefined; }
}
export async function kvSet(key: string, value: unknown) {
  try { await db.kv.put({ key, value }); } catch {}
}
