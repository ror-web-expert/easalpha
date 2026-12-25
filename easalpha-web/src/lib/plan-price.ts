import type { BillingInvoice, BillingPlan } from "@/lib/types";
import { formatMoney } from "@/lib/money";

export type BillingCurrency = "PKR" | "USD";

/** Each till beyond what the plan includes, a month: Rs 1,000 in Pakistan, $9 elsewhere, as Billing::Issuer charges. */
export const EXTRA_TILL_MINOR: Record<BillingCurrency, number> = { PKR: 1_000_00, USD: 9_00 };

/** Billing::Issuer invoices a Pakistani business in rupees and every other business in dollars. */
export function billingCurrency(country: string | null | undefined): BillingCurrency {
  return (country ?? "PK").toUpperCase() === "PK" ? "PKR" : "USD";
}

/** Tills the plan includes: null when the plan has no till limit (Business since 17 Oct 2026), 1 when it says nothing. */
export function includedTills(plan: Pick<BillingPlan, "limits">): number | null {
  const limits = (plan.limits ?? {}) as Record<string, number | null | undefined>;
  if (!("tills" in limits)) return 1;
  return limits.tills ?? null;
}

/** The yearly cycle as Billing::Issuer charges it: ten monthly prices for twelve months. The Plan dialog said it the
 *  other way round, "ten months for the price of twelve" (S12). */
export const YEARLY_TERMS = "Yearly: twelve months for the price of ten";

/** The plan's monthly price in the currency the business is billed in (a business abroad was shown rupees). */
export function planMonthlyMinor(plan: Pick<BillingPlan, "price_pkr_minor" | "price_usd_minor">, currency: BillingCurrency): number {
  return currency === "USD" ? plan.price_usd_minor ?? 0 : plan.price_pkr_minor;
}

/** A plan limit as people read it: "WhatsApp messages a month", not "Whatsapp Utility Messages" (S13). */
const LIMIT_LABELS: Record<string, string> = { tills: "Tills", staff: "Staff", branches: "Branches", whatsapp_utility_messages: "WhatsApp messages a month" };
export function planLimitLabel(key: string): string {
  return LIMIT_LABELS[key] ?? key.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}

/** The invoice amount the API will issue: the plan price plus each extra till, times ten for a yearly cycle, in the
 *  business's billing currency. The admin Plan page multiplied the whole plan price by the till count before, so
 *  Business with 5 tills read Rs 44,995. */
export function planEstimate(plan: Pick<BillingPlan, "limits" | "price_pkr_minor" | "price_usd_minor">, cycle: "monthly" | "yearly", tills: number, currency: BillingCurrency = "PKR"): number {
  const included = includedTills(plan);
  const extra = included === null ? 0 : Math.max(0, Math.floor(tills) - included);
  const base = currency === "USD" ? plan.price_usd_minor ?? 0 : plan.price_pkr_minor;
  const monthly = base + extra * EXTRA_TILL_MINOR[currency];
  return cycle === "yearly" ? monthly * 10 : monthly;
}

/** The price before the discount in the billing currency, or null when the plan has none or it is not above the price. */
export function planListMonthlyMinor(plan: Pick<BillingPlan, "price_pkr_minor" | "price_usd_minor" | "list_price_pkr_minor" | "list_price_usd_minor">, currency: BillingCurrency): number | null {
  const list = currency === "USD" ? plan.list_price_usd_minor : plan.list_price_pkr_minor;
  return list && list > planMonthlyMinor(plan, currency) ? list : null;
}

/** "27% off" for a list price and the price charged; whole percent. */
export function discountPercent(listMinor: number, priceMinor: number): number {
  return Math.round((1 - priceMinor / listMinor) * 100);
}

/** What invoices come to, each in its own currency: "Rs 3,649", or "Rs 3,649 + $39.00" when a business has invoices in
 *  both (it moved abroad). The Plan page summed every open invoice as rupees, so $28.47 read Rs 39 (L2, 7 Nov 2026). */
export function invoicesTotalLabel(invoices: Pick<BillingInvoice, "amount_minor" | "currency">[]): string {
  const totals = new Map<string, number>();
  for (const i of invoices) {
    const currency = i.currency || "PKR";
    totals.set(currency, (totals.get(currency) ?? 0) + i.amount_minor);
  }
  return [...totals].map(([currency, minor]) => formatMoney(minor, currency)).join(" + ");
}
