// Types matching easalpha-api serializers (app/services/*_serializers.rb). Money is integer minor units.

export type ID = string;

export interface ApiErrorShape {
  error: { code: string; message: string; details?: unknown };
}

export interface Page<T> {
  data: T[];
  next_cursor: string | null;
}

export interface User {
  id: ID; name: string; email: string | null; phone: string | null; locale: string | null;
  two_factor_enabled: boolean; last_login_at: string | null;
  /** A code sent to it was used (QA of 6 Nov 2026, P1): only a proven phone or email links the login into a business. */
  phone_verified?: boolean; email_verified?: boolean;
}

export interface BusinessSettings {
  service_charge_percent?: number | string;
  service_charge_order_types?: string[];
  cash_rounding?: number | string;
  staff_meal_requires_approval?: boolean;
  discount_requires_reason?: boolean;
  kitchen_ticket_print?: boolean;
  default_order_type?: OrderType;
  receipt?: { header?: string; footer?: string; show_logo?: boolean; language?: string; paper?: string };
  [key: string]: unknown;
}

export interface Business {
  id: ID; name: string; slug: string; legal_name: string | null; country: string; currency: string; time_zone: string;
  phone: string | null; email: string | null; logo_key: string | null; status: string; trial_ends_on: string | null; trial_days_left: number;
  plan: { code: string; name: string; features: Record<string, unknown>; limits: Record<string, number | null> } | null;
  settings: BusinessSettings; read_only: boolean; created_at: string;
}

/** A branch's tax registration as the API sends it: the public numbers only. The API token stays on the server; the
 *  branch screens (settings.manage) learn only whether one is saved, token_set, and its last characters (S1). */
export interface TaxRegistration {
  authority?: string | null; ntn?: string | null; strn?: string | null; pos_id?: string | null;
  token_set?: boolean; token_hint?: string | null;
}

export interface Branch {
  id: ID; business_id: ID; name: string; code: string; address: string | null; city: string | null; phone: string | null;
  time_zone: string | null; day_end_time: string | null; business_day_start?: string | null; business_day_window?: string | null;
  tax_registration: TaxRegistration | null;
  opening_hours: Record<string, unknown> | null; qr_settings?: Partial<QrSettings> | null; is_main: boolean; archived_at: string | null;
}

// ---- Settings store (SPEC "Settings and multi-outlet"): typed keys grouped by screen, with a version tills compare. ----
export type SettingType = "string" | "boolean" | "integer" | "number" | "money" | "json" | "pin";
export interface SettingKey {
  key: string; group: string; screen: string; type: SettingType; label: string;
  /** Secrets (pins, tokens) come back as "set" or null, never the real value. */
  value: unknown; default: unknown;
}
export interface SettingsGroup { name: string; screens: Record<string, SettingKey[]> }
export interface SettingsResponse { version: number; groups: Record<string, SettingsGroup> }

export interface RoleRef { id: ID; name: string; system_key: string | null }

export type StaffType = "admin" | "cashier" | "order_taker" | "rider";
export type CashierRole = "cashier" | "supervisor" | "kitchen_display";
export type PermissionsMode = "role" | "custom";

export interface Membership {
  id: ID; business_id: ID; user_id: ID; role: RoleRef; status: string; all_branches: boolean; branch_ids: ID[];
  /** Missing for a session without staff.manage: GET /staff lists colleagues by name and role only (QA P7). */
  has_pin?: boolean; pin_locked?: boolean; invited_via?: string | null; created_at?: string; deactivated_at?: string | null;
  staff_type: StaffType; cashier_role: CashierRole | null; permissions_mode?: PermissionsMode;
  user?: Pick<User, "id" | "name"> & Partial<User>;
}

/** GET /staff/invitations: someone added by a phone or email their login never proved, until they join (QA P1). */
export interface StaffInvitation {
  id: ID; name: string; phone: string | null; email: string | null; role: RoleRef; staff_type: StaffType; cashier_role: CashierRole | null;
  has_pin: boolean; status: "pending" | "accepted" | "cancelled"; expires_at: string; created_at: string; url: string; rider_id: ID | null;
}

export interface Role {
  id: ID; name: string; system_key: string | null; is_system: boolean; copied_from_role_id: ID | null;
  permissions: { code: string; limit: number | string | null }[]; archived_at: string | null;
}

export type PermissionSurface = "software" | "app" | "both";
/** One entry of GET /roles/permissions. SPEC codes are UPPER_SNAKE (spec: true); EasAlpha codes are dotted (module "EasAlpha extras"). */
export interface Permission {
  code: string; module: string; label: string; description: string; surface: PermissionSurface; restriction: boolean; implies: string[]; spec: boolean;
}
export interface PermissionRegistry { data: Permission[]; modules: string[] }
export type PermissionPresetKey = "cashier" | "supervisor" | "manager";
export interface PermissionPreset { key: PermissionPresetKey; name: string; codes: string[] }
/** GET/PUT /staff/:id/permissions */
export interface MembershipPermissions {
  membership_id: ID; mode: PermissionsMode; owner: boolean; granted: string[]; effective: string[];
  modules: { name: string; total: number; granted: number }[]; takes_effect: string;
  /** The apps the effective set opens (admin, pos, kitchen, rider). */
  apps?: string[];
}
/** GET /staff/sessions */
export interface UserSession {
  id: ID; membership_id: ID | null; user_id: ID | null; name: string | null; staff_type: StaffType | null; app: string | null;
  device_id: ID | null; device: string | null; ip: string | null; user_agent: string | null;
  signed_in_at: string; signed_out_at: string | null; expires_at: string | null; active: boolean;
}

export interface Device {
  id: ID; branch_id: ID; name: string; code: string; kind: string; station_id: ID | null; selling_area_id?: ID | null; paired: boolean;
  paired_at: string | null; platform: string | null; app_version: string | null; last_sync_at: string | null;
  last_seen_at: string | null; revoked_at: string | null; pairing_code?: string | null; pairing_expires_at?: string | null;
}

/** POST /devices/pair and /devices/register. */
export interface PairedDevice { device_token: string; device: Device; business: Business; branch: Branch }
/** One row of the "who can sign in here" list that /devices/register returns. */
export interface SetupStaff { id: ID; name: string | null; role: string; staff_type: StaffType; has_pin: boolean; pin_locked: boolean }

export interface AuditLog {
  id: ID; action: string; table_name: string | null; /** the table as people read it, "Order items" */ entity?: string | null; record_id: ID | null; user_id: ID | null; device_id: ID | null;
  approved_by_user_id: ID | null; before: Record<string, unknown> | null; after: Record<string, unknown> | null;
  ip: string | null; occurred_at: string;
  user_name?: string | null; approved_by_name?: string | null;
}

/** GET /super/activity: a store's row, or a super admin's own (then user_name is the super admin). */
export interface SuperActivityRow extends AuditLog { business: { id: ID; name: string } | null; branch_name: string | null; device_name: string | null }
export interface SuperActivityOptions { sections: { table: string; label: string }[]; businesses: { id: ID; name: string }[]; actions: string[]; action_labels: Record<string, string>; days: number }

export interface AuditEntities { data: string[]; actions: string[]; action_labels?: Record<string, string>; /** "Order items" for order_items (S13) */ entity_labels?: Record<string, string> }
export interface AuditInsights {
  total: number; by_action: Record<string, number>; by_entity: Record<string, number>;
  /** A support person's row has super_admin_id and no user_id, and is named "EasAlpha support (name)". */
  by_actor: { user_id: ID | null; super_admin_id?: ID | null; name: string; count: number }[]; by_day: Record<string, number>;
}

export interface ChecklistItem { id: ID; key: string; title: string; done: boolean; done_at: string | null; plan_feature_off: boolean; sort_order: number }

/** apps: what that membership opens; the switcher offers only businesses whose membership opens the admin (QA P4). */
export interface BusinessRef { id: ID; name: string; slug: string; role: string; membership_id?: ID; apps?: string[] }

/** EasAlpha support working in this business on an approved session (QA P3): GET /me says who and until when. */
export interface SupportInfo { session_id: ID; reason: string; expires_at: string | null; by: { name: string; email: string } | null }

export interface Session {
  access_token: string; refresh_token: string; token_type: string; expires_in: number; app: string;
  user: User; business: Business; branch: Branch | null; membership: Membership; permissions: string[]; businesses: BusinessRef[];
  /** GET /me only: the SPEC top-bar pills. */
  pills?: HeaderPills | null;
  /** Set while EasAlpha support works in the business: the admin shows a banner and refuses nothing more itself. */
  support?: SupportInfo | null;
  /** Modules the owner switches on (Settings, Modules). Missing on sessions saved before 12 Oct 2026: read through useModules. */
  modules?: BusinessModules;
  /** POS sessions: the key the till signs queued records with and its id, the same on every refresh (lib/sync-sign.ts). */
  sync_key?: string; sync_key_id?: string;
}
/** Optional parts of EasAlpha, off for a new business. */
export interface BusinessModules { customer_accounts: boolean; payroll: boolean; canteen: boolean }
export type BusinessModule = keyof BusinessModules;

// ---- Menu ----
export interface TaxRate { id: ID; name: string; rate: number; inclusive: boolean; authority: string | null; active: boolean; is_default: boolean; payment_account_id?: ID | null }
export interface Station { id: ID; branch_id: ID; name: string; printer_name: string | null; display_device_id: ID | null; sort_order: number }
export interface Menu {
  id: ID; name: string; show_online: boolean; time_rules: Record<string, unknown> | null; sort_order: number; is_default: boolean;
  archived_at: string | null; category_count: number | null; created_at: string; available_now?: boolean; categories?: Category[];
}
export interface Category {
  id: ID; menu_id: ID; name: string; name_ur: string | null; image_key: string | null; sort_order: number; show_online: boolean;
  station_id: ID | null; product_count: number | null; archived_at: string | null; subtitle?: string | null;
}
export interface Variant { id: ID; product_id: ID; name: string; price_minor: number; sku: string | null; sort_order: number }
export interface ProductPrice { id?: ID; variant_id: ID | null; branch_id: ID | null; order_type: string; price_minor: number }
export interface Product {
  id: ID; category_id: ID; name: string; name_ur: string | null; description: string | null; sku: string | null; image_key: string | null;
  base_price_minor: number; tax_rate_id: ID | null; is_favourite: boolean; show_online: boolean; active: boolean; sold_by_weight: boolean;
  weight_unit: string | null; allergens: string[] | null; dietary_tags: string[] | null; station_id: ID | null; sort_order: number;
  archived_at: string | null; updated_at: string; variants?: Variant[]; prices?: ProductPrice[]; modifier_group_ids?: ID[];
  /** Barcodes and QR codes that add this product (or one of its sizes) on the POS; quantity is the pack size, a decimal string. */
  barcodes?: ProductBarcode[];
  /** SPEC Basic Info: Discount with a %/Rs switch. discount_value is a decimal string ("10" or "50.00"); null type = no discount. */
  discount_value?: string | null; discount_type?: DiscountType | null;
  /** SPEC: PCT code for PRA e-IMS tax reporting. */
  pct_code?: string | null;
  /** The margin badge on the catalogue, from the recipe at average costs; null = no recipe yet. */
  cost?: ProductCost | null;
}
export type DiscountType = "percent" | "amount";
export interface ProductCost { cost_minor: number; margin_percent: number | null; food_cost_percent: number | null; over_target: boolean; variant_name: string | null }
/** Product Analysis figures for one price: the recipe cost plus the order type's consumables, profit and margin before tax. */
export interface AnalysisFigures {
  price_minor: number; price_ex_tax_minor: number; ingredient_cost_minor: number | null; extra_cost_minor: number; total_cost_minor: number | null;
  profit_minor: number | null; margin_percent: number | null; food_cost_percent: number | null; over_target: boolean;
}
export interface AnalysisLine { item_name: string; quantity: string; unit_code: string; cost_minor: number; waste_percent?: number }
export interface AnalysisOrderType extends AnalysisFigures { order_type: string; consumables: AnalysisLine[] }
export interface AnalysisBlock extends AnalysisFigures { variant_id: ID | null; name: string; recipe: { id: ID; name: string; yield_qty: string } | null; lines: AnalysisLine[]; order_types: AnalysisOrderType[] }
/** GET /products/:id/analysis: one block per variant (or the base product), each with a row per order type. */
export interface ProductAnalysis { product: { id: ID; name: string; image_key: string | null; category_id: ID; base_price_minor: number }; target_percent: number; variants: AnalysisBlock[] }
export interface ProductBarcode { id?: ID; code: string; variant_id: ID | null; quantity: string; /** product form only: names a size created in the same save */ variant_name?: string }
/** GET /products/barcodes and /products/barcode_lookup */
export type BarcodeFormat = "ean13" | "upca" | "ean8" | "code128" | "qr";
export interface BarcodeRow { id: ID; code: string; quantity: string; product_id: ID; product_name: string; variant_id: ID | null; variant_name: string | null; price_minor: number; format: BarcodeFormat }
export interface Modifier { id: ID; name: string; name_ur: string | null; price_minor: number; sort_order: number; active: boolean }
export interface ModifierGroup { id: ID; name: string; min_select: number; max_select: number | null; required: boolean; sort_order: number; modifiers: Modifier[] }
export interface DealItem { id?: ID; product_id: ID; variant_id: ID | null; quantity: number; choice_group: string | null; /** An option's name (an item in a choice group), from the server. */ name?: string | null }
export interface Deal {
  id: ID; name: string; description: string | null; image_key: string | null; price_minor: number; active: boolean; show_online: boolean;
  valid_from: string | null; valid_to: string | null; tax_rate_id: ID | null; sort_order: number; items: DealItem[]; is_favourite?: boolean;
}

// ---- SPEC "Menu and catalog": Order Inventory consumables, Quick Add Menu, Product Codes, Import JSON ----
export type ConsumableOrderType = "dine_in" | "takeaway" | "delivery" | "walk_in" | "online";
export interface OrderTypeConsumable {
  id: ID; product_id: ID; variant_id: ID | null; variant_name: string | null; order_type: ConsumableOrderType | string; stock_item_id: ID; item_name: string;
  quantity: string; unit_id: ID; unit_code: string;
}
export interface OrderTypeConsumableInput { variant_id?: ID | null; order_type: string; stock_item_id: ID; quantity: string | number; unit_id: ID }
export interface QuickAddItem { id: ID; product_id: ID; variant_id: ID | null; position: number; name: string; variant_name: string | null; price_minor: number; image_key: string | null; active: boolean }
export interface ProductCode { id: ID; name: string; category: string; sku: string | null; pct_code: string | null }
export type MenuImportSource = "easalpha_json" | "arfapos_json" | "csv";
export interface MenuImportRow { line: number; category: string | null; name: string | null; name_ur: string | null; price_minor: number | null; sku: string | null; description: string | null; image: string | null; error: string | null }
export interface MenuImportPreview {
  source: MenuImportSource; rows: MenuImportRow[]; row_count: number; valid_count: number; error_rows: { line: number; error: string; name: string | null }[];
  categories: string[]; import_job_id: ID; parse_errors: string[];
}
export interface MenuImportResult { created: number; updated: number; skipped: number; menu_id: ID }
export interface Promotion {
  id: ID; name: string; kind: string; value: number; coupon_code: string | null; applies_to: string | null; target_ids: ID[] | null; days: string[] | null;
  start_time: string | null; end_time: string | null; valid_from: string | null; valid_to: string | null; unit_limit: number | null; units_sold: number;
  sold_out: boolean; active: boolean; min_order_minor: number | null;
}

export interface Catalog {
  generated_at: string;
  business: { id: ID; name: string; currency: string; time_zone: string; phone?: string | null; logo_key?: string | null; plan?: { code: string; name: string } | null; settings: BusinessSettings };
  branch: Branch | null;
  tax_rates: TaxRate[]; stations: Station[]; menus: Menu[]; categories: Category[]; products: Product[];
  modifier_groups: ModifierGroup[]; deals: Deal[]; promotions: Promotion[]; since: string | null;
  quick_add_items?: QuickAddItem[];
  /** Active regular discount tiers, so the till prices a regular customer's order offline (pos-regular). */
  regular_discount_tiers?: RegularDiscountTier[];
  /** The counters this till can sell from (Products, Areas); null while areas are off. */
  selling_areas?: TillAreas | null;
}
/** own_id: the area the admin put this till on; held: it may sell from that one only. */
export interface TillAreas { own_id: ID | null; held: boolean; areas: { id: ID; name: string; category_ids: ID[] }[] }

// ---- Orders ----
export type OrderType = "dine_in" | "takeaway" | "delivery" | "walk_in";
export type OrderStatus = "draft" | "held" | "placed" | "preparing" | "ready" | "served" | "dispatched" | "paid" | "closed" | "voided" | "refunded";
export const OPEN_STATUSES: OrderStatus[] = ["draft", "held", "placed", "preparing", "ready", "served", "dispatched"];

export interface OrderItemModifier { id?: ID; modifier_id: ID | null; name: string; price_minor: number; quantity: string | number }
export interface OrderItem {
  id: ID; product_id: ID | null; variant_id: ID | null; deal_id: ID | null; name: string; unit_price_minor: number; quantity: string;
  unit: string | null; modifiers_minor: number; line_subtotal_minor: number; line_discount_minor: number; line_tax_minor: number; line_total_minor: number;
  tax_rate: number; tax_inclusive: boolean; notes: string | null; station_id: ID | null; course: number; status: string; sent_at: string | null;
  bumped_at: string | null; cancelled_reason: string | null; open_item: boolean; price_overridden: boolean; deal_components: Record<string, unknown>[] | null;
  sort_order: number; modifiers: OrderItemModifier[];
  /** The scale label that prices the line (absent before 6 Nov 2026). */
  label_price_minor?: number | null;
}
export interface OrderSummary {
  id: ID; serial: number | null; label: string; till_serial: string | null; business_day: string; order_type: OrderType; source: string;
  /** The order's number with its day: 281226-6, or MAIN-281226-6 where the business has several branches (30 Dec 2026). Null before the order is placed. A paid order shows its receipt number, which is the same thing. */
  day_number?: string | null;
  status: OrderStatus; payment_status: string; table_id: ID | null; table_code: string | null; guest_name: string | null; covers: number | null;
  customer_id: ID | null; /** The customer's name and phone on order rows (since 6 Nov 2026). */ customer_name?: string | null; customer_phone?: string | null;
  /** The delivery's saved address (since the final round of 6 Nov 2026; absent from older servers). */ address_id?: ID | null;
  rider_id: ID | null; shift_id: ID | null; is_staff_meal: boolean;
  /** rounding_minor: all the rounding in total_minor (whole rupees plus cash); cash_rounding_minor: the cash part (absent before 17 Oct 2026). */
  subtotal_minor: number; discount_minor: number; service_charge_minor: number; tax_minor: number; rounding_minor: number; cash_rounding_minor?: number; tip_minor: number;
  delivery_charge_minor: number; total_minor: number; paid_minor: number; due_minor: number; item_count: number;
  /** Part refunds made while the order was completed: paid_minor still counts them, so the order holds paid_minor less this. On a full order, and on a list row of an open order paid above its total. */
  settled_refunds_minor?: number;
  /** A line still sent or being made: still on the kitchen's display, even once paid (absent before 22 Dec 2026). */
  cooking?: boolean;
  placed_at: string | null;
  /** The kitchen timer (31 Dec 2026): when cooking began, what moved by itself, when the till was told it is late. */
  kitchen_started_at?: string | null; kitchen_auto?: "started" | "ready" | null; kitchen_late_at?: string | null;
  /** A full order split on several accounts: what each account still carries of it, for a refund. */
  refund_accounts?: { customer_id: ID; name: string; khata_no?: string | number | null; amount_minor: number }[];
  ready_at: string | null; served_at: string | null; paid_at: string | null; closed_at: string | null; voided_at: string | null;
  void_reason: string | null; notes: string | null; payment_method_summary: string | null; receipt_number: string | null;
  taken_by_membership_id: ID | null; device_id: ID | null; client_created_at: string | null; created_at: string; updated_at: string;
  /** The waiter (SPEC Order Taker) the till picked on the order, with the name (since 8 Dec 2026; absent from older servers). */
  waiter_membership_id?: ID | null; waiter_name?: string | null;
  /** Who punched the order, named (since 22 Dec 2026; absent from older servers): the Orders screen's Cashier field. */
  cashier_name?: string | null;
  // SPEC statuses read over the internal ones, and the reopen/edit counters of the order story.
  spec_status: SpecStatus; spec_payment_status: SpecPaymentStatus; reopen_count: number; edit_count: number; reopened_at: string | null;
  unpaid_direct: boolean; completed_by_membership_id: ID | null; scheduled_for?: string | null;
}
export type SpecStatus = "pending" | "preparing" | "ready" | "dispatched" | "completed" | "cancelled";
export type SpecPaymentStatus = "paid" | "pending" | "unpaid" | "account" | "complimentary";
export type OrderEventType = "punched" | "reopened" | "edited" | "completed" | "cancelled" | "payment";
export interface OrderDiff { added: { name: string; quantity: string }[]; removed: { name: string; quantity: string }[]; changed: { name: string; from: string; to: string }[] }
export interface OrderEvent {
  id: ID; type: OrderEventType | string; user: string | null; role: string | null; at: string; diff: OrderDiff | null;
  amount_before: number | null; amount_after: number | null; note: string | null;
}
export interface OrderStory { punched_by: string | null; completed_by: string | null; collected_by: string | null; waiter?: string | null; reopen_count: number; edit_count: number; events: OrderEvent[] }
export interface CostAnalysis {
  order_id: ID; revenue_minor: number; cogs_minor: number; labour_minor: number; profit_minor: number; margin_percent: number | null;
  ingredients: { item: string; quantity: string; unit: string; cost_minor: number; line_id: ID | null; kind: string }[];
  items: { id: ID; name: string; quantity: string; revenue_minor: number; cost_minor: number }[];
}
/** GET /orders with a sort other than newest: page-based instead of cursor-based. */
export interface OrdersPage { data: OrderSummary[]; next_cursor: string | null; next_page: number | null }
export interface PendingOrders {
  tiles: { today: number; yesterday: number; last_30_days: number; previous_days: number; all_time: number; oldest_day: string | null };
  calendar: { day: string; count: number }[]; data: OrderSummary[]; next_cursor: string | null;
}
export interface OrderDiscount {
  id: ID; order_item_id: ID | null; promotion_id: ID | null; kind: string; value: number; amount_minor: number; reason: string | null;
  applied_by_membership_id: ID | null; approved_by_membership_id: ID | null;
}
export interface Order extends OrderSummary {
  items: OrderItem[];
  discounts: OrderDiscount[];
  events: { from: string | null; to: string; membership_id: ID | null; device_id: ID | null; reason: string | null; at: string }[];
  voids: { id: ID; reason: string; stock_action: string | null; amount_minor: number; by_membership_id: ID | null; approved_by_membership_id: ID | null; at: string }[];
  service_charge_percent: number; staff_meal_reason: string | null;
  // SPEC Charges and Tax: the per-order charge settings and the cashier's No Tax / rate choice.
  service_charge_fixed_minor?: number; delivery_charge_percent?: number; tax_choice?: TaxChoice | null; tax_rate_id?: ID | null;
  /** Where a delivery goes: the customer's saved address, or what a storefront guest typed (with their phone). */
  address_text?: string | null; guest_phone?: string | null;
  /** When a manager took the regular discount off this order: the server leaves it off from then on (since 7 Nov 2026). */
  regular_discount_removed_at?: string | null;
  story?: OrderStory;
}
export interface KitchenOrder extends OrderSummary { items: OrderItem[]; elapsed_seconds: number }
export interface KitchenTicket {
  id: ID; order_id: ID; station_id: ID | null; kind: string; serial: number | null; order_type: OrderType; table_code: string | null; waiter_name?: string | null;
  lines: Record<string, unknown>[]; printed_at: string | null; acknowledged_at: string | null; created_at: string;
}
export interface ReadyOrder { id: ID; serial: number | null; label: string; order_type: OrderType; ready_at: string | null }

export interface OrderLineInput {
  id?: ID; product_id?: ID; variant_id?: ID | null; deal_id?: ID; quantity: number; notes?: string | null; course?: number;
  modifiers?: { modifier_id: ID; quantity?: number }[]; open_item?: { name: string; price_minor: number }; price_override_minor?: number | null;
  deal_choices?: { product_id: ID; variant_id?: ID | null; quantity?: number }[];
  /** A scale label's printed price on a product sold by weight; null makes a label line an ordinary weighed line. */
  label_price_minor?: number | null;
}
export interface OrderInput {
  id?: ID; order_type: OrderType; source?: string; table_id?: ID | null; guest_name?: string | null; covers?: number | null; customer_id?: ID | null;
  notes?: string | null; client_created_at?: string; till_serial?: string | null; lines?: OrderLineInput[]; place?: boolean;
  is_staff_meal?: boolean; staff_meal_reason?: string | null; approver_pin?: string; delivery_charge_minor?: number; address_id?: ID | null;
  service_charge_percent?: number; service_charge_fixed_minor?: number; delivery_charge_percent?: number;
  /** The waiter who took the order (null clears it). */
  waiter_membership_id?: ID | null;
}
export type TaxChoice = "none" | "rate";

export interface OrdersSummary {
  business_day: string; orders: number; paid_orders: number; open_orders: number; voided_orders: number; revenue_minor: number; open_minor: number;
  voided_minor: number; discount_minor: number; tax_minor: number; service_charge_minor: number; average_order_minor: number;
  /** The money above follows the one revenue rule, as GET /reports/overview: sold_orders is its order count and
   *  refunds_minor what the day's refunds took off the revenue. */
  sold_orders: number; refunds_minor: number;
  by_type: Record<string, number>; by_status: Record<string, number>; by_source: Record<string, number>; staff_meals: number;
}

// ---- Payments ----
export interface PaymentMethod {
  id: ID; code: string; name: string; kind: string; payment_account_id: ID | null; active: boolean; works_offline: boolean; needs_reference: boolean; sort_order: number;
  /** Used by the system (canteen subsidy, salary deduction); the till never offers it. */
  internal?: boolean;
}
export interface Payment {
  id: ID; order_id: ID; method_code: string; amount_minor: number; tendered_minor: number | null; change_minor: number; tip_minor: number;
  reference: string | null; card_terminal_ref: string | null; status: string; received_by_membership_id: ID | null; shift_id: ID | null;
  business_day: string; received_at: string; /** whose part (split bill); absent before 8 Dec 2026 */ customer_id?: ID | null;
}
/** customer_id: whose part of a split bill this is (a group order, one part per person); a khata part goes on that person's own account. Left out: the order's customer. */
export interface PaymentInput { id?: ID; method_code: string; amount_minor: number; tendered_minor?: number; reference?: string; card_terminal_ref?: string; client_created_at?: string; customer_id?: ID; /** till only, for the local receipt; never sent */ customer_name?: string }
export interface Refund { id: ID; order_id: ID; method_code: string; amount_minor: number; reason: string; by_membership_id: ID | null; approved_by_membership_id: ID | null; business_day: string; refunded_at: string; /** whose account a khata refund credited */ customer_id?: ID | null }
export interface PaymentAccount {
  id: ID; branch_id: ID | null; name: string; kind: string; is_default: boolean; cashier_membership_id: ID | null; shift_id: ID | null;
  opening_balance_minor: number; current_balance_minor: number; active: boolean; bank_name: string | null; account_no: string | null;
}
export interface AccountEntry {
  id: ID; payment_account_id: ID; kind: string; amount_minor: number; business_day: string; ref_table: string | null; ref_id: ID | null;
  description: string | null; by_membership_id: ID | null; shift_id: ID | null; reversed_by_entry_id: ID | null; occurred_at: string;
}
export interface CustomerPayment {
  id: ID; number: number | string; customer_id: ID; direction: string; amount_minor: number; method_code: string | null; reference: string | null;
  collected_by_membership_id: ID | null; business_day: string; received_at: string;
}

export interface Receipt {
  receipt_number: string | null; /** The order's day number: on a bill not paid yet, which has no receipt number. */ day_number?: string | null; duplicate: boolean; printed_at: string;
  business: { name: string; legal_name: string | null; phone: string | null; email?: string | null; logo_key: string | null; currency: string };
  branch: { name: string; address: string | null; city: string | null; phone: string | null; tax_registration: TaxRegistration | null };
  header: string | null; footer: string | null; language: string; paper: string;
  order: { id: ID; serial: number | null; label: string; order_type: OrderType; table: string | null; business_day: string; placed_at: string | null; paid_at: string | null;
    cashier: string | null; /** The till (device) the order was taken on; receipts from before 6 Nov 2026 lack it. */ till?: string | null;
    customer: { name: string; phone: string | null; khata_no: string | null } | null; guest_name: string | null; notes: string | null;
    /** Staff meal (complimentary): the bill shows a "Staff meal" row and the reason; receipts from before 6 Nov 2026 lack both. */
    is_staff_meal?: boolean; staff_meal_reason?: string | null;
    /** The waiter who served the order, beside the cashier who took the money (since 8 Dec 2026). */
    waiter?: string | null };
  /** line_subtotal_minor (unit price with modifiers times quantity) is what a bill line shows; receipts from before 17 Oct 2026 lack it. */
  /** unit ("kg") marks a weighed line and label_price_minor a scale label that set its amount (both absent before 6 Nov 2026). */
  lines: { name: string; quantity: string; unit?: string | null; unit_price_minor: number; label_price_minor?: number | null; modifiers: { name: string; price_minor: number }[]; line_subtotal_minor?: number; line_total_minor: number; discount_minor: number; notes: string | null }[];
  totals: { subtotal_minor: number; discount_minor: number; service_charge_minor: number; tax_minor: number; tax_lines: { rate: number; inclusive: boolean; taxable_minor: number; tax_minor: number }[];
    delivery_charge_minor: number; rounding_minor: number; tip_minor: number; total_minor: number; paid_minor: number; due_minor: number };
  /** method is the method's code; method_name what prints ("Bank transfer"), absent on receipts from before 5 Dec 2026. */
  /** payer: who paid this part of a split bill (a group order names a person on every part); absent on an ordinary sale. */
  payments: { method: string; method_name?: string | null; amount_minor: number; tendered_minor: number | null; change_minor: number; reference: string | null; customer_id?: ID | null; payer?: { name: string; khata_no: string | number | null } | null }[];
  refunds: { method: string; method_name?: string | null; amount_minor: number; reason: string; /** a sharer's account the refund went back to */ payer?: string | null }[];
  /** The account balance as of this sale (negative: in credit); accounts: every account a share of a split bill went on, with its share and balance (absent before 8 Dec 2026). */
  khata: { balance_minor: number; accounts?: { customer_id: ID; name: string; khata_no: string | number | null; amount_minor: number; balance_minor: number }[] } | null;
  tax_invoice: { number: string | null; qr: string | null; status: string; authority?: string | null };
  feedback_whatsapp: string | null;
}

export interface PaymentResult { order: Order; payments: Payment[]; change_minor: number; receipt: Receipt | null }

// ---- Shifts ----
export interface CashMovement { id: ID; shift_id: ID; kind: string; amount_minor: number; reason: string | null; reference: string | null; by_membership_id: ID | null; approved_by_membership_id: ID | null; occurred_at: string }
export interface Shift {
  id: ID; branch_id: ID; device_id: ID | null; cashier_membership_id: ID; drawer_account_id: ID | null; business_day: string; status: string;
  settlement_status: string; opened_at: string; closed_at: string | null; opening_cash_minor: number; counted_cash_minor: number | null;
  approved_by_membership_id: ID | null; close_note: string | null; movements: CashMovement[]; expected_cash_minor?: number; over_short_minor?: number | null;
  /** On the shifts report: the shift's sales, the refunds it made (the revenue rule's) and its net sales after them. */
  cashier?: string | null; sales_minor?: number | null; refunds_minor?: number | null; net_sales_minor?: number | null;
  /** Whose shift it is: on a till the shift open there may be another cashier's (GET /shifts/current). */
  cashier_name?: string | null;
}
/** The drawer rows of a shift (Shift#cash_breakdown): outgoing rows are positive amounts of money out. Rows added by
 *  later builds are optional, as a Z report stored before them does not carry them. */
export interface ZReportCash {
  opening_minor: number; cash_sales_minor: number; cash_in_minor: number; cash_out_minor: number; expected_minor: number; counted_minor: number | null; over_short_minor: number | null;
  cash_refunds_minor?: number; khata_collected_minor?: number; khata_paid_out_minor?: number; drops_minor?: number; payouts_minor?: number; expenses_minor?: number;
  supplier_payments_minor?: number; supplier_refunds_minor?: number; rider_float_minor?: number; other_minor?: number;
}
export interface ZReport {
  shift_id: ID; business_day: string; opened_at: string; closed_at: string; cashier: string | null;
  /** Whose report it is; absent on Z reports stored before 5 Dec 2026. */
  business_name?: string | null; branch_name?: string | null; till?: string | null; shift_number?: number | null;
  orders: { total: number; paid: number; voided: number; open: number; staff_meals: number };
  /** tax_minor is all tax; tax_exclusive_minor the part added on top (a row of the sum) and tax_inclusive_minor the part
   *  already inside Gross. delivery_minor and the split are absent on Z reports stored before 5 Dec 2026. */
  sales: { gross_minor: number; discount_minor: number; service_charge_minor: number; delivery_minor?: number; tax_minor: number; tax_exclusive_minor?: number; tax_inclusive_minor?: number;
    rounding_minor: number; tips_minor: number; net_minor: number };
  by_payment_method: Record<string, number>; by_order_type: Record<string, number>;
  /** What went back through each method in the shift (since 30 Dec 2026; absent on Z reports stored before). */
  refunds_by_payment_method?: Record<string, number>;
  /** The name of each method code in by_payment_method ("Bank" -> "Bank transfer"). */
  payment_method_names?: Record<string, string>;
  refunds: { count: number; amount_minor: number }; voids: { count: number; amount_minor: number }; discounts: { count: number; amount_minor: number };
  cash: ZReportCash;
  khata: { collected_minor: number; on_account_minor: number };
  movements: { kind: string; amount_minor: number; reason: string | null; at: string }[];
}
export interface DayCloseShift {
  id: ID; cashier_membership_id: ID; over_short_minor: number | null; status: string;
  cashier?: string | null; settlement_status?: string; expected_minor?: number | null; counted_minor?: number | null;
}
export interface DayCloseStatus {
  business_day: string; locked: boolean; locked_at: string | null; reopened_at: string | null;
  shifts: { total: number; open: number; unsettled: number }; open_orders: number; drafts: number; ready: boolean;
  summary: { orders: number; paid: number; voided: number; net_sales_minor: number; discount_minor: number; tax_minor: number; by_payment_method: Record<string, number>; refunds_by_payment_method?: Record<string, number>; refunds_minor: number;
    shifts: DayCloseShift[] } | null;
}
/** One shift in a Day-End Settlement's detail: its count, the float it gave back to the safe and what was cleared. */
export interface DayEndShiftDetail {
  shift_id: ID; cashier_membership_id: ID; cashier?: string | null; business_day: string; amount_minor: number;
  expected_minor?: number | null; counted_minor?: number | null; over_short_minor?: number | null; float_to_safe_minor?: number;
}

// ---- Customers ----
export interface Address { id: ID; customer_id: ID; label: string | null; line1: string | null; line2: string | null; area: string | null; city: string | null; lat: number | null; lng: number | null; is_default: boolean; text: string }
export interface Customer {
  id: ID; khata_no: string | null; name: string; phone: string | null; email: string | null; company: string | null; group_id: ID | null; source: string; status: string;
  is_walk_in: boolean; credit_limit_minor: number | null; balance_minor: number; loyalty_points: number; birthday: string | null; whatsapp_opt_in: boolean;
  orders_count: number; net_spent_minor: number; last_order_at: string | null; notes: string | null; archived_at: string | null; created_at: string;
  addresses?: Address[]; group?: { id: ID; name: string; discount_percent: number } | null;
  /** Hostel, canteen and office accounts: room or unit, roll or ID number, guardian; notify_guardian sends account messages to the guardian too. */
  room?: string | null; member_no?: string | null; guardian_name?: string | null; guardian_phone?: string | null; notify_guardian?: boolean;
  /** The names before each change of name, newest first. */
  old_names?: OldName[];
}
export interface OldName { name: string; until?: string | null; by?: string | null }
/** GET /customers/duplicates */
export interface DuplicateCustomer {
  id: ID; name: string; khata_no: string | number | null; phone: string | null; member_no: string | null; room: string | null; guardian_name: string | null; guardian_phone: string | null;
  balance_minor: number; last_order_at: string | null; reasons: string[]; old_names?: OldName[];
}
export type AdjustmentKind = "opening" | "adjustment" | "reversal";
export interface CustomerAdjustment {
  id: ID; number: number; label: string; customer_id: ID; kind: AdjustmentKind; amount_minor: number; reason: string; effective_on: string; business_day: string;
  by_membership_id: ID | null; approved_by_membership_id: ID | null; reverses_id: ID | null; reverses_label: string | null; reversed: boolean; reversed_by_label: string | null; created_at: string;
}
export interface LedgerTotals { charges_minor: number; payments_minor: number; refunds_minor: number; paid_out_minor: number; adjustments_minor: number }
export interface CustomerBill {
  from: string; to: string; number: string; period_label: string; bill_date: string; due_on: string | null; filename: string;
  brought_forward_minor: number; closing_balance_minor: number; totals: LedgerTotals; entries: LedgerEntry[];
  customer: { id: ID; name: string; khata_no: number; member_no: string | null; room: string | null; phone: string | null; guardian_name: string | null; guardian_phone: string | null; company: string | null; credit_limit_minor: number | null };
  business: { name: string; phone: string | null; currency: string; address: string | null; footer: string | null };
  /** admin: the public link sent on WhatsApp */ link?: string;
  /** public page: the PDF and the balance today */ pdf_url?: string; balance_now_minor?: number;
}
export interface CustomerBillsRow { customer: Customer; brought_forward_minor: number; closing_balance_minor: number; totals: LedgerTotals; entries_count: number; phones: string[] }
export interface BillRunResult { customer_id: ID; name: string; khata_no: number; status: "sent" | "failed" | "skipped"; due_minor?: number; to?: string[]; error?: string }
export interface BillRun {
  id: ID; period_from: string; period_to: string; due_on: string | null; trigger: "auto" | "manual"; status: "running" | "done"; customers_count: number;
  sent_count: number; failed_count: number; skipped_count: number; by_membership_id: ID | null; created_at: string; results?: BillRunResult[];
}
export interface CustomerBillsResponse { from: string; to: string; due_on: string | null; rows: CustomerBillsRow[]; totals: { customers: number; due_minor: number; charges_minor: number; payments_minor: number }; last_run: BillRun | null }
export interface CustomerGroup { id: ID; name: string; discount_percent: number; customer_count: number | null; archived_at: string | null }
export interface LedgerEntry {
  at: string; kind: string; amount_minor: number; order_id?: ID; order_label?: string; /** charge: the whole order, when part of it was paid another way */ order_total_minor?: number; /** charge: how many people paid a share of the order (a group order); 1 or absent for an ordinary sale */ payers?: number; business_day: string; ref: ID; number?: string | number; method?: string | null; reference?: string | null; balance_minor: number;
  /** The date the entry counts on (adjustments: their effective date). */
  date?: string;
  /** charge: "2x Chai, 1x Samosa"; adjustments: label, reason and reversal links; payments: method name. */
  items?: string; label?: string; reason?: string; reverses_label?: string | null; reversed?: boolean; method_name?: string | null;
  /** payment: the staff member who took the money. */ collected_by?: string | null;
}
export interface Aging { current: number; "31_60": number; "61_90": number; over_90: number; total: number }
export interface Ledger {
  customer: Customer; balance_minor: number; aging: Aging; entries: LedgerEntry[];
  /** ?from=&to= gives a period: the balance before it, totals inside it and the balance at its end. */
  from?: string; to?: string; brought_forward_minor?: number; closing_balance_minor?: number; totals?: LedgerTotals;
}
export interface AgingReport { as_of: string; rows: { customer: Customer; aging: Aging }[]; totals: Aging; customers_with_due: number }
export interface CustomerLookup { found: boolean; phone?: string | null; customer?: Customer; last_order?: Order | null }

// ---- Tables ----
export interface DiningTable {
  id: ID; branch_id: ID; floor_id: ID | null; code: string; name: string | null; seats: number; location: string | null; status: string;
  position: { x?: number; y?: number; w?: number; h?: number } | null; qr_token: string | null; merged_into_table_id: ID | null; current_order_id: ID | null;
  waiter_membership_id: ID | null; current_order?: OrderSummary | null; archived_at: string | null;
}
export interface Floor { id: ID; branch_id: ID; name: string; sort_order: number; layout: Record<string, unknown> | null; tables?: DiningTable[] }

// ---- Sync ----
export type SyncRecordType = "order" | "order_update" | "payment" | "refund" | "void" | "shift_open" | "shift_close" | "cash_movement" | "meal_claim" | "customer_payment";
export interface SyncRecord { type: SyncRecordType; id: ID; membership_id?: ID; payload: Record<string, unknown> }
export interface SyncResult { id: ID; type: string; status: "accepted" | "duplicate" | "rejected"; code?: string; message?: string; details?: { permissions?: string[]; labels?: Record<string, string> } }
export interface SyncPushResponse { batch_id: ID; results: SyncResult[]; server_time: string }
export interface SyncRejection {
  id: ID; device_id: ID | null; record_type: string; record_id: ID; code: string; message: string; payload: Record<string, unknown>;
  resolved_at: string | null; resolution: string | null; created_at: string;
}
export interface SyncChanges {
  cursor: string; since: string | null; business: Business; branch: Branch; menus: Menu[]; categories: Category[]; products: Product[];
  modifier_groups: ModifierGroup[]; deals: Deal[]; promotions: Promotion[]; tax_rates: TaxRate[]; stations: Station[]; payment_methods: PaymentMethod[];
  floors: Floor[]; tables: DiningTable[]; customers: Customer[]; staff: TillStaff[]; settings: BusinessSettings; day_locked: boolean;
  quick_add_items?: QuickAddItem[]; settings_version?: number; selling_areas?: TillAreas | false;
  /** The whole active list every time; customers archived since the cursor. */
  regular_discount_tiers?: RegularDiscountTier[]; archived_customer_ids?: ID[];  canteen?: CanteenSync | null;
}

// ---- Tax invoices ----
export interface TaxInvoice {
  id: ID; order_id: ID; order_label: string; authority: string; status: string; invoice_number: string | null; qr_payload: string | null; attempts: number;
  last_error: string | null; next_attempt_at: string | null; sent_at: string | null; total_minor: number | null; created_at: string;
}
export interface TaxQueueSummary { tax_enabled?: boolean; queued: number; failed: number; accepted: number; oldest_pending_at: string | null; last_accepted_at: string | null; registered: boolean; registration: Record<string, string> }

// ---- Reports ----
export interface ReportOverview {
  from: string; to: string; orders: number; revenue_minor: number; subtotal_minor: number; discount_minor: number; tax_minor: number; service_charge_minor: number;
  tips_minor: number; refunds_minor: number; average_order_minor: number; voided: number; voided_minor: number; staff_meals: number; open: number; open_minor: number;
  by_payment_method: Record<string, number>; refunds_by_payment_method?: Record<string, number>; by_order_type: Record<string, number>; by_source: Record<string, number>; customers: number;
}
export interface ByDayRow { business_day: string; orders: number; revenue_minor: number; discount_minor: number; tax_minor: number }
export interface ByHourRow { hour: number; orders: number; revenue_minor: number }
/** revenue_minor is item sales: the lines incl. tax, after discounts and refunds. quantity is in unit ("pcs", or kg/g for a weighed item). */
export interface ItemRow { product_id: ID | null; deal_id: ID | null; name: string; unit?: string; quantity: number; revenue_minor: number; discount_minor: number; orders: number }
/** quantity is null when the category sold in more than one unit; quantities has one figure per unit. */
export interface CategoryRow { category_id: ID | null; name: string; quantity: number | null; quantities?: Record<string, number>; revenue_minor: number }
export interface CashierRow { membership_id: ID | null; name: string | null; orders: number; revenue_minor: number; discount_minor: number; voids: number }
export interface VoidsReport { from: string; to: string; count: number; amount_minor: number; rows: { order_id: ID; label: string; amount_minor: number; reason: string; stock_action: string | null; by: string | null; approved_by: string | null; at: string }[] }
/** count and amount_minor are the discounts given on orders; product_discount_minor the products' own; total_minor both (the overview's Discounts). rows holds the latest rows_shown of count. */
export interface DiscountsReport { from: string; to: string; count: number; amount_minor: number; product_discount_minor?: number; total_minor?: number; rows_shown?: number; by_reason: Record<string, number>; rows: { order_id: ID; label: string; kind: string; value: number; amount_minor: number; reason: string | null; by: string | null; approved_by: string | null; at: string }[] }
export interface ModifiedRow { order_id: ID; label: string; status: string; total_minor: number; tickets: { kind: string; at: string; lines: string[] }[] }
export interface CustomerRow { customer_id: ID; name: string | null; phone: string | null; orders: number; revenue_minor: number; last_order_at: string | null; balance_minor: number | null }
export interface GrandReport { from: string; to: string; overview: ReportOverview; by_day: ByDayRow[]; items: ItemRow[]; categories: CategoryRow[]; cashiers: CashierRow[]; voids: Omit<VoidsReport, "rows">; discounts: Omit<DiscountsReport, "rows">; shifts: Shift[] }
export interface Dashboard {
  business_day: string; today: ReportOverview; yesterday: { orders: number; revenue_minor: number }; same_day_last_week: { orders: number; revenue_minor: number };
  month_to_date: { orders: number; revenue_minor: number; discount_minor: number }; same_period_last_month: { orders: number; revenue_minor: number };
  change_vs_last_week_percent: number | null; change_vs_yesterday_percent: number | null; open_orders: number; open_minor: number; shifts_open: number; day_locked: boolean;
  /** false while the owner has switched tax off: there is no tax queue to show. */
  tax_enabled?: boolean; tax_queue: { queued: number; failed: number }; needs_attention: number; khata_outstanding_minor: number; top_items: ItemRow[]; recent_orders: OrderSummary[];
  trend_7_days: ByDayRow[]; checklist: { key: string; done: boolean }[]; low_stock: unknown;
}

/** SPEC top-bar pills, from GET /me and GET /reports/dashboard/spec. */
export interface HeaderPills { open_orders_today: number; open_orders_previous: number; low_stock_items: number }
export type DashboardPeriod = "today" | "yesterday" | "7d" | "30d" | "month" | "custom";
export interface DashboardSpec {
  period: DashboardPeriod; from: string; to: string;
  cards: { total_products: number; total_revenue_minor: number; open_minor: number; incl_open_minor: number; total_orders: number; cancelled_orders: number; total_customers: number; expenses_minor: number };
  charts: { sales_by_hour: ByHourRow[]; products_by_category: { category: string; products: number }[]; order_status: { status: SpecStatus; orders: number }[]; expenses_by_category: { category: string; count: number; amount_minor: number }[] };
  top_selling: ItemRow[]; pills: HeaderPills;
}

/** GET /reports/business_overview (ARFAPOS Reports home). */
export interface BusinessOverview {
  business_day: string;
  today: { revenue_minor: number; orders: number; average_order_minor: number; gross_margin_percent: number | null; gross_profit_minor: number | null; active_customers: number; total_customers: number; active_staff: number; completed: number; pending: number; cancelled: number };
  yesterday: { revenue_minor: number; orders: number };
  change_vs_yesterday_percent: number | null;
  week: { this_minor: number; last_minor: number; change_percent: number | null };
  month: { this_minor: number; last_minor: number; change_percent: number | null };
  health: { revenue_growth: boolean; gross_margin: boolean; low_stock: boolean; order_volume: boolean; positive: number; of: number };
  top_products: ItemRow[]; recent_orders: OrderSummary[]; low_stock: { id: ID; name: string; quantity: string; minimum_qty: string; unit: string | null }[]; pending_payments: OrderSummary[];
}

/** GET /reports/arfapos/:report (docs/FLOWS.md, Reports). */
export interface ArfaSales { from: string; to: string; cards: { revenue_minor: number; orders: number; customers: number; average_order_minor: number; products_sold: number; deals_sold: number }; by_day: ByDayRow[]; by_hour: ByHourRow[]; by_type: Record<string, number>; by_payment_method: Record<string, number>; refunds_by_payment_method?: Record<string, number>; top: ItemRow[]; products: ItemRow[]; deals: ItemRow[] }
export interface ArfaGrandDetail {
  payments_received: { id: ID; date: string; customer: string | null; customer_id: ID | null; method: string | null; note: string | null; amount_minor: number }[];
  method_codes: string[]; daily: { date: string; methods: Record<string, number>; /** The day's refunds by the method they went back through. */ refunds?: Record<string, number>; unpaid_minor: number; total_minor: number }[];
  order_breakdown: Record<"counted_in_sales" | "still_open" | "complimentary" | "cancelled", { count: number; amount_minor: number }>; by_status: { status: string; orders: number }[];
}
export interface ArfaCalendarExtras { open_by_day: Record<string, number>; unpaid_by_day: Record<string, number>; expenses_minor: number; payorders_minor: number; finance_net_minor: number; available_balance_minor: number }
export interface ArfaCalendarDay {
  day: string; cards: { total_sales_minor: number; orders: number; avg_order_minor: number; cash_in_hand_minor: number };
  sales: { cash_minor: number; bank_other_minor: number; on_account_minor: number; total_minor: number; open_orders: number; open_minor: number; discounts_minor: number };
  finance: { expenses_minor: number; payorders_minor: number; received_minor: number; paid_minor: number; net_minor: number; opening_minor: number; cash_in_hand_minor: number; received_rows: { customer: string | null; amount_minor: number; reference: string | null }[] };
  methods: { method: string; count: number; amount_minor: number; refunds_minor?: number; net_minor?: number }[];
}
export interface ArfaFinancial {
  from: string; to: string; cards: { sales_minor: number; expenses_minor: number; cogs_minor: number; net_profit_minor: number; net_margin_percent: number | null };
  /** The books' Profit and Loss, line for line (Finance::ProfitLoss): gross profit = net - cogs; operating = expenses + waste + stock differences + other entries; net profit = gross profit - operating. */
  pnl: { sales_minor: number; tax_minor: number; net_minor: number; cogs_minor: number; waste_minor: number; gross_profit_minor: number; gross_margin_percent: number | null; expenses_minor: number; stock_differences_minor?: number; other_minor?: number; operating_minor: number; net_profit_minor: number };
  /** revenue_minor: the day's sales with tax; income_minor: the same before tax and tips; cost_minor: cost of goods and waste; profit_minor: the books' net profit of the day, so the days add up to Net Profit. */
  daily: { date: string; revenue_minor: number; income_minor: number; cost_minor: number; expenses_minor: number; profit_minor: number }[]; expenses_by_category: { category: string; count: number; amount_minor: number; percent: number }[];
  by_payment_method: Record<string, number>; refunds_by_payment_method?: Record<string, number>; aging: Record<string, number>;
  receivables: { customer_id: ID; customer: string | null; khata_no: number | null; owed_minor: number; over_30_minor: number; over_90_minor: number }[];
  /** revenue_minor: what the order keeps, tax included; net_minor: the same before tax and tips, which profit and margin are worked out on. */
  orders_cogs: { order_id: ID; order: string; date: string; order_type: string; revenue_minor: number; net_minor: number; kitchen_minor: number; recipe_minor: number; other_minor: number; cogs_minor: number; profit_minor: number; margin_percent: number | null }[];
}
export interface ArfaProductRow { product_id: ID | null; deal_id: ID | null; name: string; kind: "product" | "deal"; category: string | null; quantity: number; orders: number; revenue_minor: number; /** The lines' total before tax: profit and margin are on this. */ net_minor: number; avg_price_minor: number; percent: number; /** What the sold lines took from stock (the ledger); null when they took none. */ cogs_minor: number | null; profit_minor: number | null; margin_percent: number | null; inventory: { item: string; per_unit: number; unit: string | null; used: number }[] }
export interface ArfaProducts { from: string; to: string; cards: { products_sold: number; product_revenue_minor: number; deals_sold: number; deal_revenue_minor: number }; by_category: { category: string; revenue_minor: number }[]; products: ArfaProductRow[]; deals: ArfaProductRow[]; order_takers: { id: ID; name: string | null }[]; categories: { id: ID; name: string }[] }
export interface ArfaCategories { from: string; to: string; cards: { revenue_minor: number; items_sold: number; categories: number; avg_per_category_minor: number }; rows: { category_id: ID | null; category: string; items_sold: number | null; quantities?: Record<string, number>; revenue_minor: number; share_percent: number; products: number }[] }
export interface ArfaOrderTakerRow { membership_id: ID | null; name: string; completed: number; pending: number; cancelled: number; sales_minor: number; service_charge_minor: number; avg_order_minor: number; status: string; discounted_orders: number; discount_minor: number; gross_minor: number; net_minor: number; discount_percent: number; impact_percent: number; with_service_charge: number; without_service_charge: number; coverage_percent: number }
export interface ArfaOrderTakers { from: string; to: string; cards: { order_takers: number; active: number; sales_minor: number; orders: number; avg_order_minor: number; service_charge_minor: number; discount_minor: number; no_service_charge: number; discount_rate_percent: number }; by_category: { category: string; revenue_minor: number }[]; by_type: Record<string, number>; rows: ArfaOrderTakerRow[]; categories: { id: ID; name: string }[] }
export interface ArfaCashiers { from: string; to: string; cards: { staff: number; active: number; sales_minor: number; orders: number; avg_order_minor: number }; efficiency: { name: string; orders_per_hour: number }[]; sessions_by_day: { date: string; sessions: number }[]; rows: { rank: number; membership_id: ID | null; name: string; role: string | null; orders: number; sales_minor: number; avg_order_minor: number; sessions: number; hours: number; orders_per_hour: number | null; status: string }[] }
export interface ArfaCashierTillExtras { still_unpaid_minor: number; still_unpaid_orders: number; last_settled: Record<string, string> }
export interface ArfaCustomerLedger { cards: { outstanding_minor: number; customers_with_due: number; unpaid_orders: number; customers: number }; rows: { customer_id: ID; customer: string | null; phone: string | null; khata_no: number | null; outstanding_minor: number; status: "due" | "overdue" | "over_limit"; last_payment_on: string | null }[]; unpaid: { order_id: ID; order: string; date: string; customer: string | null; phone: string | null; days_overdue: number; order_type: string; total_minor: number; paid_minor: number; due_minor: number; status: string }[] }
/** GET /reports/arfapos/order_taker_daily?day= : the Order Taker popup's Daily Report tab. */
export interface ArfaOrderTakerDaily { day: string; method_codes: string[]; cards: { orders: number; revenue_minor: number; open_orders: number; open_minor: number; staff_active: number }; rows: { membership_id: ID | null; name: string; orders: number; revenue_minor: number; methods: Record<string, number>; account_minor: number; /** Orders still open, and what they still owe: not in orders or revenue. */ open_orders: number; open_minor: number }[] }
export interface ArfaOperations { from: string; to: string; cards: { deliveries: number; tables: number; tables_occupied: number; occupancy_percent: number; cancelled: number; orders: number }; by_status: { status: string; orders: number }[]; riders: { rider_id: ID; name: string; total: number; completed: number; success_percent: number; revenue_minor: number; avg_order_minor: number; status: string }[]; tables: { table_id: ID; table: string; orders: number; revenue_minor: number; status: string }[]; suppliers: { supplier_id: ID; supplier: string; purchases_minor: number; payments_minor: number; balance_minor: number }[] }
export interface ArfaOrderChanges {
  from: string; to: string; cards: { cancelled: number; value_lost_minor: number; modified: number; reopened: number; net_impact_minor: number; most_active: { name: string | null; events: number } | null };
  by_staff: { staff: string; cancelled: number; modified: number; reopened: number; net_impact_minor: number }[]; by_type: { order_type: string; cancelled: number; modified: number; reopened: number; lost_minor: number; total: number }[];
  events: { id: ID; at: string; order_id: ID; order: string; order_type: string; punched_by: string | null; completed_by: string | null; changed_by: string | null; role: string | null; event: string; kind: string; detail: string; impact_minor: number }[];
  reasons: { reason: string; count: number }[]; staff: { id: ID; name: string | null }[];
}
export interface ArfaRiders { from: string; to: string; cards: { riders: number; active: number; deliveries: number; completed: number; order_value_minor: number; fees_minor: number }; rows: { rank: number; rider_id: ID; rider: string; phone: string | null; total: number; completed: number; pending: number; cancelled: number; order_value_minor: number; fees_minor: number; success_percent: number; status: string; avg_minutes: number | null }[]; riders_list: { id: ID; name: string }[] }
export interface ArfaVouchers {
  from: string; to: string; cards: { redemptions: number; discount_minor: number; revenue_minor: number; net_revenue_minor: number; discount_ratio_percent: number; reversed: number };
  lifecycle: { made: number; sent: number; redeemed: number; cancelled: number; usable: number; expired_unused: number; rate_percent: number };
  per_day: { date: string; discount_minor: number; redeemed: number }[]; attempts: { redeemed: number; failed: number; reasons: { reason: string; count: number }[] }; by_cashier: { name: string; redemptions: number; discount_minor: number }[];
  batches: { batch_id: ID; batch: string; offer: string; kind: string; made: number; sent: number; used: number; rate_percent: number; discount_minor: number; revenue_minor: number; avg_basket_minor: number }[];
  ledger: { id: ID; at: string; code: string | null; batch: string | null; order_id: ID; order: string; customer: string | null; cashier: string | null; discount_minor: number; order_total_minor: number; status: string }[];
  batch_list: { id: ID; name: string; kind: string }[];
}
export interface ArfaLoyalty { from: string; to: string; cards: { issued: number; taken_back: number; net_issued: number; redeemed: number; redemption_rate_percent: number; discount_minor: number; point_worth_minor: number | null; rupees_per_point: number; outstanding: number; liability_minor: number; never_redeemed: number; orders: number; orders_earned: number; attach_rate_percent: number; sales_earned_minor: number; cost_minor: number }; ledger: { id: ID; at: string; customer_id: ID; customer: string | null; kind: string; points: number; balance_after: number; order_id: ID | null; order: string | null; note: string | null; by: string | null }[] }
export interface ArfaRegularDiscounts { from: string; to: string; cards: { rewards: number; total_reward_minor: number; share_percent: number; cost_minor: number; rewarded_sales_minor: number; came_back: number; customers_rewarded: number; return_gap_days: number | null; rewarded_more_than_once: number; avg_time_away_days: number | null; avg_ticket_minor: number }; by_tier: { tier_id: ID | null; tier: string; within_days: number | null; orders: number; amount_minor: number; share_percent: number }[]; ledger: { id: ID; at: string; customer_id: ID | null; customer: string | null; tier: string | null; order_id: ID; order: string; discount_minor: number; order_total_minor: number }[]; tiers: { id: ID; name: string }[] }

export interface Notification { id: ID; kind: string; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string }

// ---- Stock (Phase 2) ----
export type UnitKind = "weight" | "volume" | "count";
/** conversions: the unit's stored pairs, { to_unit_id: factor }, sent by GET /units only (a unit inside an item or a recipe comes without them). The server converts with a stored pair before the base factors, and so does factorTo in lib/units.ts. */
export interface Unit { id: ID; code: string; name: string; kind: UnitKind; factor_to_base: string; is_base: boolean; archived_at: string | null; conversions?: Record<ID, string> }
export interface StockSection { id: ID; branch_id: ID; name: string; slug: string; sort_order: number; is_default: boolean; is_system: boolean; cogs_primary: boolean; archived_at: string | null }
/** GET /unit_conversions: one row per direction (1 kg = 1000 g and 1 g = 0.001 kg are two rows). */
export interface UnitConversion { id: ID; from_unit_id: ID; to_unit_id: ID; from_code: string; to_code: string; factor: string }
export interface StockLevelRef { section_id: ID; quantity: string; value_minor: number }
export interface StockItem {
  id: ID; name: string; name_ur: string | null; sku: string | null; category: string | null; purchase_category: string | null; active: boolean; barcode: string | null; base_unit: Unit; purchase_unit: Unit | null;
  minimum_qty: string; reorder_qty: string; avg_cost_minor_per_base: string; track_expiry: boolean; is_packaging: boolean; archived_at: string | null; created_at: string;
  levels?: StockLevelRef[]; quantity?: string; value_minor?: number;
}
export type StockDocumentKind = "receive" | "po_receipt" | "transfer" | "waste" | "adjustment" | "count" | "opening_balance" | "production" | "supplier_return";
/** SPEC statuses; "cancelled" is the legacy spelling of voided on older rows. */
export type StockDocumentStatus = "draft" | "awaiting_approval" | "in_transit" | "posted" | "voided" | "cancelled";
export interface StockDocumentLine {
  id: ID; stock_item_id: ID; item_name: string; unit_id: ID; unit_code: string; quantity: string; base_quantity: string; base_unit_code?: string; unit_cost_minor: number | null;
  batch_no: string | null; expires_on: string | null; counted_qty: string | null; expected_qty: string | null; note: string | null;
}
export interface StockDocument {
  id: ID; number: number; label: string; kind: StockDocumentKind; status: StockDocumentStatus; branch_id: ID; from_section_id: ID | null; to_section_id: ID | null;
  supplier_id: ID | null; goods_receipt_id: ID | null; purchase_order_id: ID | null; reason: string | null; invoice_ref: string | null; note: string | null; business_day: string;
  posting_date: string | null; approved_by_membership_id: ID | null; dispatched_at: string | null; received_at: string | null;
  posted_at: string | null; cancelled_at: string | null; by_membership_id: ID | null; posted_by_membership_id: ID | null; created_at: string;
  line_count: number; total_cost_minor: number; lines?: StockDocumentLine[];
  /** With the full document: the posted goods receipt or purchase return this is the stock of. It is cancelled there, not voided in Stock Actions. */
  owner?: { type: "goods_receipt" | "purchase_return"; id: ID; label: string } | null;
}
export interface StockDocumentLineInput { stock_item_id: ID; unit_id?: ID; quantity?: number | string; unit_cost_minor?: number | null; batch_no?: string | null; expires_on?: string | null; counted_qty?: number | string; note?: string | null }
export interface StockDocumentInput {
  kind: StockDocumentKind; from_section_id?: ID | null; to_section_id?: ID | null; supplier_id?: ID | null; reason?: string | null; invoice_ref?: string | null; note?: string | null;
  client_id?: ID; lines: StockDocumentLineInput[]; post?: boolean; submit?: boolean; posting_date?: string | null; purchase_order_id?: ID | null;
}
/** POST /stock/reset: the adjustment documents that zeroed each section. */
export interface StockResetResult { documents: StockDocument[] }
/** POST /stock/rebuild_balances: rows rebuilt per cache. */
export interface RebuildBalancesResult { stock_levels: number; payment_accounts: number; customers: number; suppliers: number }
export type StockLedgerKind = "sale" | "sale_return" | "receive" | "transfer_in" | "transfer_out" | "waste" | "adjustment" | "count" | "production_in" | "production_out" | "supplier_return" | "packaging" | "opening";
export interface StockLedgerEntry {
  id: ID; business_day: string; occurred_at: string; kind: StockLedgerKind; section_id: ID | null; section_name: string | null; stock_item_id: ID; item_name: string | null;
  unit_code: string | null; quantity: string; before_qty: string; after_qty: string; unit_cost_minor: string; value_minor: number; reason: string | null; ref_table: string | null;
  ref_id: ID | null; punched_by_membership_id: ID | null; completed_by_membership_id: ID | null; reversed_by_entry_id: ID | null; reverses_entry_id: ID | null;
}
export interface StockLevelRow { item: StockItem; quantity: string; value_minor: number; below_minimum: boolean; negative: boolean; sections: StockLevelRef[] }
export interface StockLevelsReport { rows: StockLevelRow[]; total_value_minor: number; negative_count: number; below_minimum_count: number }
export interface StockValuationRow { section: StockSection; value_minor: number; items: number }
export interface DailySheetRow { item: StockItem; opening: string; in: string; out: string; waste: string; sale: string; adjusted: string; closing: string; closing_value_minor: number }
export interface DailySheet { section: StockSection; business_day: string; rows: DailySheetRow[]; closing_value_minor: number }
export interface WasteRow { key: string; entries: number; quantity: string; value_minor: number; waste_value_minor: number }
export interface WasteReport { from: string; to: string; group_by: "reason" | "item"; rows: WasteRow[]; total_value_minor: number; entries: StockLedgerEntry[] }
export interface InventorySettings {
  day_lock_date: string | null; counting_open: boolean; allow_manual_below_zero: boolean; return_on_cancel: boolean; weight_display: "auto" | "g" | "kg"; volume_display: "auto" | "ml" | "l";
  food_cost_target_percent: number; require_recipe_to_live: boolean; deduct_stock_on_sale: boolean;
}
export interface StockImportRow { line: number; name: string; sku: string | null; category: string | null; unit: string; purchase_unit: string | null; minimum: string | null; reorder: string | null; opening_qty: string | null; cost: string | null; section: string | null; error: string | null; /** The row is imported, and this part of it is left out. */ note?: string | null }
export interface StockImportPreview { rows: StockImportRow[]; row_count: number; valid_count: number; error_rows: { line: number; name: string; error: string }[] }
export interface StockImportResult { created: number; updated: number; skipped: number; opening_documents: string[]; /** Opening quantities left out: the item already had stock movements in that section. */ opening_skipped?: number }

// ---- Recipes (Phase 2) ----
export interface FoodCost { cost_minor: number; price_ex_tax_minor: number; percent: number | null; target_percent: number; over_target: boolean }
export interface RecipeLine {
  id: ID; stock_item_id: ID; item_name: string; unit_id: ID; unit_code: string; quantity: string; base_quantity: string; base_unit_code: string; waste_percent: number; cost_minor: number; sort_order: number;
}
export interface Recipe {
  id: ID; name: string; product_id: ID | null; variant_id: ID | null; product_name: string | null; variant_name: string | null; output_stock_item_id: ID | null; output_item_name: string | null;
  yield_qty: string; yield_unit: Unit | null; source_section_id: ID | null; cost_minor: number; unit_cost_minor: number; is_sub_recipe: boolean; line_count: number; notes: string | null;
  archived_at: string | null; updated_at: string; food_cost?: FoodCost | null; lines?: RecipeLine[];
}
export interface RecipeLineInput { stock_item_id: ID; unit_id?: ID; quantity: string | number; waste_percent?: string | number }
export interface RecipeInput {
  id?: ID; product_id?: ID | null; variant_id?: ID | null; output_stock_item_id?: ID | null; name: string; yield_qty?: string | number; yield_unit_id?: ID | null; source_section_id?: ID | null; notes?: string | null; lines: RecipeLineInput[];
}
export interface RecipeCoverage { products: number; with_recipe: number; percent: number; missing: { id: ID; name: string; category_id: ID | null }[] }
export interface RecipeFlag { recipe_id: ID; recipe: string; stock_item_id: ID; item: string; quantity: string; typical: string; unit: string; message: string }
export interface FoodCostRow extends FoodCost { recipe_id: ID; product_id: ID; variant_id: ID | null; name: string; product: string; variant: string | null }
export interface FoodCostReport { target_percent: number; over_target: number; data: FoodCostRow[] }
export interface ProductionBatch {
  id: ID; recipe_id: ID; recipe_name: string; stock_document_id: ID | null; document_label: string | null; stock_section_id: ID | null; quantity_produced: string; cost_minor: number; produced_at: string; by_membership_id: ID | null;
  /** The batch's document was voided in Stock Actions: its stock went back. */
  voided?: boolean;
}
export interface PackagingRule { id: ID; branch_id: ID | null; order_type: OrderType; stock_item_id: ID; item_name: string; unit_code: string; quantity: string }
export type DeductionAuditStatus = "ok" | "missing" | "partial" | "reversed" | "waste" | "skipped" | "error";
export interface DeductionAudit {
  id: ID; order_id: ID; order_label: string; business_day: string; status: DeductionAuditStatus; entries: number; detail: { entries?: number; missing?: string[]; error?: string; [k: string]: unknown } | null; checked_at: string;
}
export interface ConsumptionReport { from: string; to: string; rows: { item: StockItem; quantity: string; value_minor: number }[]; total_value_minor: number }

// ---- Suppliers and purchasing (Phase 2) ----
export interface Supplier {
  id: ID; name: string; contact_name: string | null; phone: string | null; email: string | null; address: string | null; ntn: string | null; opening_balance_minor: number; balance_minor: number;
  payment_terms_days: number; notes: string | null; active: boolean; archived_at: string | null; created_at: string;
}
export type PurchaseOrderStatus = "draft" | "sent" | "partial" | "received" | "cancelled";
export interface PurchaseOrderLine {
  id: ID; stock_item_id: ID; item_name: string; unit_id: ID; unit_code: string; quantity: string; base_quantity: string; unit_cost_minor: number; line_total_minor: number;
  received_base_qty: string; outstanding_base_qty: string; base_unit_code: string;
}
export interface PurchaseOrder {
  id: ID; number: number; label: string; status: PurchaseOrderStatus; branch_id: ID; supplier_id: ID; supplier_name: string; expected_on: string | null; total_minor: number; note: string | null;
  purchaser_id?: ID | null; purchaser_name?: string | null;
  sent_at: string | null; received_at: string | null; cancelled_at: string | null; created_at: string; line_count: number; lines?: PurchaseOrderLine[]; receipts?: GoodsReceipt[];
}
export interface PurchaseLineInput { stock_item_id: ID; unit_id?: ID; quantity: string | number; unit_cost_minor?: number | null; batch_no?: string | null; expires_on?: string | null; purchase_order_line_id?: ID }
export type GoodsReceiptStatus = "posted" | "cancelled";
export interface GoodsReceiptLine {
  id: ID; stock_item_id: ID; item_name: string; unit_id: ID; unit_code: string; quantity: string; base_quantity: string; base_unit_code?: string; unit_cost_minor: number; line_total_minor: number; batch_no: string | null;
  expires_on: string | null; purchase_order_line_id: ID | null;
}
/** Per item of a receipt, in the item's base unit: what it brought in, what returns took back and what can still go back. */
export interface GoodsReceiptReturnable { stock_item_id: ID; item_name: string; base_unit_code: string; received_base_qty: string; returned_base_qty: string; left_base_qty: string }
export interface GoodsReceipt {
  id: ID; number: number; label: string; status: GoodsReceiptStatus; branch_id: ID; supplier_id: ID; supplier_name: string; purchase_order_id: ID | null; stock_document_id: ID | null; stock_section_id: ID | null;
  invoice_ref: string | null; received_on: string; business_day: string | null; total_minor: number; note: string | null; cancelled_at: string | null; created_at: string; line_count: number; lines?: GoodsReceiptLine[];
  returnable?: GoodsReceiptReturnable[];
}
export type ReturnSettlement = "credit_note" | "cash_refund";
export interface PurchaseReturnLine { id: ID; stock_item_id: ID; item_name: string; unit_code: string; quantity: string; unit_cost_minor: number; line_total_minor: number }
export interface PurchaseReturn {
  id: ID; number: number; label: string; status: GoodsReceiptStatus; supplier_id: ID; supplier_name: string; goods_receipt_id: ID | null; stock_document_id: ID | null; reason: string | null;
  settlement: ReturnSettlement; amount_minor: number; payment_method_id: ID | null; returned_on: string; business_day: string | null; created_at: string; lines?: PurchaseReturnLine[];
}
export interface SupplierPayment {
  id: ID; number: number; label: string; supplier_id: ID; direction: "paid" | "received"; amount_minor: number; method_code: string | null; payment_account_id: ID | null; reference: string | null;
  note: string | null; goods_receipt_id: ID | null; paid_on: string; business_day: string; by_membership_id: ID | null; created_at: string;
}
export interface SupplierPrice { id: ID; supplier_id: ID; supplier_name: string; stock_item_id: ID; unit_code: string | null; unit_cost_minor: number; base_unit_cost_minor: string; observed_on: string; goods_receipt_id: ID | null }
export interface SupplierLedgerEntry {
  at: string; kind: "opening" | "receipt" | "return" | "refund_received" | "payment" | "received"; amount_minor: number; number?: string; ref?: ID; business_day?: string; description?: string | null; method?: string | null; balance_minor: number;
  type?: string; debit_minor?: number; credit_minor?: number; purchase_order_label?: string | null;
}
export interface SupplierLedger { supplier: Supplier; entries: SupplierLedgerEntry[]; aging: Aging }
export interface SupplierInsights {
  from: string; to: string; purchases_minor: number; receipts: number; returns_minor: number; paid_minor: number; payments: number; last_receipt_on: string | null; open_orders: number; balance_minor: number;
  top_items: { item: StockItem; receipts: number; quantity: string; value_minor: number; last_unit_cost_minor: number; unit_code: string }[];
}
export interface PurchasingSummary {
  payables_minor: number; receivables_minor: number; suppliers_with_due: number; suppliers: number; open_purchase_orders: number; open_purchase_orders_minor: number; received_this_month_minor: number; paid_this_month_minor: number;
}
export interface SupplierAgingReport { as_of: string; rows: { supplier: Supplier; aging: Aging }[]; totals: Aging; suppliers_with_due: number }
export interface ReorderSuggestion { item: StockItem; on_hand: string; minimum: string; suggested_qty: string; unit_code: string; supplier: Supplier | null; est_cost_minor: number }
export interface ForecastRow {
  item: StockItem; daily_usage: string; on_hand: string; days_left: number | null; needed: string; order_qty: string; unit_code: string; est_cost_minor: number; supplier: Supplier | null; within_budget?: boolean;
}
export interface Forecast { lookback_days: number; forecast_days: number; safety_percent: string | number; budget_minor: number | null; total_cost_minor: number; within_budget_minor: number; rows: ForecastRow[] }
export interface PurchasingReportRow { key: string; supplier?: Supplier; item?: StockItem; receipts: number; quantity?: string; value_minor: number }
export interface PurchasingReport { from: string; to: string; rows: PurchasingReportRow[]; total_minor: number; returns_minor: number }

// ---- Expenses, overheads, delivery, riders, QR, scheduled reports (Phase 2 admin) ----
export interface ExpenseCategory { id: ID; name: string; parent_id: ID | null; full_name: string; sort_order: number; archived_at: string | null; children: ExpenseCategory[] | null }
export interface Expense {
  id: ID; number: number; label: string; branch_id: ID; category_id: ID; category: string; amount_minor: number; method_code: string | null; payment_account_id: ID | null; shift_id: ID | null;
  receipt_key: string | null; paid_to: string | null; note: string | null; spent_on: string; business_day: string; source: string; by_membership_id: ID | null; voided_at: string | null; void_reason: string | null; created_at: string;
}
export type OverheadKind = "labor" | "gas" | "rent" | "utilities" | "other";
export type OverheadBasis = "per_order" | "per_month" | "per_day";
export interface Overhead { id: ID; branch_id: ID | null; name: string; kind: OverheadKind; amount_minor: number; basis: OverheadBasis; active: boolean }
export interface ExpenseSummary {
  from: string; to: string; days: number; paid_orders: number; total_minor: number; count: number;
  average_minor?: number; category_count?: number; subcategory_count?: number;
  by_category: { category: string; count: number; amount_minor: number }[]; by_subcategory: { category: string; count: number; amount_minor: number }[];
  by_method: { method: string; count: number; amount_minor: number }[]; by_source: Record<string, number>;
  overheads: (Overhead & { allocated_minor: number })[]; overheads_minor: number; cost_per_order_minor: number | null;
}
export interface DeliveryZone { id: ID; branch_id: ID; name: string; areas: string[]; polygon: unknown[] | null; charge_minor: number; min_order_minor: number; eta_minutes: number | null; active: boolean; archived_at: string | null }
export interface ZoneQuote { zone: DeliveryZone | null; charge_minor: number; min_order_minor: number; eta_minutes: number | null }
export type RiderStatus = "available" | "busy" | "offline" | string;
export interface Rider {
  id: ID; branch_id: ID | null; membership_id: ID | null; name: string; phone: string | null; vehicle: string | null; vehicle_no: string | null; address: string | null; charge_per_delivery_minor: number;
  float_minor: number; status: RiderStatus; last_lat: number | null; last_lng: number | null; last_seen_at: string | null; active: boolean; archived_at: string | null; open_deliveries?: number;
  /** SPEC temporary riders: throwaway records with a lifetime and their own permissions. */
  temporary?: boolean; lifetime_kind?: RiderLifetimeKind | null; lifetime_value?: number | null; lifetime_label?: string | null; expires_at?: string | null;
  orders_allowed?: number | null; orders_used?: number; expired?: boolean; permissions?: string[]; assigned_count?: number; completed_count?: number;
}
export type RiderLifetimeKind = "one_order" | "n_orders" | "rest_of_today" | "n_hours";
export type DeliveryStatus = "unassigned" | "assigned" | "picked_up" | "on_the_way" | "arrived" | "delivered" | "failed";
export interface Delivery {
  id: ID; order_id: ID; order_label: string; order_status: OrderStatus; order_total_minor: number; payment_status: string; customer_id: ID | null; guest_name: string | null;
  rider_id: ID | null; rider_name: string | null; zone_id: ID | null; zone_name: string | null; address_id: ID | null; charge_minor: number; status: DeliveryStatus; failed_reason: string | null;
  cash_collected_minor: number | null; assigned_at: string | null; picked_up_at: string | null; delivered_at: string | null; settled_at: string | null; settlement_id: ID | null; created_at: string;
  address?: Address | null; customer?: { id: ID; name: string; phone: string | null } | null; items?: { name: string; quantity: string }[];
  /** On every row: where to go and whom to call, from the customer or, for a storefront guest attached to nobody, the order. */
  address_text?: string | null; customer_name?: string | null; phone?: string | null;
  events?: { status: string; lat: number | null; lng: number | null; note: string | null; by_membership_id: ID | null; occurred_at: string }[];
}
export type RiderMovementKind = "issue" | "return" | "spend" | "adjust" | "settle";
export interface RiderMovement { id: ID; rider_id?: ID; kind: RiderMovementKind; amount_minor: number; reason: string | null; expense_id: ID | null; settlement_id: ID | null; business_day: string; occurred_at: string; by_membership_id: ID | null; balance_minor?: number }
/** opening_minor is what the rider held before `from` (0 without a range); closing_minor the last running balance. */
export interface RiderStatement { rider: Rider; float_minor: number; opening_minor?: number; closing_minor?: number; rows: RiderMovement[] }
export interface RiderSettlement {
  id: ID; number: number; label: string; rider_id: ID; rider_name: string; shift_id: ID | null; deliveries_count: number; cash_collected_minor: number; float_held_minor: number; spent_minor: number;
  expected_minor: number; handed_in_minor: number; difference_minor: number; note: string | null; settled_by_membership_id: ID | null; settled_at: string;
}
/** cash_collected_minor is the cash on delivery the rider still owes (orders not paid yet); paid_at_till_minor what of
 *  all the cash collected (collected_total_minor) the till already took as those orders' payments; voided_minor the
 *  cash collected on orders voided after the delivery (before 29 Dec 2026, when such a void became refused), and
 *  completed_unpaid_minor the cash on orders completed unpaid after the delivery (refused since the same day). */
export interface SettlementPreview { rider: Rider; deliveries_count: number; cash_collected_minor: number; float_held_minor: number; expected_minor: number; deliveries: Delivery[]; collected_total_minor?: number; paid_at_till_minor?: number; voided_minor?: number; completed_unpaid_minor?: number }
export interface QrOrder extends OrderSummary {
  qr_status: "pending" | "accepted" | "rejected"; address_text?: string | null; guest_phone?: string | null;
  /** The lines waiting for the cashier: a guest's round on a running order, or the whole of a new one. */
  waiting_items?: { name: string; quantity: string }[];
}
/** GET /qr_orders/:id: one guest's order in full, with the lines that wait for approval. qr_status is null once a waiter's order lost its rejected round. */
export interface WebOrder extends Order { qr_status: "pending" | "accepted" | "rejected" | null; waiting_item_ids: ID[] }
export interface TableRequest { id: ID; table_id: ID; table_code: string; kind: "call_waiter" | "ask_bill"; guest_name: string | null; note: string | null; requested_at: string; handled_at: string | null; handled_by_membership_id: ID | null }
export interface QrSettings { enabled: boolean; cashier_accept: boolean; call_waiter: boolean; ask_bill: boolean; running_bill: boolean; guest_name: boolean; welcome: string | null }
export interface TableQrCard { table_id: ID; code: string; token: string; url: string; enabled: boolean }
export type ReportScheduleKind = "daily_summary" | "sales" | "items" | "cashiers" | "grand" | "stock_sheet" | "expenses" | "payables" | "khata";
export interface ReportSchedule {
  id: ID; branch_id: ID | null; name: string; kind: ReportScheduleKind; cadence: "daily" | "weekly" | "monthly"; hour: number; weekday: number; day_of_month: number; channel: "whatsapp" | "email" | "both";
  recipients: string[]; active: boolean; last_run_at: string | null; next_run_at: string | null; last_error: string | null;
}
export interface QueueOrder { id: ID; serial: number | null; label: string; order_type: OrderType; guest_name: string | null; status: OrderStatus; placed_at: string | null; ready_at: string | null }
export interface KitchenQueue { preparing: QueueOrder[]; ready: QueueOrder[]; at: string }

// ---- Phase 3: loyalty, campaigns, reservations, commissions, checklists, finance, Foodpanda, payroll ----
export interface LoyaltySettings {
  loyalty_enabled: boolean | string; loyalty_rupees_per_point: number | string; loyalty_point_value_minor: number | string; loyalty_min_redeem_points: number | string;
  loyalty_max_redeem_percent: number | string; birthday_discount_percent: number | string; birthday_offer_days: number | string;
}
export type LoyaltyKind = "earn" | "redeem" | "refund" | "adjust";
export interface LoyaltyTransaction { id: ID; kind: LoyaltyKind | string; points: number; balance_after: number; order_id: ID | null; note: string | null; occurred_at: string }
export interface CustomerLoyalty { customer_id: ID; points: number; value_minor: number; transactions: LoyaltyTransaction[] }

export type CampaignStatus = "draft" | "scheduled" | "sending" | "sent" | "cancelled";
export type SegmentKind = "all" | "group" | "inactive" | "birthday_month" | "top_spenders" | "khata_due";
export interface CampaignSegment { kind: SegmentKind | string; group_id?: ID | null; days?: number | string | null; month?: number | string | null; limit?: number | string | null }
export interface CampaignStats { audience: number; sent: number; skipped: number; delivered: number; read: number; failed: number; redeemed: number; opted_out_after: number }
export interface Campaign {
  id: ID; name: string; body: string; segment: CampaignSegment; promotion_id: ID | null; coupon_code: string | null; status: CampaignStatus; scheduled_at: string | null; started_at: string | null;
  finished_at: string | null; audience_count: number; sent_count: number; skipped_count: number; created_at: string; stats?: CampaignStats;
}
export interface CampaignAudience { total: number; reachable: number; not_opted_in: number }

export type ReservationStatus = "booked" | "confirmed" | "seated" | "completed" | "no_show" | "cancelled";
export interface Reservation {
  id: ID; branch_id: ID; table_id: ID | null; table_code: string | null; customer_id: ID | null; guest_name: string; phone: string | null; party_size: number; starts_at: string; ends_at: string;
  deposit_minor: number; deposit_payment_id: ID | null; status: ReservationStatus; notes: string | null; reminder_sent_at: string | null; seated_at: string | null; order_id: ID | null; created_at: string;
}
export interface ReservationAvailability { starts_at: string; ends_at: string; tables: { id: ID; code: string; name: string | null; seats: number; location: string | null }[] }

export type CommissionAppliesTo = "order_taker" | "waiter" | "cashier" | "rider";
export type CommissionBasis = "percent_of_sales" | "per_order" | "per_item";
export interface CommissionRule { id: ID; name: string; applies_to: CommissionAppliesTo; role_key: string | null; membership_id: ID | null; basis: CommissionBasis; value: number; active: boolean }
export interface CommissionRow { membership_id: ID; applies_to: CommissionAppliesTo; orders: number; items: number; sales_minor: number; name: string; role: string; rules: string[]; commission_minor: number }
export interface CommissionReport { from: string; to: string; rows: CommissionRow[]; total_commission_minor: number }

export type ChecklistKind = "opening" | "closing";
export interface ChecklistTemplateItem { key: string; label: string }
export interface ChecklistTemplate { id: ID; kind: ChecklistKind; branch_id: ID | null; items: ChecklistTemplateItem[]; required_for_shift: boolean }
export interface ChecklistRunItem extends ChecklistTemplateItem { done: boolean; by_membership_id?: ID | null; at?: string | null }
export interface ChecklistRun { id: ID; kind: ChecklistKind; business_day: string; shift_id: ID | null; items: ChecklistRunItem[]; done_count: number; total_count: number; completed_at: string | null; completed_by_membership_id: ID | null }

export interface FinanceLedgerRow {
  id: ID; occurred_at: string; account_id: ID; account: string | null; account_kind: string | null; kind: string; amount_minor: number; description: string | null; ref_table: string | null; ref_id: ID | null;
  by_membership_id: ID | null; shift_id: ID | null; reversed: boolean;
}
export interface FinanceLedger { business_day: string; rows: FinanceLedgerRow[]; by_kind: Record<string, number>; by_account: { account_id: ID; account: string | null; kind: string | null; net_minor: number }[]; in_minor: number; out_minor: number }
export interface FinanceReconciliation {
  business_day: string; paid_orders: number; sales_minor: number; payments_minor: number; by_method: Record<string, number>; khata_minor: number; expected_posted_minor: number; posted_minor: number; difference_minor: number;
  refunds_minor: number; posted_refunds_minor: number; refund_difference_minor: number; balanced: boolean;
  /** Paid and refunded by an internal method (the canteen's company subsidy): no money account, so not expected in the ledger, like khata. */
  internal_minor: number; khata_refunds_minor: number; internal_refunds_minor: number;
}
export interface FinanceIssue { kind: string; detail: string; order_id?: ID; label?: string; business_day?: string; payment_id?: ID; account_id?: ID; entry_id?: ID }
export interface FinanceIntegrity { from: string; to: string; ok: boolean; issues: FinanceIssue[]; checked_at: string }
/** One account's entries in the books that the lines above it do not explain, as a cost (negative = extra income). */
export interface ProfitLossOther { code: string; name: string; kind: "income" | "expense"; amount_minor: number }
export interface ProfitLoss {
  from: string; to: string; orders: number;
  /** revenue_minor is the sales report's revenue (Reports::Revenue): net sales plus the tax collected and the tips,
   *  neither of which is income. The lines from gross sales to refunds add up to net sales (sales, service charge,
   *  delivery charge and rounding net of refunds, what the journal books as income). */
  revenue: { revenue_minor: number; gross_sales_minor: number; discounts_minor: number; service_charge_minor: number; delivery_charge_minor: number; tips_minor: number; rounding_minor: number;
    refunds_minor: number; net_sales_minor: number; tax_collected_minor: number };
  cost_of_goods_minor: number; gross_profit_minor: number; gross_margin_percent: number | null;
  /** other: what else the journal holds on an income or expense account for the period (drawer payouts and cash outs,
   *  depreciation, adjustments, revaluation, manual vouchers, timing), so net profit is the books' figure. */
  operating: { expenses_minor: number; expenses_by_category: { category: string; count: number; amount_minor: number }[]; waste_minor: number; stock_differences_minor: number;
    other_minor: number; other: ProfitLossOther[]; total_minor: number };
  /** The journal's figure: the balance sheet's current earnings for the same days. */
  net_profit_minor: number; net_margin_percent: number | null;
  books: { income_minor: number; expenses_minor: number; net_minor: number };
  /** Costs the books do not hold: allocated overheads, commissions due by rule (booked with the salaries), the platform's commission. */
  not_booked: { overheads_minor: number; overheads: (Overhead & { allocated_minor: number })[]; commissions_minor: number; aggregator_commission_minor: number; total_minor: number; net_after_minor: number };
}
export interface BranchCompareRow {
  branch: Branch; orders: number; revenue_minor: number; average_order_minor: number; discounts_minor: number; voided: number; voided_minor: number; expenses_minor: number; cost_of_goods_minor: number; gross_profit_minor: number;
  khata_minor: number; by_type: Record<string, number>; share_percent: number;
}
export interface BranchCompare { from: string; to: string; rows: BranchCompareRow[]; total_revenue_minor: number; total_orders: number }
export interface FoodpandaReport { from: string; to: string; orders: number; paid_orders: number; voided: number; sales_minor: number; gross_minor?: number; refunds_minor?: number; commission_minor: number; net_minor: number; by_day: Record<string, number> }
export interface AggregatorEvent { id: ID; external_id: string; event: string; status: string; order_id: ID | null; error: string | null; received_at: string }
export interface FoodpandaSettings { enabled: boolean | string; secret: string | null; secret_plain?: string | null; commission_percent: number | string; auto_accept: boolean | string; branch_id: ID | null; webhook_url?: string; events?: AggregatorEvent[] }

export interface Department { id: ID; name: string; employees?: number }
export type SalaryComponentKind = "earning" | "deduction";
export interface SalaryComponent { id: ID; name: string; kind: SalaryComponentKind; default_amount_minor: number | null; is_percent: boolean; percent: number | string | null }
export interface EmployeeComponent { id?: ID; salary_component_id: ID; name?: string; kind?: SalaryComponentKind; amount_minor: number | null; percent: number | null }
export interface Employee {
  id: ID; branch_id: ID | null; membership_id: ID | null; department_id: ID | null; department: string | null; name: string; phone: string | null; cnic: string | null; designation: string | null;
  pay_frequency: string; joined_on: string | null; left_on: string | null; fingerprint_enrolled: boolean; shares_tips: boolean; notes: string | null; archived_at: string | null;
  /** The pay figures: sent only to payroll.manage or PAYROLL, never to staff.manage alone (L2, 7 Nov 2026). */
  base_salary_minor?: number; components?: EmployeeComponent[];
  /** Messages to this employee on WhatsApp (advance, wage, salary paid). */
  whatsapp_notify?: boolean;
}
/** base_salary_minor is the pay for one period: a month's salary, a week's wage or a day's wage. */
export type PayFrequency = "monthly" | "weekly" | "daily";
export interface WagePayment {
  id: ID; number: number; label: string; employee_id: ID; employee_name: string | null; period_from: string; period_to: string; days_worked: number; rate_minor: number;
  gross_minor: number; bonus_minor: number; deductions_minor: number; advance_recovered_minor: number; net_minor: number; method_code: string | null; expense_id: ID | null;
  note: string | null; status: "paid" | "voided"; void_reason: string | null; voided_at: string | null; by_membership_id: ID | null; paid_at: string | null;
}
/** GET /wages/preview and each row of GET /wages/due */
export interface WagePreview {
  employee_id: ID; employee_name: string; pay_frequency: PayFrequency; from: string; to: string; period_days: number; attendance_tracked: boolean;
  attendance: { day: string; status: string }[]; days_worked: number; rate_minor: number; gross_minor: number; advances_outstanding_minor: number;
  already_paid: WagePayment[]; phone: string | null; /** due only */ paid?: WagePayment | null;
}
/** GET /wages/employees: who the wage screens may list. scope "wage_staff" = a user who may only pay wages (daily and weekly staff only). */
export interface WageEmployee { id: ID; name: string; designation: string | null; pay_frequency: PayFrequency; has_phone: boolean; rate_minor: number | null }
export interface WageEmployeesResponse { scope: "all" | "wage_staff"; data: WageEmployee[] }
export interface EmployeeStatementEntry { date: string; at: string; kind: "salary" | "salary_paid" | "wage" | "wage_paid" | "advance"; label: string; ref: string; credit_minor: number; debit_minor: number; recovered_minor?: number; detail?: string | null; balance_minor: number }
export interface EmployeeStatement {
  employee: { id: ID; name: string; phone: string | null; designation: string | null; pay_frequency: PayFrequency; rate_minor: number };
  from: string; to: string; brought_forward_minor: number; closing_balance_minor: number; entries: EmployeeStatementEntry[];
  /** advances_outstanding_minor is as of `to`; advances_outstanding_now_minor today's figure. */
  totals: { earned_minor: number; paid_minor: number; advances_minor: number; recovered_minor: number }; advances_outstanding_minor: number; advances_outstanding_now_minor?: number;
}
export type AbsentRule = "calendar_days" | "fixed_26";
export interface AttendanceRule {
  id: ID; employee_id: ID | null; shift_start: string | null; shift_end: string | null; grace_minutes: number; late_fine_minor: number; late_fine_after_minutes: number; absent_rule: AbsentRule; working_days: number[]; require_fingerprint_to_close_shift: boolean;
}
export type LeaveKind = "paid" | "unpaid" | "sick";
export type LeaveStatus = "pending" | "approved" | "rejected";
export interface LeaveRequest { id: ID; employee_id: ID; employee_name: string; kind: LeaveKind; from_date: string; to_date: string; days: number; reason: string | null; status: LeaveStatus; approved_by_membership_id: ID | null; decided_at: string | null }
export interface Holiday { id: ID; branch_id: ID | null; name: string; on_date: string; paid: boolean }
export type AttendanceStatus = "present" | "absent" | "leave" | "holiday" | "half_day";
export interface Attendance {
  id: ID; employee_id: ID; employee_name: string; business_day: string; checked_in_at: string | null; checked_out_at: string | null; source: string; late_minutes: number; worked_minutes: number | null; fine_minor: number;
  status: AttendanceStatus; note: string | null; marked_by_membership_id: ID | null;
}
/** unpaid_holiday: holidays saved as Unpaid that cost a day's pay. attendance_kept false: the employee keeps no attendance, so no day is absent. Both are absent from summaries stored before 29 Dec 2026. */
export interface AttendanceMonthSummary { present: number; half_days: number; absent: number; leave: number; unpaid_leave: number; holiday: number; unpaid_holiday?: number; attendance_kept?: boolean; late_minutes: number; late_days: number; fines_minor: number; worked_minutes: number }
export interface AttendanceSummary { month: string; data: { employee: { id: ID; name: string }; summary: AttendanceMonthSummary }[] }
export type AdvanceStatus = "pending" | "approved" | "rejected" | "paid" | "repaid";
export interface Advance {
  id: ID; number: number; label: string; employee_id: ID; employee_name: string; amount_minor: number; outstanding_minor: number; installment_minor: number | null; reason: string | null; status: AdvanceStatus;
  requested_on: string; approved_by_membership_id: ID | null; paid_at: string | null; expense_id: ID | null;
}
export type PayrollRunStatus = "generated" | "approved" | "paid" | "cancelled";
export interface PayrollRun {
  id: ID; label: string; branch_id: ID | null; month: string; status: PayrollRunStatus; notes: string | null; employees_count: number; gross_minor: number; deductions_minor: number; net_minor: number;
  generated_by_membership_id: ID | null; paid_at: string | null; created_at: string; payslips?: Payslip[];
}
export interface PayslipDetail {
  components?: { name: string; kind: SalaryComponentKind; amount_minor: number; full_amount_minor?: number }[]; attendance?: AttendanceMonthSummary; advances?: { advance: string; taken_minor: number; outstanding_after_minor: number }[];
  active_days?: number; days_in_month?: number; absent_rule?: AbsentRule; absence_days?: number;
  /** A payslip stops at zero: what a figure was priced at before it was cut to what the month earned (a component keeps its own in full_amount_minor). */
  uncapped?: { absence_minor?: number; late_fines_minor?: number };
}
export interface Payslip {
  id: ID; payroll_run_id: ID; employee_id: ID; employee_name: string; designation: string | null; base_minor: number; earnings_minor: number; deductions_minor: number; absence_minor: number; late_fines_minor: number;
  advances_recovered_minor: number; tips_minor: number; commission_minor: number; net_minor: number; days_present: number; days_absent: number; days_leave: number; detail: PayslipDetail; paid_at: string | null; expense_id: ID | null;
}

// ---- Inventory: Demand, Deduction Health and the stock reports (SPEC "Inventory and recipes", "Report catalogue") ----
export type DemandBucket = "low" | "critical" | "out" | "all_needing" | "everything";
export type DemandRowBucket = "low" | "critical" | "out" | "ok";
export interface DemandRow {
  item: StockItem; bucket: DemandRowBucket; on_hand: string; total_on_hand: string; minimum: string; daily_usage: string; days_left: number | null; on_order: string;
  transfer_qty: string; buy_qty: string; unit_code: string; est_cost_minor: number;
}
export interface DemandReport {
  bucket: DemandBucket; section_id: ID | null; lookback_days: number; rows: DemandRow[]; counts: { low: number; critical: number; out: number }; transfer_count: number; buy_cost_minor: number;
}
export interface SafetyNetStatus {
  enabled: boolean; interval_minutes: number; lookback_days: number; last_run_at: string | null; last_trigger: string | null; last_checked: number | null; last_deducted: number | null;
  last_errors: number | null; next_run_at: string | null; running: boolean; pending: number;
}
export type DeductionHealthBucket = DeductionAuditStatus | "never_ran" | "pending";
export interface DeductionHealth { safety_net: SafetyNetStatus; buckets: Partial<Record<DeductionHealthBucket, number>>; problem_orders: OrderSummary[] }
export interface DeductionHealthOrder { order: OrderSummary; stock_deducted_at: string | null; audits: DeductionAudit[]; movements: StockLedgerEntry[] }
export interface SafetyNetRunResult { ran_at: string; checked: number; deducted: number; errors: number; detail: { problems?: { order_id: ID; label: string; error: string }[]; reason?: string } | null; status: SafetyNetStatus }
export interface ActualVsTheoreticalRow { item: StockItem; unit_code: string; theoretical: string; actual: string; variance: string; variance_value_minor: number; used_by_sales: string; waste: string; counted: boolean }
export interface ActualVsTheoreticalReport { from: string; to: string; section_id: ID | null; rows: ActualVsTheoreticalRow[]; variance_value_minor: number }
export interface ValuationCogsReport {
  from: string; to: string; valuation: StockValuationRow[]; stock_value_minor: number; cogs_minor: number; revenue_minor: number; gross_margin_percent: number | null;
  cogs_by_category: { category: string; cogs_minor: number }[]; cogs_by_item: { item: StockItem; cogs_minor: number }[];
}

// ---- Finance: double-entry ledger (SPEC "Payments, charges, tax and the finance ledger") ----
export type GlAccountKind = "asset" | "liability" | "equity" | "income" | "expense";
export type NormalSide = "debit" | "credit";
export interface GlAccount {
  id: ID; code: string; name: string; kind: GlAccountKind; normal_side: NormalSide; parent_id: ID | null; is_header: boolean; is_system: boolean;
  opening_balance_minor: number; payment_account_id: ID | null; description: string | null; archived_at?: string | null; balance_minor?: number; rollup_minor?: number;
}
export type JournalKind = "manual" | "auto" | "reversal";
export interface JournalLine { id?: ID; gl_account_id: ID; code: string; account: string; debit_minor: number; credit_minor: number; description: string | null }
export interface JournalEntry {
  id: ID; number: number; label: string; kind: JournalKind; business_day: string; description: string | null; ref_table: string | null; ref_id: ID | null;
  reversed_by_id: ID | null; reverses_id: ID | null; by_membership_id?: ID | null; posted_at: string; debit_minor: number; lines: JournalLine[];
}
export interface AccountLedgerRow { id?: ID; business_day: string; voucher: string; journal_entry_id: ID; kind: JournalKind; description: string | null; debit_minor: number; credit_minor: number; balance_minor: number }
export interface AccountLedger { account: GlAccount; from: string; to: string; opening_minor: number; rows: AccountLedgerRow[]; closing_minor: number }
export interface FinanceDashboard {
  business_day: string; total_balance_minor: number; today_in_minor: number; today_out_minor: number;
  counts: { orders: number; expenses: number; supplier_payments: number; transfers: number };
  accounts: { id: ID; name: string; kind: string; balance_minor: number }[];
  recent: { id: ID; at: string; business_day: string; account: string; kind: string; amount_minor: number; description: string | null; balance_after_minor: number }[];
}
export interface TrialBalanceRow { account: GlAccount; opening_debit_minor: number; opening_credit_minor: number; debit_minor: number; credit_minor: number; closing_debit_minor: number; closing_credit_minor: number }
export interface TrialBalance { from: string; to: string; rows: TrialBalanceRow[]; totals: Omit<TrialBalanceRow, "account">; balanced: boolean }
export interface BalanceLine { account: GlAccount; balance_minor: number }
export interface BalanceSheet {
  as_of: string; assets: BalanceLine[]; liabilities: BalanceLine[]; equity: BalanceLine[]; current_earnings_minor: number; income_minor: number; expenses_minor: number;
  total_assets_minor: number; total_liabilities_minor: number; total_equity_minor: number; balanced: boolean;
}
export interface KindStatement { as_of: string; rows: BalanceLine[]; total_minor: number; current_earnings_minor?: number; total_with_earnings_minor?: number }
export type FixedAssetStatus = "active" | "disposed";
export interface FixedAsset {
  id: ID; name: string; gl_account_id: ID; account: string; cost_minor: number; salvage_minor: number; purchased_on: string; useful_life_months: number; method: string;
  monthly_minor: number; accumulated_minor: number; book_value_minor: number; depreciated_through: string | null; status: FixedAssetStatus; disposed_at: string | null; note: string | null;
}
export interface FixedAssetsResponse { data: FixedAsset[]; totals: { cost_minor: number; accumulated_minor: number; book_value_minor: number } }
export interface PaymentMethodCatalogueEntry { code: string; name: string; kind: string; added: boolean }

// ---- Canteen (factory mess), 29 Oct 2026 ----
export interface MealSession { id: ID; branch_id: ID; name: string; starts_at: string; ends_at: string; max_claims: number; active: boolean; sort_order: number }
/** price_minor is the menu price before tax; full_price_minor what a kiosk order of one charges, worker_pays_minor
 *  what the worker is charged (the worker price, never above the full price). */
export interface MealPlanItem {
  id: ID; product_id: ID; name: string; name_ur: string | null; image_key: string | null; price_minor: number; worker_price_minor: number | null;
  full_price_minor?: number | null; worker_pays_minor?: number | null; planned_qty: number | null; claims_count: number; sold_out: boolean; sort_order: number;
}
export interface MealPlan {
  id: ID; branch_id: ID; meal_session_id: ID; session: MealSession | null; plan_date: string; status: "draft" | "published" | "closed"; notes: string | null;
  published_at: string | null; items: MealPlanItem[]; claims: number; planned: number;
}
export interface MealClaim {
  id: ID; employee_id: ID; employee_name: string | null; customer_id: ID | null; order_id: ID | null; meal_session_id: ID; session: string | null; meal_plan_item_id: ID; dish: string | null;
  plan_date: string; token_no: number; token_label: string; status: "claimed" | "served" | "cancelled"; scanned_at: string; served_at: string | null; cancelled_at: string | null;
  cancel_reason: string | null; source: string; device_id: ID | null; worker_price_minor: number; company_share_minor: number;
}
// Phone, CNIC and the reader's id reach the admin's worker list only; a kiosk or counter payload carries the reader id
// as fingerprint_hash (SHA-256 of "<fingerprint_salt>:<id lower-cased>", components/canteen/fingerprint.ts).
export interface CanteenWorker {
  id: ID; name: string; phone?: string | null; cnic?: string | null; department: string | null; designation: string | null; customer_id: ID | null;
  fingerprint_enrolled: boolean; fingerprint_id?: string | null; fingerprint_hash?: string | null; branch_id: ID | null;
}
/** date: the day being served (a night session past the business-day end keeps the day it opened); business_day: the
 *  branch's business day now. */
export interface CanteenToday {
  date: string; business_day?: string; now: string; branch: { id: ID; name: string; time_zone?: string; day_end?: string }; session: MealSession | null; sessions: MealSession[]; plans: MealPlan[];
  /** refused: open meals refused at sync (staff sessions only; a kiosk keeps its own from the sync results). */
  counts: { claimed: number; served: number; workers: number; refused?: number }; settings: { manual_lookup: boolean; print_token: boolean };
  refused?: CanteenRefusedClaim[];
}
/** A meal a kiosk took offline that the server refused at replay: the worker has the food, the account does not. */
export interface CanteenRefusedClaim {
  id: ID; record_id: ID; code: string; message: string | null; refused_at: string; taken_at: string | null; token_label: string | null;
  employee_id: ID | null; employee_name: string | null; fingerprint_id: string | null; dish: string | null; session: string | null; device_id: ID | null; device: string | null;
}
export interface CanteenSummaryRow { key: string; meals: number; served: number; workers: number; planned: number | null; worker_minor: number; company_minor: number; total_minor: number }
export interface CanteenSummary { from: string; to: string; group_by: string; rows: CanteenSummaryRow[]; totals: { meals: number; served: number; worker_minor: number; company_minor: number; total_minor: number } }
export interface CanteenWorkerRow { employee_id: ID; name: string; department: string | null; designation: string | null; customer_id: ID | null; meals: number; worker_minor: number; company_minor: number; last_meal_at: string | null }
export interface CanteenWorkersReport { from: string; to: string; rows: CanteenWorkerRow[]; totals: { meals: number; worker_minor: number; company_minor: number } }
/** What a kiosk keeps for the counter without internet (GET /sync/changes for a kiosk device): the branch's clock,
 *  the plans of the days it may reach offline, every worker (hashed reader ids) and the claims of the open days. */
export interface CanteenSync {
  date: string; dates?: string[]; time_zone?: string; day_end?: string; fingerprint_salt?: string;
  sessions: MealSession[]; plans: MealPlan[]; workers: CanteenWorker[]; claims: MealClaim[];
}

// ---- Purchasing and supplier screens (Phase 5: SPEC "Purchasing, suppliers and expenses") ----
/** Direction of a supplier balance: positive = we owe them (To Pay), negative = they owe us (To Receive). */
export type SupplierBalanceLabel = "to_pay" | "to_receive" | "settled";
export interface SupplierRow extends Supplier { balance_label: SupplierBalanceLabel; items_count: number; purchases_count: number }
export type PoPaymentStatus = "unpaid" | "partial" | "paid";
/** payable_minor is what the supplier is to be paid for the order (what its receipts billed once it is received);
 *  payment_status and due_minor are measured against it, not against the ordered total_minor. */
export interface PurchaseOrderRow extends PurchaseOrder { paid_minor: number; payable_minor: number; due_minor: number; payment_status: PoPaymentStatus }
export interface PurchaseOrdersSummary { total: number; drafts: number; open: number; received: number; cancelled: number; total_value_minor: number; paid_minor: number; cancelled_paid_minor?: number; by_status: Record<string, number> }
export type SupplierRankingSort = "purchased" | "paid" | "outstanding" | "name";
export interface SupplierRankingRow { supplier: SupplierRow; purchased_minor: number; paid_minor: number; outstanding_minor: number; po_count: number; last_purchase_on: string | null }
export interface SupplierRanking { sort: SupplierRankingSort; from: string | null; to: string | null; rows: SupplierRankingRow[]; totals: { purchased_minor: number; paid_minor: number; outstanding_minor: number } }
export type SupplierLedgerType = "Opening" | "Purchase" | "Payment" | "Return" | "Adjustment";
export interface SupplierLedgerLine {
  at: string; type: SupplierLedgerType; kind: string; amount_minor: number; debit_minor: number; credit_minor: number; number: string | null; ref: ID | null; business_day: string | null;
  description: string | null; method: string | null; purchase_order_id: ID | null; purchase_order_label: string | null; balance_minor: number;
}
export interface SupplierLedgerTiles {
  opening_minor: number; purchases_minor: number; payments_minor: number; returns_minor: number; received_minor: number; adjustments_minor: number; balance_minor: number; cached_balance_minor: number; ties_out: boolean;
}
export interface SupplierLedgerReport { supplier: SupplierRow; tiles: SupplierLedgerTiles; entries: SupplierLedgerLine[]; aging: Aging }
export interface SupplierAdjustment { id: ID; supplier_id: ID; amount_minor: number; reason: string; business_day: string; by_membership_id: ID | null; created_at: string }
export interface SupplierPaymentRow extends SupplierPayment { supplier_name: string; purchase_order_id: ID | null; purchase_order_label: string | null }
export interface SupplierPaymentsPage { data: SupplierPaymentRow[]; next_cursor: string | null; totals: { paid_minor: number; received_minor: number; count: number } }
export type PriceVerdict = "ok" | "wrong_unit" | "below" | "above" | "no_cost";
export interface PriceHistoryRow {
  item: StockItem; unit_code: string; bought_qty: string; purchases: number; spent_minor: number; paid_avg_minor_per_base: string;
  last_price: { unit_cost_minor: number; unit_code: string | null; on: string; supplier?: string | null }; avg_cost_minor_per_base: string; difference_percent: number | null;
  verdict: PriceVerdict; verdict_text: string; flagged: boolean;
}
export interface PriceHistoryReport { from: string; to: string; rows: PriceHistoryRow[]; summary: { items: number; flagged: number; spent_minor: number }; verdicts: Record<PriceVerdict, string> }

// ---- Payroll group screens (Phase 6: SPEC "Staff, attendance and payroll"). Shapes from the attendance, employees and payroll controllers. ----
export type AttendanceDayStatus = "present" | "late" | "half_day" | "absent" | "leave" | "holiday" | "weekly_off";
export interface AttendanceDay extends Omit<Attendance, "status"> { status: AttendanceDayStatus; overtime_minutes: number; missing_punch: boolean; auto_closed: boolean }
export interface AttendanceTodayCounters { scans: number; currently_in: number; checked_out: number; not_checked_in: number; late: number; half_day: number; absent: number }
export interface AttendanceToday { business_day: string; counters: AttendanceTodayCounters; data: AttendanceDay[]; not_checked_in: { id: ID; name: string; designation: string | null }[] }
export type ScanResult = "check_in" | "check_out" | "already_marked" | "rejected" | "unknown" | "manual_out" | "auto_close";
export interface AttendanceScan { id: ID; employee_id: ID | null; employee_name: string | null; attendance_id: ID | null; device_id: ID | null; fingerprint_id: string | null; scanned_at: string; result: ScanResult; note: string | null }
export interface ScanResponse { result: ScanResult; message: string; attendance: AttendanceDay; employee: { id: ID; name: string } }
export interface EnrolledEmployee { id: ID; name: string; designation: string | null; fingerprint_enrolled: boolean; fingerprint_id: string | null; enrolled_at: string | null; revoked_at: string | null }
export type PenaltyKind = "fine_only" | "lose_day" | "both" | "none";
export type ChargeableStatus = "late" | "half_day" | "absent";
export interface ChargeDetail { count: number; free: number; charged: number; penalty: PenaltyKind; fine_minor: number; lost_days: number }
export interface AttendanceCharges { fines_minor: number; fines_before_cap_minor: number; fine_cap_minor: number | null; lost_days: number; detail: Record<ChargeableStatus, ChargeDetail>; rules_enabled: boolean }
export interface AttendanceLedgerSummary extends AttendanceMonthSummary { late: number; weekly_off: number; overtime_minutes: number; missing_punches: number; lost_days: number; charges: AttendanceCharges }
/** The full rules engine row (SPEC rules table). employee_id null is the business Defaults. */
export interface AttendanceRuleSet extends AttendanceRule {
  rules_enabled: boolean; late_after_minutes: number | null; half_day_after_minutes: number | null; absent_after_minutes: number | null; overtime_enabled: boolean; overtime_rate_minor_per_hour: number;
  no_scan_counts_absent: boolean; free_lates: number; free_half_days: number; free_absents: number; late_penalty: PenaltyKind; half_day_penalty: PenaltyKind; absent_penalty: PenaltyKind;
  half_day_fine_minor: number; absent_fine_minor: number; fine_cap_minor: number | null; checkout_gap_minutes: number; fixed_divisor: number;
}
export interface AttendanceLedger { employee: { id: ID; name: string }; month: string; days: AttendanceDay[]; summary: AttendanceLedgerSummary; rule: AttendanceRuleSet }
export interface AttendanceReportRow { employee: { id: ID; name: string; designation: string | null; department: string | null }; summary: AttendanceLedgerSummary }
export interface AttendanceReport { month: string; rows: AttendanceReportRow[]; totals: Record<string, number> }
export interface EmployeeFull extends Employee { fingerprint_id: string | null; fingerprint_enrolled_at: string | null; fingerprint_revoked_at: string | null }
export interface PayrollOverview {
  month: string; employees: number; pending_advances: number; pending_advances_minor: number; month_generated: boolean; run: PayrollRun | null; outstanding_advances: number; outstanding_advances_minor: number;
  last_paid_run: PayrollRun | null; departments: { id: ID; name: string; employees: number }[];
}
export interface PayslipDetailFull extends PayslipDetail { divisor?: number; daily_rate_minor?: number; lost_days?: number; overtime_minor?: number; charges?: AttendanceCharges; attendance?: AttendanceLedgerSummary; rule?: AttendanceRuleSet }
export interface PayslipRow extends Omit<Payslip, "detail"> { detail: PayslipDetailFull }
export interface PayrollSettingsSnapshot { salary_method?: AbsentRule; fixed_divisor?: number; rules_enabled?: boolean; defaults?: Partial<AttendanceRuleSet> }
export interface PayrollRunDetail extends Omit<PayrollRun, "payslips"> { payslips: PayslipRow[]; settings_snapshot?: PayrollSettingsSnapshot | null }
export interface PayrollLedgerRow extends PayslipRow { month: string; run_label: string; run_status: PayrollRunStatus }
/** count and the totals cover every payslip in the range; data is the latest `limit` of them (truncated when cut). deductions_minor
 *  is every deduction; component_deductions_minor the Deductions column (salary components) alone. */
export interface PayrollLedger {
  data: PayrollLedgerRow[]; count?: number; limit?: number; truncated?: boolean;
  totals: { gross_minor: number; deductions_minor: number; net_minor: number; base_minor?: number; earnings_minor?: number; component_deductions_minor?: number; absence_minor?: number; fines_minor?: number; advances_minor?: number };
}
export interface PayrollReportMonth { month: string; label: string; status: PayrollRunStatus; employees: number; gross_minor: number; deductions_minor: number; net_minor: number }
export interface PayrollReportDepartment { department: string; employees: number; net_minor: number; fines_minor: number; absence_minor: number }
export interface PayrollReport { from: string; to: string; by_month: PayrollReportMonth[]; by_department: PayrollReportDepartment[]; totals: { net_minor: number; gross_minor: number; fines_minor: number; absence_minor: number; advances_recovered_minor: number } }
export type SalaryMethod = "calendar_days" | "fixed_divisor";
export interface PayrollSettings {
  salary_method: SalaryMethod; fixed_divisor: number; require_fingerprint_to_close_shift: boolean;
  example: { salary_minor: number; february_day_minor: number; january_day_minor: number; fixed_day_minor: number }; defaults_rule: AttendanceRuleSet;
}

// ---- Riders: reports, vault and the rider app (Phase 6) ----
export interface RiderReportRow {
  rider: Rider; assigned: number; completed: number; failed: number; open: number; charges_minor: number; rider_pay_minor: number; cash_collected_minor: number;
  order_value_minor: number; avg_minutes: number | null; float_minor: number; temporary: boolean;
}
export interface RiderReport {
  from: string; to: string; rows: RiderReportRow[];
  totals: { assigned: number; completed: number; failed: number; charges_minor: number; rider_pay_minor: number; cash_collected_minor: number; riders: number; temporary_riders: number };
}
/** GET /rider/float (rider app): the statement plus the settlement preview without its rider and deliveries. */
export interface RiderFloat extends RiderStatement { settlement: { deliveries_count: number; cash_collected_minor: number; float_held_minor: number; expected_minor: number } }
export interface RiderDeliveries { rider: Rider; data: Delivery[] }

// ---- Cashier Till, Day-End Settlement and My Till (SPEC) ----
export interface DayEndSettlement { id: ID; branch_id: ID; business_day: string; settled_by_membership_id: ID | null; shifts_count: number; amount_minor: number; detail: Record<string, unknown> | null; note: string | null; created_at: string }
export interface CashierTillRow {
  membership_id: ID; name: string; orders_taken: number; taken_minor: number; payments: number; collected_minor: number; collected_by_method: Record<string, number>; /** What the cashier gave back, by method. */ refunded_minor?: number; refunded_by_method?: Record<string, number>;
  in_tills_now_minor: number; shifts_settled: number; shifts_unsettled: number; shifts_open: number;
}
export interface CashierTillReport {
  from: string; to: string; rows: CashierTillRow[];
  totals: { orders_taken: number; taken_minor: number; collected_minor: number; refunded_minor?: number; in_tills_now_minor: number; shifts_unsettled: number };
  settlements: DayEndSettlement[]; note: string;
}
export interface MyTill {
  shift: Shift | null; drawer_balance_minor: number; business_day: string; collected_today_minor: number; payments_today: number; by_method: Record<string, number>; /** What this cashier gave back today, by method. */ refunds_by_method?: Record<string, number>;
  orders_taken_today: number; unsettled_shifts: number; last_settlement: DayEndSettlement | null;
  /** Each waiter's day so far (since 8 Dec 2026): the Order Takers report rows for today. */
  order_takers_today?: OrderTakerReportRow[];
}
/** GET /reports/order_takers: one row per waiter / order taker (the waiter picked on the order, else who punched it). */
export interface OrderTakerReportRow {
  membership_id: ID | null; name: string | null; role?: string | null; orders: number; revenue_minor: number; average_minor?: number; items?: number;
  /** Open orders of the period and what is still due on them: bills the waiter has yet to bring to the till. */
  open_orders?: number; open_minor?: number; voids?: number;
}
export interface OrderTakerDailyRow { business_day: string; membership_id: ID | null; name: string | null; orders: number; revenue_minor: number }
/** A branch member as the sync pull lists them (sync/changes.rb staff_payload): the till's waiter picker reads the active order takers. */
export interface TillStaff { id: ID; name: string; role: string; role_key?: string | null; status: string; staff_type?: StaffType | null; all_branches?: boolean; branch_ids?: ID[]; updated_at?: string }

// ---- Report catalogue (SPEC "Report catalogue"): Grand Report shares, Sales detail, Sales Calendar, Operations, marketing and AI reports ----
export interface GrandMethodRow { method: string; count: number; amount_minor: number; share_percent: number; /** What went back through the method in the period, and what it keeps. */ refunds_minor?: number; net_minor?: number }
export interface GrandShare { count: number; amount_minor: number; share_percent: number }
export interface GrandSpec {
  from: string; to: string; sales_minor: number; orders: number; methods: GrandMethodRow[]; methods_total_minor: number; collected_minor?: number; refunds_minor?: number; net_collected_minor?: number;
  unpaid: GrandShare; complimentary: GrandShare; account_receipts: { count: number; amount_minor: number; by_method: Record<string, number> }; on_account_minor: number;
}
export interface GrandReportFull extends GrandReport { spec: GrandSpec }
export interface SalesDetailRow {
  id: ID; label: string; business_day: string; placed_at: string | null; order_type: string; source: string; status: string; payment_status: string; customer: string | null;
  taken_by: string | null; completed_by: string | null; items: number; subtotal_minor: number; discount_minor: number; tax_minor: number; service_charge_minor: number;
  delivery_charge_minor: number; total_minor: number; payment_method_summary: string | null;
}
/** totals follow the one revenue rule: gross is the rows' totals, refunds those made in the period (Reports::Revenue). */
export interface SalesDetailPage extends Page<SalesDetailRow> { from: string; to: string; totals: { orders: number; gross_minor: number; refunds_minor: number; revenue_minor: number; discount_minor: number; tax_minor: number } }
export interface SalesCalendarDay { date: string; wday: number; orders: number; revenue_minor: number }
export interface SalesCalendar { month: string; days: SalesCalendarDay[]; totals: { orders: number; revenue_minor: number; average_day_minor: number; best_day: string | null } }
export interface OperationsReport {
  from: string; to: string; orders: number; orders_per_day: number; items_per_order: number; avg_prep_minutes: number | null; avg_complete_minutes: number | null; avg_delivery_minutes: number | null;
  peak_hour: number | null; by_hour: { hour: number; orders: number }[]; cancelled: number; modified: number; reopened: number; by_type: Record<string, number>; by_source: Record<string, number>; tables_turned: number;
}
export interface VoucherBatchRef {
  id: ID; name: string; kind: string; value_kind: string; value: number; min_spend_minor: number | null; expires_on: string | null; usage_limit: number | null; public_code: string | null;
  issued_count: number; redeemed_count: number; active: boolean; expired: boolean; exhausted: boolean; created_at: string;
}
export interface VouchersReportRow { batch: VoucherBatchRef; issued: number; issued_in_period: number; redeemed_in_period: number; redeemed_total: number; amount_minor: number }
export interface VouchersReport { from: string; to: string; rows: VouchersReportRow[]; totals: { redeemed: number; amount_minor: number; issued: number } }
export interface LoyaltyRedemptionOptionRef { id: ID; name: string; points: number; kind: string; value: number; product_id: ID | null; product_name: string | null; active: boolean; sort_order: number }
export interface LoyaltyPointsReport {
  from: string; to: string; issued: number; redeemed: number; adjusted: number; outstanding: number; redeemed_value_minor: number;
  by_day: { date: string; issued: number; redeemed: number; adjusted: number }[]; top_customers: { customer_id: ID; name: string | null; points: number }[]; options: LoyaltyRedemptionOptionRef[];
}
export interface RegularDiscountTierRef { id: ID; name: string; within_days: number; kind: string; value: number; min_order_minor: number | null; active: boolean; archived_at: string | null }
export interface RegularDiscountsRow { tier_id: ID | null; tier: string; within_days: number | null; kind: string | null; value: number | null; orders: number; amount_minor: number }
export interface RegularDiscountsReport { from: string; to: string; rows: RegularDiscountsRow[]; totals: { orders: number; amount_minor: number }; tiers: RegularDiscountTierRef[] }
export type AiPricingSuggestion = "raise_price" | "promote" | "review_cost" | "ok";
export interface AiPricingRow {
  product_id: ID | null; name: string; quantity: number; revenue_minor: number; revenue_share: number; price_minor: number; /** The price before tax, which the margin is a share of; absent on an analysis stored before 29 Dec 2026. */ price_ex_tax_minor?: number; cost_minor: number | null; margin_percent: number | null; discount_minor: number;
  suggestion: AiPricingSuggestion; reason: string | null; suggested_price_minor: number | null;
}
export interface AiPricingPayload { from: string; to: string; rows: AiPricingRow[]; summary: { items_reviewed: number; flagged: number; underpriced: number; promote: number; review_cost: number; revenue_opportunity_minor: number } }
export type StockUrgency = "critical" | "soon" | "ok";
export interface AiStockForecastRow {
  item: StockItem; daily_usage: string; on_hand: string; days_left: number | null; needed: string; order_qty: string; unit_code: string; est_cost_minor: number; supplier: Supplier | null; urgency: StockUrgency; note: string;
}
export interface AiStockForecastPayload { lookback_days: number; forecast_days: number; total_cost_minor: number; rows: AiStockForecastRow[]; summary: { items: number; critical: number; soon: number; est_cost_minor: number } }
export interface AiInsight<P> { id: ID; kind: string; from_date: string | null; to_date: string | null; engine: string; generated_at: string; payload: P }
export interface CustomerLedgerSummary { total_outstanding_minor: number; customers_with_due: number; credit_customers: number; total_customers: number; collected_this_month_minor: number; total_advances_minor?: number; net_receivable_minor?: number; customers_in_advance?: number }

// ---- Customers: ledger, payments, insights and account screens (SPEC "Customers, credit, loyalty and feedback") ----
export type CustomerStatus = "active" | "pending_approval" | "deactivated";
export type CustomerSource = "in_store" | "online" | "qr" | "phone" | "import";
export interface CustomerPaymentRow extends CustomerPayment { customer_name: string; khata_no: string | null }
export interface CustomerPaymentsPage extends Page<CustomerPaymentRow> { totals: { received_minor: number; paid_minor: number; count: number } }
export interface CustomerInsightRow {
  customer: Customer; spent_minor: number; orders: number; average_minor: number; paid_on_account_minor: number; balance_minor: number; loyalty_points: number; last_order_on: string | null;
}
export interface CustomerInsights {
  from: string; to: string; sort: string; rows: CustomerInsightRow[];
  totals: { customers: number; spent_minor: number; orders: number; balance_minor: number; with_balance: number; by_status: Record<string, number>; by_source: Record<string, number> };
}

// ---- Marketing: regular discounts, vouchers, reviews (SPEC "Three discount mechanisms") ----
export type DiscountValueKind = "percent" | "fixed";
// ---- ARFAPOS data pages (23 Dec 2026): selling areas, purchasers, membership cards ----
export interface SellingArea { id: ID; name: string; category_ids: ID[]; membership_ids: ID[]; limit_tills: boolean; sort_order: number; categories_count: number; staff_count: number; tills_count: number }
export interface SellingAreas { data: SellingArea[]; summary: { areas: number; categories_in_area: number; staff_in_area: number; sold_everywhere: number }; enabled: boolean; sell_only_own: boolean }
export interface Purchaser { id: ID; name: string; phone: string | null; membership_id: ID | null; staff_name: string | null; active: boolean; retired_at: string | null; purchase_orders: number; created_at: string }
export interface Purchasers { data: Purchaser[]; summary: { purchasers: number; active: number; linked_to_staff: number } }
export interface MembershipCardType { id: ID; name: string; kind: "percent" | "fixed"; value: number; validity_months: number | null; max_discount_minor: number | null; min_order_minor: number; colour: string | null; active: boolean; live_holders: number | null; created_at: string }
export interface MembershipCardTypes { data: MembershipCardType[]; summary: { active_holders: number; expiring_30: number; types_on: number; discount_this_month_minor: number } }
export type MembershipCardState = "live" | "expiring" | "expired" | "suspended" | "cancelled";
export interface MembershipCard { id: ID; number: string; customer_id: ID; customer_name: string | null; customer_phone: string | null; card_type_id: ID; card: string | null; issued_on: string; expires_on: string | null; status: "live" | "suspended" | "cancelled"; state: MembershipCardState; note: string | null; created_at: string }
export interface MembershipCardsReport {
  from: string; to: string;
  totals: { discount_minor: number; orders: number; holders_used: number; avg_order_minor: number; effective_percent: number; cancelled_orders: number };
  by_card: { card_type_id: ID | null; card: string; live_holders: number; used_by: number; orders: number; discount_minor: number; share_percent: number; sales_minor: number; avg_order_minor: number }[];
  by_customer: { card_id: ID; customer: string; customer_id: ID | null; card: string; number: string | null; orders: number; discount_minor: number; sales_minor: number; last_used_at: string | null }[];
  orders: { date: string; order_id: ID; order: string; customer: string | null; card: string; status: string; subtotal_minor: number; discount_minor: number; total_minor: number }[];
  per_day: { day: string; discount_minor: number }[];
  holders: MembershipCard[];
  card_types: { id: ID; name: string }[];
}

export interface RegularDiscountTier {
  id: ID; name: string; within_days: number; kind: DiscountValueKind; value: number; min_order_minor: number; excluded_product_ids: ID[]; excluded_category_ids: ID[];
  excluded_order_types: string[]; active: boolean; archived_at?: string | null;
}
export interface RegularDiscountTiers { data: RegularDiscountTier[]; enabled: boolean; blocked_customer_ids: ID[] }
export type VoucherKind = "personal" | "public";
export interface VoucherBatch {
  id: ID; name: string; kind: VoucherKind; value_kind: DiscountValueKind; value: number; min_spend_minor: number; expires_on: string | null; usage_limit: number | null; public_code: string | null;
  issued_count: number; redeemed_count: number; active: boolean; expired: boolean; exhausted: boolean; created_at: string;
}
export type VoucherStatus = "issued" | "redeemed" | "void";
export interface Voucher {
  id: ID; voucher_batch_id: ID; batch_name: string; code: string; customer_id: ID | null; customer_name: string | null; status: VoucherStatus; redeemed_order_id: ID | null; redeemed_at: string | null; sent_at: string | null; created_at: string;
}
export interface VoucherBatchDetail extends VoucherBatch { vouchers: Voucher[] }
export type ReviewSource = "tablet" | "website" | "pos" | "qr";
export interface Review {
  id: ID; order_id: ID | null; order_label: string | null; customer_id: ID | null; customer_name: string | null; rating: number | null; rating_word: string | null; comment: string | null;
  source: ReviewSource | string; order_type: string | null; order_total_minor: number | null; pending: boolean; rated_at: string | null; created_at: string;
}
export interface ReviewSummary { total: number; rated: number; pending: number; average: number | null; five_star: number; one_star: number; by_rating: Record<string, number> }
export interface ReviewsPage extends Page<Review> { summary: ReviewSummary }

// ---- WhatsApp account notifications (SPEC "Account notifications over WhatsApp") ----
/** for_customers false: EasAlpha's own notice to owners and staff (a code, an alert, a billing notice). Manual and Bulk Send leave it out. */
export interface WhatsappTemplate { id: ID; name: string; language: string; category: string; body: string; variables: string[]; approval_status: string | null; shared: boolean; for_customers?: boolean }
export interface WhatsappMessageRow {
  id: ID; to_phone: string; template_name: string | null; kind: string | null; status: string; error: string | null; sent_at: string | null; delivered_at: string | null; read_at: string | null; created_at: string;
}
export interface WhatsappUsage { used: number; limit: number | null; credits: number | null }

// ---- Plan and billing (SPEC "Plan (subscription tier)") ----
export interface BillingPlan { code: string; name: string; price_pkr_minor: number; price_usd_minor: number | null; list_price_pkr_minor?: number | null; list_price_usd_minor?: number | null; limits: Record<string, number | null>; features: Record<string, unknown> }
export interface BillingSubscription {
  id: ID; plan_code: string; plan_name: string; billing_cycle: string; status: string; current_period_start: string | null; current_period_end: string | null; grace_ends_on: string | null; tills: number; provider: string | null;
}
export interface BillingInvoice {
  id: ID; number: string; amount_minor: number; currency: string; due_on: string | null; status: string; period_label: string | null; lines: unknown; payment_method: string | null; payment_reference: string | null;
  reported_at: string | null; confirmed_at: string | null; created_at: string;
}
export interface Billing {
  business: Business; subscription: BillingSubscription | null; plans: BillingPlan[]; invoices: BillingInvoice[];
  usage: Record<string, { used: number; limit: number | null; credits?: number | null }>;
  payment_instructions: { jazzcash?: string | null; easypaisa?: string | null; bank?: string | null; provider?: string };
}

// ---- Website Config and the public storefront (SPEC "The storefront is configured from Website Config") ----
export type WebsiteSections = Record<string, Record<string, unknown>>;
export interface WebsiteConfig { id: ID; slug: string | null; published: boolean; sections: WebsiteSections; section_names: string[]; updated_at: string }
/** What a delivery and a pickup order are charged for a dish or a size (its order-type price at the branch, else the menu price). */
export interface StorefrontPrices { delivery?: number; takeaway?: number }
/** price_minor is the menu's base price; `prices` is what an order of each type pays (absent from an older server). */
export interface StorefrontProduct { id: ID; name: string; description: string | null; category_id: ID; price_minor: number; prices?: StorefrontPrices | null; image_key: string | null; variants: { id: ID; name: string; price_minor: number; prices?: StorefrontPrices | null }[] }
export interface Storefront {
  business: { name: string; slug: string; currency: string; logo_key: string | null; phone: string | null };
  branch: { id: ID; name: string; address: string | null; hours: string | null } | null;
  config: WebsiteSections; menus: { id: ID; name: string }[]; categories: { id: ID; name: string; subtitle: string | null; menu_id: ID | null }[]; products: StorefrontProduct[];
  reviews: { summary: ReviewSummary; recent: { rating: number; rating_word: string; comment: string | null; order_type: string | null; at: string }[] };
}
/** POST /public/storefront/:slug/orders and GET .../orders/:id?guest_token=: what the guest sees while tracking. */
export type StorefrontOrderStage = "waiting" | "accepted" | "preparing" | "ready" | "on_the_way" | "done" | "rejected" | "cancelled";
export interface StorefrontOrder {
  id: ID; label: string | null; guest_token: string; order_type: "delivery" | "takeaway"; status: string; qr_status: string | null; spec_status: string | null;
  stage: StorefrontOrderStage; eta_minutes: number | null; created_at: string; placed_at: string | null; ready_at: string | null;
  customer: { name: string | null; address: string | null };
  /** line_subtotal_minor: unit price times quantity, what a bill line shows (absent before 17 Oct 2026). */
  items: { name: string; quantity: string; line_subtotal_minor?: number; line_total_minor: number }[];
  subtotal_minor: number; discount_minor?: number; service_charge_minor?: number; delivery_charge_minor: number; tax_minor: number; tax_inclusive_minor?: number; rounding_minor?: number; total_minor: number; currency: string;
}

/** POST /public/storefront/:slug/quote: the bill a cart will have, worked out by the server before it is ordered. */
export interface StorefrontQuote {
  subtotal_minor: number; discount_minor: number; service_charge_minor: number; delivery_charge_minor: number; tax_minor: number; tax_inclusive_minor: number;
  rounding_minor: number; total_minor: number; currency: string; min_order_minor: number;
}

// ---- POS discounts and reviews (SPEC "Three discount mechanisms", reviews "from the tablet") ----
export type LoyaltyRedemptionKind = "fixed" | "percent" | "free_item";
export interface LoyaltyRedemptionOption extends LoyaltyRedemptionOptionRef { kind: LoyaltyRedemptionKind | string }
/** POST /voucher_batches/:id/issue: personal codes generated per customer and sent from the POS campaign screen. */
export interface VoucherIssueResult { issued: number; data: Voucher[]; batch?: VoucherBatch }
export type OrderDiscountKind = "percent" | "fixed" | "promotion" | "loyalty" | "voucher" | "regular";

// ---- Browser push (Web Push over the service worker) ----
export type PushApp = "admin" | "pos" | "kitchen" | "rider";
export interface PushPublicKey { public_key: string }
export interface PushSubscriptionRow { id: ID; app: PushApp | string; user_agent: string | null; created_at: string; last_used_at: string | null }
export interface PushTestResult { sent: number }
/** JSON the service worker receives in a push event. */
export interface PushPayload { title: string; body?: string; url?: string; tag?: string; kind?: string; icon?: string }

// ---- WhatsApp phone connection (Meta Cloud API or a phone linked by QR through the gateway) ----
export type WhatsappProvider = "cloud" | "web";
export type WhatsappConnectionStatus = "disconnected" | "qr" | "connecting" | "connected" | "unavailable";
export interface WhatsappConnection {
  provider: WhatsappProvider; status: WhatsappConnectionStatus; qr: string | null; phone: string | null;
  connected_at: string | null; last_error: string | null; gateway_configured: boolean; cloud_configured: boolean;
  /** A phone was scanned. With a status other than "connected" the server is reconnecting it by itself, or it stopped and says why. */
  linked: boolean;
}
/** GET /super/whatsapp/connection: EasAlpha's own phone. Login and invitation codes go out from it, never from a restaurant's phone. */
export interface SuperWhatsappConnection extends Omit<WhatsappConnection, "provider"> {
  /** A code can leave right now: this phone is linked, or the Meta Cloud API is set up on the server. */
  codes_available: boolean;
  /** Codes of the last 24 hours. */
  codes: { sent: number; waiting: number; failed: number; not_sent: number };
}

// ---- Help and Support box, product-owner (platform) settings and the super panel ----
/** GET /platform (public): how to reach EasAlpha support and what the product owner wants every panel to show. */
export interface PlatformInfo {
  product_name: string; support_email: string | null; support_whatsapp: string | null; support_phone: string | null;
  support_hours: string | null; support_url: string | null; docs_url: string | null; powered_by: string | null;
  announcement: string | null; announcement_level: "info" | "warning"; version: string;
  /** Where the desktop installers live, and the version the Download page links to. */
  downloads_url: string | null; desktop_version: string | null;
}
export type SupportRequestStatus = "open" | "answered" | "closed";
export type SupportRequestCategory = "question" | "problem" | "billing" | "feature" | "other";
/** A message from this business to EasAlpha support (GET/POST /support_requests). */
export interface SupportRequest {
  id: ID; subject: string; message: string; category: SupportRequestCategory; status: SupportRequestStatus; page: string | null;
  reply: string | null; replied_at: string | null; closed_at: string | null; created_at: string;
  by: { id: ID; name: string | null } | null;
}
/** The owner-approval side of a EasAlpha support login (GET /support_sessions, POST /support_sessions/:id/approve|deny). */
export interface SupportSession {
  id: ID; super_admin_id: ID; reason: string; status: "requested" | "approved" | "denied" | "ended" | "expired";
  approved_at: string | null; expires_at: string | null; ended_at: string | null; created_at: string;
  /** Approved, within its hour and not ended: its support login works now. */
  active?: boolean;
}
// Super panel (/super): a separate login (POST /super/login) whose token is a "super" token, never an admin session.
export interface SuperAdmin { id: ID; name: string; email: string; last_login_at?: string | null }
export interface SuperLogin { access_token: string; admin: SuperAdmin }
export interface SuperStats {
  businesses: Record<string, number>; signups_last_30_days: number; plans: Record<string, number>;
  open_support_requests: number; pending_support_sessions: number; orders_today: number;
}
export interface SuperHealth {
  status: string; time: string; version: string; database: boolean; pending_jobs: number | null; businesses: number;
  orders_today: number; tax_failed: number; whatsapp_failed_24h: number;
}
export interface SuperBusinessRow extends Business { members: number }
export interface SuperBusinessDetail extends Business {
  branches: Branch[]; devices: number; staff: number; orders_30_days: number; last_order_at: string | null; open_support_requests: number;
  support_sessions: { id: ID; reason: string; status: string; expires_at: string | null; active: boolean; created_at: string }[];
}
export interface SuperSupportRequest extends Omit<SupportRequest, "by"> {
  business: { id: ID; name: string; slug: string; status: string };
  by: { id: ID; name: string | null; email: string | null } | null;
}
export interface SuperSupportSession extends Omit<SupportSession, "ended_at"> { business: { id: ID; name: string }; active: boolean }
/** GET /super/invoices rows. */
export interface SuperInvoice {
  id: ID; number: string | null; business: { id: ID; name: string; slug: string }; amount_minor: number; currency: string; status: string;
  /** What the invoice sells, "Pro yearly" or "Pro December 2026": confirming it activates that plan and cycle. */
  period_label?: string | null;
  due_on: string | null; payment_method: string | null; payment_reference: string | null; reported_at: string | null;
}
export interface FeatureFlagRow { id: ID; key: string; business_id: ID | null; enabled: boolean }
/** PUT /super/platform_settings { values } ; GET returns values, defaults and the super admin list. */
export interface PlatformSettingsResponse { values: Omit<PlatformInfo, "version">; defaults: Omit<PlatformInfo, "version">; admins: SuperAdmin[] }
