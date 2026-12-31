// What the till's Settings screen shows (EASALPHA_POS_SPEC 1.12, fields from 2.11 to 2.14): the categories, the 13
// "POS & orders" pages and each setting's name and help. The values and types are the server's (Settings::Registry);
// a key the server does not know is left out of the page.
import { Archive, Bell, Building2, ChefHat, CreditCard, Fingerprint, Globe, Keyboard, LayoutGrid, Lightbulb, MessageCircle, Palette, Printer, QrCode, Receipt, RefreshCw, ScrollText, ShieldCheck, ShoppingBag, Smartphone, Star, Tablet, Tags, Timer, UserRound, Wallet, Wallet2, type LucideIcon } from "lucide-react";
import type { TillArea } from "@/store/auth";

export type Scope = "store" | "default" | "me" | "device";
export const SCOPES: Record<Scope, { label: string; help: string; className: string }> = {
  store: { label: "Store", help: "All cashiers", className: "bg-blue-100 text-blue-900" },
  default: { label: "Store default", help: "Each cashier can set their own", className: "bg-violet-100 text-violet-900" },
  me: { label: "Only me", help: "This login", className: "bg-orange-100 text-orange-900" },
  device: { label: "This device", help: "This computer, saved at once", className: "bg-teal-100 text-teal-900" },
};

export interface SettingRow {
  key: string; label: string; help: string;
  /** The key read while this one was never set (an older setting that covered both). */
  fallback?: string;
  tone?: boolean;
}
export interface SettingsPage { id: string; label: string; icon: LucideIcon; help: string; rows?: SettingRow[]; link?: { label: string; href: string; area?: TillArea }; note?: string; panel?: "auto-print" | "test-print" }

const r = (key: string, label: string, help: string, extra: Partial<SettingRow> = {}): SettingRow => ({ key, label, help, ...extra });

/** POS & orders, in the spec's order. */
export const POS_PAGES: SettingsPage[] = [
  { id: "order-behavior", label: "Order behavior", icon: ShoppingBag, help: "What happens when an order is placed or paid", rows: [
    r("pos.order_behavior.confirmation_popup", "Order confirmation popup", "Show a confirmation after each paid order. Off starts the next order at once."),
    r("pos.order_behavior.direct_unpaid_orders", "Direct unpaid orders", "Cashiers allowed to place unpaid orders skip the payment screen."),
    r("pos.order_behavior.default_payment_method", "Payment screen opens on", "The method picked first when the payment screen opens."),
    r("pos.payment.split_bill", "Split the bill", "Offer several payers on one bill."),
    r("pos.payment.discounts", "Discounts", "Discounts, coupons and vouchers on the payment screen."),
    r("pos.payment.tip", "Tip", "Ask for a tip on the payment screen."),
    r("pos.lock_minutes", "Lock the till after (minutes)", "With no activity. 0 never locks."),
    r("pos.orders.age_amber_minutes", "Order age turns amber (minutes)", "On open orders."),
    r("pos.orders.age_red_minutes", "Order age turns red (minutes)", "On open orders."),
  ] },
  { id: "auto-print", label: "Auto-print", icon: Printer, help: "What prints by itself for each order type", panel: "auto-print", rows: [
    r("pos.auto_print.token_order_types", "Token", "The order slip, when the order is placed."),
    r("pos.auto_print.receipt_order_types", "Receipt", "The receipt, when the order is paid."),
  ] },
  { id: "order-rules", label: "Order rules", icon: ShieldCheck, help: "What an order needs before it is placed", rows: [
    r("pos.customer_required.dine_in", "Customer on dine-in", "A customer must be picked."),
    r("pos.customer_required.takeaway", "Customer on takeaway", "A customer must be picked."),
    r("pos.customer_required.delivery", "Customer on delivery", "A customer must be picked."),
    r("pos.order_taker.required.dine_in", "Waiter on dine-in", "The waiter who took the order must be picked."),
    r("pos.order_taker.required.takeaway", "Waiter on takeaway", "The waiter who took the order must be picked."),
    r("pos.order_taker.required.delivery", "Waiter on delivery", "The waiter who took the order must be picked."),
    r("pos.table_required.dine_in", "Table on dine-in", "A table must be picked."),
    r("pos.order_behavior.ask_order_type", "Ask the order type", "On every new order, before the first item."),
  ] },
  { id: "charges", label: "Charges", icon: Receipt, help: "Added to the bill by themselves. 0 or blank is off", link: { label: "Tax rates and other charges", href: "/admin/settings/charges-tax", area: "settings" }, rows: [
    r("charges.service_charge.mode", "Service charge type", "A percent of the bill or a fixed amount."),
    r("charges.service_charge.value", "Service charge", "The percent, or the amount."),
    r("charges.service_charge.order_types", "Service charge applies to", "Order types that start with it."),
    r("charges.delivery_charge.mode", "Delivery charge type", "A percent of the bill or a fixed amount."),
    r("charges.delivery_charge.value", "Delivery charge", "The percent, or the amount. A delivery zone can change it."),
  ] },
  { id: "kitchen-display", label: "Kitchen display", icon: ChefHat, help: "Sounds and timers of the kitchen screen", rows: [
    r("pos.kds.new_order_sound", "New order sound", "Ring when an order arrives, and when one is ready."),
    r("pos.kds.new_order_tone", "New order tone", "Press play to hear it.", { tone: true }),
    r("pos.kds.sound_repeat", "Repeat the tone (1 to 5)", "How many times the new order tone plays."),
    r("pos.kds.volume", "Volume (10 to 100)", "All sounds of the kitchen screen."),
    r("pos.kds.timeout_minutes", "Card turns red after (minutes)", "Blank never turns red."),
    r("pos.kds.red_sound", "Sound when a card turns red", "Rings once for each card."),
    r("pos.kds.reminder_minutes", "Remind after (minutes)", "While an order waits to be started. 0 never."),
    r("pos.kds.reminder_sound", "Reminder sound", "On the kitchen screen."),
    r("pos.kds.auto_prepare_minutes", "Move to Preparing after (minutes)", "When nobody started it. 0 never."),
    r("pos.kds.auto_ready_minutes", "Move to Ready after (minutes)", "When it is still being prepared. 0 never."),
    r("pos.kds.auto_move_sound", "Sound when an order moves by itself", "On the kitchen screen."),
    r("pos.kds.till_notice", "Tell the till", "When the kitchen has not started an order in time."),
  ] },
  { id: "web-order-alerts", label: "Web order alerts", icon: Globe, help: "Orders from the website and QR tables", rows: [
    r("pos.notifications.new_order_sound", "Ring on a new web order", "On every till."),
    r("pos.web_alerts.tone", "Tone", "Press play to hear it.", { tone: true }),
    r("pos.web_alerts.popup", "Show the on-screen alert", "It stays until someone opens or closes it."),
  ] },
  { id: "tablet-order-alerts", label: "Tablet order alerts", icon: Tablet, help: "Orders a waiter takes on a tablet or another till", rows: [
    r("pos.tablet_alerts.sound", "Ring on a new tablet order", "On the other tills.", { fallback: "pos.notifications.new_order_sound" }),
    r("pos.tablet_alerts.tone", "Tone", "Press play to hear it.", { tone: true }),
    r("pos.tablet_alerts.popup", "Show an on-screen message", "With the order's number."),
  ] },
  { id: "qr-orders", label: "QR orders", icon: QrCode, help: "Guests order from a QR code on the table", link: { label: "Open QR ordering", href: "/admin/settings/qr", area: "settings" } },
  { id: "notifications", label: "Notifications", icon: Bell, help: "Messages on the till", rows: [
    r("pos.notifications.toasts", "Success and info messages", "Errors always show."),
    r("pos.notifications.show_badges", "Badges", "Counts of new orders and messages."),
  ] },
  { id: "receipt-branding", label: "Receipt branding", icon: ScrollText, help: "What the customer's receipt shows", panel: "test-print", link: { label: "Change the logo", href: "/admin/settings/branding", area: "settings" }, rows: [
    r("pos.receipt.show_logo", "Logo", "At the top."),
    r("pos.receipt.print_business_name", "Business name", "Under the logo."),
    r("pos.receipt.header", "Company info", "A line under the store's name."),
    r("pos.receipt.show_footer", "Footer", "The thank-you message, hashtags and QR code."),
    r("pos.receipt.footer", "Thank-you message", "In the footer."),
    r("pos.receipt.hashtags", "Hashtags", "In the footer, for example #SkyCafe #Karachi."),
    r("pos.receipt.footer_qr_url", "QR code link", "A review page or the menu."),
    r("pos.receipt.policy", "Return policy", "Above the footer."),
    r("pos.receipt.show_powered_by", "Powered by EasAlpha", "The last line."),
    r("pos.receipt.barcode", "Barcode", "A scan at the till finds the order."),
    r("pos.receipt.show_cashier", "Cashier's name", "Under the date."),
    r("pos.receipt.show_email", "Business email", "In the store's details."),
    r("pos.receipt.paper", "Paper size", "The width of the roll."),
  ] },
  { id: "page-buttons", label: "Page buttons", icon: LayoutGrid, help: "Extra buttons on the till's screens", note: "Every screen shows its standard buttons. Choosing where a Proforma button appears is not available yet." },
  { id: "cashier-drawer", label: "Cashier drawer", icon: Wallet, help: "Shifts and the cash in the drawer", rows: [
    r("pos.shift.required_for_cash", "A shift must be open to take cash", "The payment screen offers to open one."),
  ] },
  { id: "pending-order-reminder", label: "Pending order reminder", icon: Timer, help: "Orders nobody has finished", rows: [
    r("pos.pending_reminder.enabled", "Remind about unfinished orders", "A badge with the number of open orders."),
    r("pos.pending_reminder.red_minutes_before_close", "Badge turns red (minutes before closing)", "And signing out warns about them."),
  ] },
];

export interface Category { id: string; label: string; help: string; icon: LucideIcon; scope?: Scope; /** Another page of the app. */ href?: string; area?: TillArea; /** Shown to a person without settings.manage. */ everyone?: boolean; perms?: string[]; rows?: SettingRow[]; module?: string }

export const CATEGORIES: Category[] = [
  { id: "store", label: "Store profile", help: "Name, address, phone and logo", icon: Building2, href: "/admin/settings/store", area: "settings" },
  { id: "pos", label: "POS & orders", help: "Order behavior, printing and charges", icon: ShoppingBag },
  { id: "appearance", label: "Appearance", help: "Light or dark", icon: Palette, scope: "device", everyone: true },
  { id: "themes", label: "Themes", help: "How the till is laid out", icon: LayoutGrid, scope: "store", rows: [
    r("pos.simple_mode.start", "First screen after the PIN", "The dashboard or the menu."),
    r("pos.simple_mode.columns", "Items in one row (3 to 8)", "A small screen shows fewer."),
    r("pos.simple_mode.size", "Size of the buttons", "Compact for a mouse, larger for a touch screen."),
    r("catalog.display.images", "Product pictures", "On the item cards."),
    r("catalog.display.show_prices", "Prices", "On the item cards."),
  ] },
  { id: "customers", label: "Customers", help: "Manage customer profiles", icon: UserRound, href: "/pos/customers", everyone: true, perms: ["customers.view", "customers.manage", "orders.create"] },
  { id: "groups", label: "Customer groups", help: "Doctors, students and other groups", icon: Tags, href: "/admin/customers/groups", area: "customers", perms: ["customers.manage"] },
  { id: "insights", label: "Customer insights", help: "Spending and purchase history", icon: Lightbulb, href: "/admin/customers/insights", area: "customers", perms: ["customers.manage"] },
  { id: "whatsapp", label: "WhatsApp", help: "Messages and automation", icon: MessageCircle, href: "/admin/settings/whatsapp", area: "settings" },
  { id: "account", label: "Customer account", help: "Account alerts and monthly bills", icon: Wallet2, scope: "store", module: "customer_accounts", rows: [
    r("whatsapp.account.master_enabled", "Account messages on WhatsApp", "Off stops every message of the ones below, and every WhatsApp send button."),
    r("khata.notify_each_sale", "WhatsApp on each sale", "When an order goes on a customer's account."),
    r("khata.notify_adjustments", "WhatsApp on an adjustment", "When a balance is changed by hand."),
    r("whatsapp.account.auto_send_on_payment", "WhatsApp on a payment", "The statement, when a customer pays."),
    r("khata.monthly_bills.enabled", "Monthly bills", "Send last month's bill to every customer who owes."),
    r("khata.monthly_bills.day", "Bill day (1 to 28)", "Day of the month the bills go out."),
    r("khata.monthly_bills.due_days", "Days to pay", "After the bill's date."),
    r("khata.credit_hold_days", "Stop credit after (days)", "When a bill is this late. 0 never."),
  ] },
  { id: "feedback", label: "Feedback QR", help: "Google review or feedback QR for tables", icon: Star, href: "/admin/settings/feedback", area: "settings" },
  { id: "mobile", label: "Mobile app", help: "Waiter tablets and where they print", icon: Smartphone, scope: "store", rows: [
    r("pos.order_taker.print_through_desktop", "Tablets print through the desktop computer", "The computer set below."),
    r("pos.print_server.ip", "Desktop computer's IP address", "The desktop app shows it under Printers."),
    r("pos.print_server.port", "Port", "The desktop app shows it under Printers."),
    r("pos.print_server.token", "Token", "The desktop app shows it under Printers."),
  ] },
  { id: "fingerprint", label: "Fingerprint", help: "Attendance", icon: Fingerprint, href: "/admin/payroll/fingerprint", area: "attendance" },
  { id: "updates", label: "Updates", help: "The version on this computer", icon: RefreshCw, scope: "device", everyone: true },
  { id: "backup", label: "Backup & recovery", help: "Orders not sent yet and the backup file", icon: Archive, scope: "device", everyone: true },
  { id: "plan", label: "Plan & billing", help: "Subscription and features", icon: CreditCard, href: "/admin/settings/plan", area: "settings", perms: ["billing.manage", "settings.manage"] },
  // EasAlpha's own, after the spec's fifteen: each person's keys.
  { id: "keys", label: "Keyboard shortcuts", help: "Choose your own keys", icon: Keyboard, scope: "me", everyone: true },
];

/** The tabs a person sees: all of them for whoever runs the store (the approved design shows a Manager all fifteen; the
 *  owner, 1 Jan 2027), what is theirs or this computer's for a cashier. Seeing a tab is not changing it: see needsPin. */
export function categoriesFor(can: (...codes: string[]) => boolean): Category[] {
  if (can("settings.manage", "app.admin")) return CATEGORIES;
  return CATEGORIES.filter((c) => c.everyone && (!c.perms || can(...c.perms)));
}
/** Whether opening this page takes the PIN of someone who may change settings. */
export function needsPin(target: { area?: TillArea }, can: (...codes: string[]) => boolean): boolean {
  return target.area === "settings" && !can("settings.manage");
}

/** A row's value as the control edits it: a switch never set follows its fallback. */
export function shownValue(row: SettingRow, values: Record<string, unknown>): unknown {
  const v = values[row.key];
  return (v === null || v === undefined) && row.fallback ? values[row.fallback] : v;
}

/** Why a number cannot be saved, in words; null when it can. */
const LIMITS: Record<string, [number, number]> = {
  "pos.simple_mode.columns": [3, 8], "pos.kds.volume": [10, 100], "pos.kds.sound_repeat": [1, 5], "khata.monthly_bills.day": [1, 28], "pos.print_server.port": [1, 65535],
};
export function numberProblem(key: string, v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  const [min, max] = LIMITS[key] ?? [0, Infinity];
  if (!Number.isFinite(n) || n < min || n > max) return max === Infinity ? `${min} or more` : `Between ${min} and ${max}`;
  return null;
}
