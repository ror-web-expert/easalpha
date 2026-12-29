// Pure helpers for the Customers screens (ledger, payments, insights, account), the marketing settings (regular
// discounts, vouchers, reviews, WhatsApp templates) and the Website Config builder. SPEC "Customers, credit, loyalty
// and feedback": a balance reads Settled or To Receive; regular discounts pick the smallest day window; vouchers fix
// value, minimum spend and expiry; reviews show a 1-to-5 rating as a word; templates are built from {variables}.
import type { BadgeVariant } from "@/components/ui/badge";
import type { RegularDiscountTier, VoucherBatch, VoucherStatus, WhatsappConnection } from "@/lib/types";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

// ---- Customers ----
export type BalanceLabel = "Settled" | "To Receive" | "In credit";

/** SPEC: a balance reads Settled or To Receive. A negative balance (customer paid ahead) reads In credit. */
export function balanceLabel(balanceMinor: number | null | undefined): BalanceLabel {
  const n = Number(balanceMinor ?? 0);
  if (n > 0) return "To Receive";
  if (n < 0) return "In credit";
  return "Settled";
}

export function balanceVariant(balanceMinor: number | null | undefined): BadgeVariant {
  const label = balanceLabel(balanceMinor);
  return label === "To Receive" ? "warning" : label === "In credit" ? "info" : "success";
}

export const CUSTOMER_STATUSES: { value: string; label: string; variant: BadgeVariant }[] = [
  { value: "active", label: "Active", variant: "success" },
  { value: "pending_approval", label: "Pending approval", variant: "warning" },
  { value: "deactivated", label: "Deactivated", variant: "neutral" },
];
export function customerStatusLabel(status: string | null | undefined): string {
  return CUSTOMER_STATUSES.find((s) => s.value === status)?.label ?? (status ?? "-");
}
export function customerStatusVariant(status: string | null | undefined): BadgeVariant {
  return CUSTOMER_STATUSES.find((s) => s.value === status)?.variant ?? "neutral";
}

export const CUSTOMER_SOURCES: { value: string; label: string }[] = [
  { value: "in_store", label: "In-store" }, { value: "online", label: "Online" }, { value: "qr", label: "QR" }, { value: "phone", label: "Phone" }, { value: "import", label: "Import" },
];
export function customerSourceLabel(source: string | null | undefined): string {
  return CUSTOMER_SOURCES.find((s) => s.value === source)?.label ?? (source ?? "-");
}

/** Ledger entry kinds as the admin reads them. */
export function ledgerKindLabel(kind: string): string {
  switch (kind) {
    case "charge": return "On account";
    case "payment": return "Payment";
    case "paid_out": return "Paid out";
    case "refund": return "Refund";
    default: return kind;
  }
}
export function ledgerKindVariant(kind: string): BadgeVariant {
  return kind === "charge" ? "warning" : kind === "payment" ? "success" : kind === "refund" ? "info" : "neutral";
}

// ---- Regular discounts ----
export const ORDER_TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: "dine_in", label: "Dine-in" }, { value: "takeaway", label: "Takeaway" }, { value: "delivery", label: "Delivery" }, { value: "walk_in", label: "Walk-in" }, { value: "online", label: "Online" },
];

/** Tiers in the order the till evaluates them: smallest day window first. Stable for equal windows. */
export function sortTiers<T extends Pick<RegularDiscountTier, "within_days">>(tiers: T[]): T[] {
  return [...tiers].sort((a, b) => a.within_days - b.within_days);
}

/** Whole days between the customer's last order and now; null when they never ordered. */
export function daysSinceLastOrder(lastOrderAt: string | Date | null | undefined, now: Date = new Date()): number | null {
  if (!lastOrderAt) return null;
  const d = typeof lastOrderAt === "string" ? new Date(lastOrderAt) : lastOrderAt;
  if (Number.isNaN(d.getTime())) return null;
  return Math.floor((now.getTime() - d.getTime()) / 86_400_000);
}

/** Mirrors Marketing::RegularDiscounts.tier_for: the smallest window the customer falls inside, skipping tiers that
 *  exclude the order type; customers who never ordered (null days) or are blocked get nothing. */
export function bestTier<T extends Pick<RegularDiscountTier, "within_days" | "excluded_order_types" | "active">>(
  tiers: T[], daysSince: number | null, opts: { orderType?: string; blocked?: boolean } = {},
): T | null {
  if (daysSince === null || daysSince < 0 || opts.blocked) return null;
  return sortTiers(tiers.filter((t) => t.active)).find((t) => daysSince <= t.within_days && !(opts.orderType && t.excluded_order_types.includes(opts.orderType))) ?? null;
}

/** "10%" or "Rs 150" for a tier or a voucher batch. value is in major units for fixed amounts, as the API stores it. */
export function discountValueLabel(kind: "percent" | "fixed", value: number): string {
  return kind === "percent" ? `${trimNumber(value)}%` : formatMoney(Math.round(value * 100));
}
function trimNumber(n: number): string { return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2))); }

/** "Within 1 day" / "Within 7 days". */
export function withinDaysLabel(days: number): string { return `Within ${days} day${days === 1 ? "" : "s"}`; }

// ---- Vouchers ----
export type VoucherBatchState = "Active" | "Expired" | "Used up" | "Inactive";

/** The batch state in the order the API's flags take effect: inactive first, then expired, then exhausted. */
export function voucherBatchState(b: Pick<VoucherBatch, "active" | "expired" | "exhausted">): { label: VoucherBatchState; variant: BadgeVariant } {
  if (!b.active) return { label: "Inactive", variant: "neutral" };
  if (b.expired) return { label: "Expired", variant: "danger" };
  if (b.exhausted) return { label: "Used up", variant: "warning" };
  return { label: "Active", variant: "success" };
}

/** "No expiry", "Expires 12 Oct 2026", "Expires today" or "Expired 1 Oct 2026". Compares calendar days, not clock time. */
export function voucherExpiryLabel(expiresOn: string | null | undefined, now: Date = new Date()): string {
  if (!expiresOn) return "No expiry";
  const today = now.toISOString().slice(0, 10);
  const day = expiresOn.slice(0, 10);
  if (day === today) return "Expires today";
  return day < today ? `Expired ${formatDate(day)}` : `Expires ${formatDate(day)}`;
}

export function voucherStatusLabel(status: VoucherStatus | string): string {
  return status === "issued" ? "Issued" : status === "redeemed" ? "Redeemed" : status === "void" ? "Void" : status;
}
export function voucherStatusVariant(status: VoucherStatus | string): BadgeVariant {
  return status === "redeemed" ? "success" : status === "void" ? "neutral" : "info";
}

/** "20% off, minimum spend Rs 1,000" as the batch list reads it. */
export function voucherTerms(b: Pick<VoucherBatch, "value_kind" | "value" | "min_spend_minor">): string {
  const value = `${discountValueLabel(b.value_kind, b.value)} off`;
  return b.min_spend_minor > 0 ? `${value}, minimum spend ${formatMoney(b.min_spend_minor)}` : value;
}

export const CASHIER_LIMIT_NOTE = "A voucher's value was fixed when the batch was created, so applying one does not count against the cashier's own discount limit. Owners can hand out vouchers without widening what cashiers may discount on their own.";

// ---- Reviews ----
export const RATING_WORDS: Record<number, string> = { 1: "Poor", 2: "Fair", 3: "Good", 4: "Very good", 5: "Excellent" };

/** Mirrors Review#rating_word on the API; a missing rating reads Pending. */
export function ratingWord(rating: number | null | undefined): string {
  if (rating === null || rating === undefined) return "Pending";
  return RATING_WORDS[rating] ?? "Pending";
}
export function ratingVariant(rating: number | null | undefined): BadgeVariant {
  if (!rating) return "neutral";
  return rating >= 4 ? "success" : rating === 3 ? "info" : "danger";
}
export const REVIEW_SOURCES: { value: string; label: string }[] = [
  { value: "tablet", label: "Tablet" }, { value: "website", label: "Website" }, { value: "pos", label: "POS" }, { value: "qr", label: "QR" },
];
/** "4.3" from the API's average, or "-" before anyone has rated. */
export function averageRatingLabel(avg: number | null | undefined): string {
  return avg === null || avg === undefined ? "-" : Number(avg).toFixed(1);
}

// ---- WhatsApp templates ----
/** Mirrors Whatsapp::Account.render: {name} and {{name}} are replaced; unknown names stay as written so the preview shows them. */
export function renderTemplate(body: string | null | undefined, vars: Record<string, string | number | null | undefined>): string {
  let out = body ?? "";
  for (const [k, v] of Object.entries(vars)) {
    const val = v === null || v === undefined ? "" : String(v);
    out = out.split(`{{${k}}}`).join(val).split(`{${k}}`).join(val);
  }
  return out;
}

/** Variable names used in a body, in order of first use and without duplicates. */
export function templateVariables(body: string | null | undefined): string[] {
  const out: string[] = [];
  for (const m of (body ?? "").matchAll(/\{\{?([a-z_][a-z0-9_]*)\}?\}/gi)) {
    const name = m[1];
    if (!out.includes(name)) out.push(name);
  }
  return out;
}

/** Names the body uses that the account does not provide, so the editor can warn before saving. */
export function unknownVariables(body: string | null | undefined, known: string[]): string[] {
  return templateVariables(body).filter((v) => !known.includes(v));
}

/** Insert "{name}" at the caret of a textarea value and return the new text with where the caret should go. */
export function insertVariable(text: string, caret: number, name: string): { text: string; caret: number } {
  const at = Math.max(0, Math.min(caret, text.length));
  const token = `{${name}}`;
  return { text: text.slice(0, at) + token + text.slice(at), caret: at + token.length };
}

/** Sample values for the preview on the Manual Send and Templates tabs. */
export const SAMPLE_VARIABLES: Record<string, string> = {
  customer_name: "Ahmed Khan", order_number: "#1042", order_total: "2,450", order_items: "2x Chicken Karahi, 4x Naan", discount: "0", service_charge: "0", loyalty_points: "120",
  previous_balance: "5,000", new_balance: "7,450", business_name: "Your business", khata_no: "K-0017", due_amount: "7,450", link: "https://example.com/bill", code: "VOU-1234", value: "Rs 500", min_spend: "1,000", expires_on: "31 Dec 2026",
};

export function messageStatusVariant(status: string | null | undefined): BadgeVariant {
  switch (status) {
    case "sent": case "delivered": case "read": return "success";
    case "queued": case "pending": return "info";
    case "failed": case "error": return "danger";
    case "skipped": case "logged": return "warning";
    default: return "neutral";
  }
}

/** Statuses a stored message can have, for the Send Logs filter. "logged" was stored only: no phone was linked. */
export const MESSAGE_STATUSES: { value: string; label: string }[] = [
  { value: "queued", label: "Waiting to send" }, { value: "sent", label: "Sent" }, { value: "delivered", label: "Delivered" }, { value: "read", label: "Read" },
  { value: "failed", label: "Failed" }, { value: "logged", label: "Not sent (no phone linked)" },
];
/** The word a status is shown with in a list. */
export function messageStatusLabel(status: string | null | undefined): string {
  return status === "queued" ? "waiting" : status === "logged" ? "not sent" : status ?? "-";
}

/** True when every variable in the body is one of the names given: the template can be sent without "{code}" left in it. */
export function templateFits(body: string | null | undefined, fillable: string[]): boolean {
  return unknownVariables(body, fillable).length === 0;
}

/** The templates a send screen offers: meant for customers, and fillable from the names that screen has. One row for
 *  each name, the one the server sends: the business's own text when it has overridden a shared template, else
 *  EasAlpha's English one. With both rows offered under one name the screen previewed, and judged what the template
 *  needs, from EasAlpha's text while the customer got the business's. */
export function sendableTemplates<T extends { name?: string; body: string; shared?: boolean; language?: string; for_customers?: boolean }>(templates: T[] | undefined, fillable: string[] | undefined): T[] {
  const rank = (t: T) => (t.shared === false ? 0 : t.language === "en" || !t.language ? 1 : 2);
  const sent = new Map<string, T>();
  const unnamed: T[] = [];
  for (const t of templates ?? []) {
    if (t.name === undefined) unnamed.push(t);
    else if (!sent.has(t.name) || rank(t) < rank(sent.get(t.name)!)) sent.set(t.name, t);
  }
  const mine = [...sent.values(), ...unnamed].filter((t) => t.for_customers !== false);
  return fillable ? mine.filter((t) => templateFits(t.body, fillable)) : mine;
}

// ---- WhatsApp phone link (a phone linked by QR code) ----
export type PhoneLinkKind = "connected" | "scan" | "opening" | "reconnecting" | "stopped" | "unavailable" | "none";
type PhoneLink = Pick<WhatsappConnection, "status" | "linked" | "last_error" | "gateway_configured">;

/** What the connection card shows. A linked phone that lost its connection reads "Reconnecting", not "Not connected":
 *  the server opens it again by itself and messages wait meanwhile. */
export function phoneLinkState(c: PhoneLink): { kind: PhoneLinkKind; label: string; tone: BadgeVariant } {
  if (c.status === "connected") return { kind: "connected", label: "Connected", tone: "success" };
  if (c.status === "qr") return { kind: "scan", label: "Waiting for scan", tone: "info" };
  if (c.status === "connecting") return c.linked && c.last_error ? { kind: "reconnecting", label: "Reconnecting", tone: "warning" } : { kind: "opening", label: "Connecting", tone: "info" };
  if (c.status === "unavailable") return { kind: "unavailable", label: "Unavailable", tone: "danger" };
  return c.linked ? { kind: "stopped", label: "Linked, not connected", tone: "danger" } : { kind: "none", label: "Not connected", tone: "neutral" };
}

/** How often the card asks again, in milliseconds, or false when nothing changes by itself. */
export function phoneLinkPoll(c: PhoneLink | undefined): number | false {
  if (!c) return false;
  switch (phoneLinkState(c).kind) {
    case "scan": case "opening": case "reconnecting": return 3000;
    case "connected": return 30000;
    case "unavailable": return c.gateway_configured ? 10000 : false;
    default: return false;
  }
}

// ---- Website Config ----
export type WebsiteFieldType = "switch" | "number" | "money" | "text" | "textarea" | "color" | "list" | "image" | "url" | "email" | "phone" | "select" | "time" | "choices";

// ARFAPOS Website Config (24 Dec 2026): the left menu in the spec's four groups, and the spec's own field names.
export const WEBSITE_GROUPS: { key: string; label: string; sections: string[] }[] = [
  { key: "storefront", label: "Storefront", sections: ["identity", "theme", "pages", "menu_slider", "documents", "footer"] },
  { key: "business", label: "Business", sections: ["availability", "signups", "location", "branches", "delivery", "pricing"] },
  { key: "reach", label: "Reach", sections: ["contact", "social", "whatsapp", "instagram", "seo"] },
  { key: "advanced", label: "Advanced", sections: ["mobile_app", "system"] },
];
/** Labels the spec writes that the key name alone would not give. "section.key" wins over "key". */
export const WEBSITE_FIELD_LABELS: Record<string, string> = {
  "theme.style": "Theme", "pages.landing_page": "Landing Page", "pages.hero_background_key": "Hero Background Image", "pages.scrolling_band": "Scrolling band",
  "footer.logo_shape": "Logo Container Shape", "footer.background_color": "Background Color", "footer.footer_width": "Footer Width",
  "availability.web_order_start": "Web Order Numbers Start At", "availability.hours_per_day": "Different hours per day", "availability.online_ordering": "Online ordering",
  "signups.require_approval": "Approve new registrations", "signups.forgot_password": "Forgot password", "signups.guest_orders": "Guest orders", "signups.customer_details": "Customer details",
  "delivery.eta_minutes": "Estimated Delivery Time (minutes)", "delivery.pickup_eta_minutes": "Estimated Pickup Time (minutes)", "delivery.delivery_charge_minor": "Delivery Charge", "delivery.free_above_minor": "Free Delivery Above",
  "pricing.tax_percent": "Tax Percentage", "pricing.delivery_fee_minor": "Delivery Fee", "pricing.min_order_minor": "Minimum Order Amount",
  "contact.phone": "Support Phone", "contact.email": "Support Email", "contact.whatsapp": "WhatsApp Number",
  "whatsapp.number": "Chat Number", "whatsapp.button_label": "Button Label", "whatsapp.greeting": "First Message", "whatsapp.position": "Where It Sits",
  "instagram.reels": "Reels strip", "seo.title": "Meta Title", "seo.description": "Meta Description",
  "mobile_app.app_look": "App look", "mobile_app.maintenance": "Maintenance Mode", "mobile_app.push_notifications": "Push notifications", "mobile_app.category_screen": "Category screen", "mobile_app.banner_key": "Banner picture",
  "system.maintenance": "Maintenance Mode", "location.lat": "Latitude", "location.lng": "Longitude", "menu_slider.items": "Image links (one per line)",
};
/** Fixed choices: a select for one value, checkboxes (type "choices") for a list. */
export const WEBSITE_OPTIONS: Record<string, { value: string; label: string }[]> = {
  "theme.style": [{ value: "classic", label: "Classic" }, { value: "modern", label: "Modern" }],
  "pages.landing_page": [{ value: "home", label: "Home" }, { value: "menu", label: "Menu" }],
  "footer.logo_shape": [{ value: "circle", label: "Circle" }, { value: "rounded", label: "Rounded square" }, { value: "square", label: "Square" }],
  "footer.footer_width": [{ value: "full", label: "Full width" }, { value: "contained", label: "Contained" }],
  "availability.store_status": [{ value: "open", label: "Open" }, { value: "busy", label: "Busy" }, { value: "closed", label: "Closed" }],
  "availability.order_types": [{ value: "dine_in", label: "Dine-in" }, { value: "takeaway", label: "Takeaway" }, { value: "delivery", label: "Delivery" }],
  "availability.payment_methods": [{ value: "cash", label: "Cash on delivery" }, { value: "card", label: "Card" }, { value: "online", label: "Online payment" }],
  "signups.customer_details": [{ value: "name", label: "Name" }, { value: "phone", label: "Phone" }, { value: "email", label: "Email" }, { value: "address", label: "Address" }],
  "whatsapp.position": [{ value: "bottom_right", label: "Bottom right" }, { value: "bottom_left", label: "Bottom left" }],
  "mobile_app.app_look": [{ value: "light", label: "Light" }, { value: "dark", label: "Dark" }, { value: "system", label: "Follow the phone" }],
  "mobile_app.category_screen": [{ value: "grid", label: "Grid" }, { value: "list", label: "List" }],
};
/** Spec fields the storefront does not read yet. They are saved and shown with a hint so nobody waits for an effect. */
export const WEBSITE_STORED_ONLY = new Set([
  "theme.style", "pages.landing_page", "pages.hero_heading", "pages.hero_subtitle", "pages.hero_background_key", "pages.highlights", "pages.scrolling_band",
  "menu_slider.image_1_key", "menu_slider.image_2_key", "menu_slider.image_3_key", "menu_slider.image_4_key", "menu_slider.image_5_key",
  "footer.logo_shape", "footer.background_color", "footer.footer_width",
  "availability.order_types", "availability.payment_methods", "availability.store_status", "availability.web_order_start", "availability.opening_time", "availability.closing_time", "availability.timezone", "availability.hours_per_day",
  "signups.forgot_password", "signups.guest_orders", "signups.customer_details", "location.city", "location.state", "location.country", "location.postal_code",
  "delivery.pickup_eta_minutes", "delivery.delivery_charge_minor", "pricing.order_type_prices", "pricing.currency_code", "pricing.currency_symbol", "pricing.tax_percent", "pricing.delivery_fee_minor", "pricing.min_order_minor",
  "social.twitter", "whatsapp.position", "instagram.reels", "instagram.heading", "instagram.subheading",
  "mobile_app.app_look", "mobile_app.maintenance", "mobile_app.announcement", "mobile_app.push_notifications", "mobile_app.category_screen", "mobile_app.banner_key",
]);
export const WEBSITE_STORED_ONLY_HINT = "Stored; the website does not use this yet";
/** Order of the keys on a section screen: the spec's fields first, in the spec's order, then EasAlpha's extras. */
export const WEBSITE_KEY_ORDER: Record<string, string[]> = {
  pages: ["landing_page", "hero_heading", "hero_subtitle", "hero_background_key", "highlights", "scrolling_band"],
  menu_slider: ["image_1_key", "image_2_key", "image_3_key", "image_4_key", "image_5_key"],
  footer: ["logo_shape", "background_color", "footer_width"],
  availability: ["order_types", "payment_methods", "store_status", "web_order_start", "opening_time", "closing_time", "timezone", "hours_per_day"],
  signups: ["require_approval", "forgot_password", "guest_orders", "customer_details"],
  location: ["address", "city", "state", "country", "postal_code", "lat", "lng"],
  delivery: ["eta_minutes", "pickup_eta_minutes", "delivery_charge_minor", "free_above_minor"],
  pricing: ["currency_code", "currency_symbol", "tax_percent", "delivery_fee_minor", "min_order_minor"],
  contact: ["phone", "email", "whatsapp"], social: ["facebook", "instagram", "twitter", "tiktok"], whatsapp: ["number", "button_label", "greeting", "position"],
  instagram: ["reels", "heading", "handle", "subheading"], seo: ["title", "description"],
  mobile_app: ["app_look", "maintenance", "announcement", "push_notifications", "category_screen", "banner_key"], system: ["maintenance"],
};
export function orderedWebsiteKeys(section: string, keys: string[]): string[] {
  const first = (WEBSITE_KEY_ORDER[section] ?? []).filter((k) => keys.includes(k));
  return [...first, ...keys.filter((k) => !first.includes(k))];
}

export const WEBSITE_SECTION_LABELS: Record<string, string> = {
  identity: "Store Identity", theme: "Theme", pages: "Pages", menu_slider: "Menu Slider", documents: "Documents", footer: "Footer", availability: "Availability", signups: "Customer Sign-ups",
  location: "Location", branches: "Branches", delivery: "Delivery", pricing: "Pricing", contact: "Contact", social: "Social Media", whatsapp: "WhatsApp", instagram: "Instagram",
  seo: "SEO", mobile_app: "Mobile App", system: "System",
};
export function websiteSectionLabel(section: string): string {
  return WEBSITE_SECTION_LABELS[section] ?? section.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

const LONG_TEXT_KEYS = new Set(["description", "greeting", "closed_message", "text", "terms", "privacy", "refund"]);
const NUMBER_KEYS = new Set(["lat", "lng", "eta_minutes", "pickup_eta_minutes", "web_order_start", "tax_percent"]);
const TEXTAREA_KEYS = new Set(["hero_subtitle", "announcement", "scrolling_band"]);
const SOCIAL_SECTIONS = new Set(["social"]);

/** Which control a section key gets. Decided from the key name first (so null defaults still get the right control), then from the value. */
export function websiteFieldType(section: string, key: string, value: unknown): WebsiteFieldType {
  const options = WEBSITE_OPTIONS[`${section}.${key}`];
  if (options) return Array.isArray(value) ? "choices" : "select";
  if (key === "theme_color" || key.endsWith("_color")) return "color";
  if (key.endsWith("_time")) return "time";
  if (key.endsWith("_minor")) return "money";
  if (key.endsWith("_key")) return "image";
  if (key.endsWith("_url") || key === "map_link" || SOCIAL_SECTIONS.has(section)) return "url";
  if (key === "email") return "email";
  if (key === "phone" || key === "number" || key === "whatsapp") return "phone";
  if (NUMBER_KEYS.has(key)) return "number";
  if (LONG_TEXT_KEYS.has(key) || TEXTAREA_KEYS.has(key)) return "textarea";
  if (typeof value === "boolean") return "switch";
  if (Array.isArray(value)) return "list";
  if (typeof value === "number") return "number";
  return "text";
}

/** "theme_color" -> "Theme colour", "free_above_minor" -> "Free above", "android_url" -> "Android URL". */
export function websiteFieldLabel(key: string, section?: string): string {
  const given = (section && WEBSITE_FIELD_LABELS[`${section}.${key}`]) || WEBSITE_FIELD_LABELS[key];
  if (given) return given;
  const words = key.replace(/_minor$/, "").replace(/_key$/, "").split("_").map((w) => (w === "url" || w === "seo" || w === "id" ? w.toUpperCase() : w));
  const label = words.join(" ");
  return label.charAt(0).toUpperCase() + label.slice(1).replace(/\bcolor\b/, "colour");
}

/** Lists are edited one item per line. Objects (footer links) round-trip as JSON lines. */
export function listToText(value: unknown): string {
  if (!Array.isArray(value)) return "";
  return value.map((v) => (typeof v === "string" ? v : JSON.stringify(v))).join("\n");
}
export function textToList(text: string): unknown[] {
  return text.split("\n").map((s) => s.trim()).filter(Boolean).map((s) => {
    if (s.startsWith("{") || s.startsWith("[")) { try { return JSON.parse(s); } catch { return s; } }
    return s;
  });
}

/** The slug the storefront URL uses: lowercase, hyphens, nothing else (mirrors the API's validation). */
export function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** Hex colour contrast: white text on dark themes, near-black on light ones. */
export function readableOn(hex: string | null | undefined): string {
  const m = /^#?([0-9a-f]{6})$/i.exec((hex ?? "").trim());
  if (!m) return "#ffffff";
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.6 ? "#191c23" : "#ffffff";
}
