/** The long-form landing pages under /<slug>: listed in the footer, linked from the homepage and the /guides hub, in the
 *  sitemap, and cross-linked from each other. Each page's own copy lives in src/app/<slug>/page.tsx.
 *  kind "topic" answers a buying question (tax, offline, kitchen, stock); kind "type" is one kind of food business.
 *  updated is the date the page's copy last changed, used as the sitemap's lastModified. */
export type GuideKind = "topic" | "type";
export interface Guide { slug: string; title: string; short: string; nav: string; kind: GuideKind; updated: string }

export const GUIDES: Guide[] = [
  { kind: "topic", updated: "2026-10-17", slug: "restaurant-pos-pakistan", nav: "Restaurant POS in Pakistan", title: "Restaurant POS for Pakistan", short: "FBR and PRA invoices, JazzCash and EasyPaisa, Urdu receipts, khata and a till that runs through load-shedding." },
  { kind: "topic", updated: "2026-10-17", slug: "fbr-pos-integration", nav: "FBR and PRA e-invoicing", title: "FBR POS integration", short: "Fiscal invoice numbers and QR codes on every receipt, queued when the internet is down, for FBR, PRA, SRB, KPRA and BRA." },
  { kind: "topic", updated: "2026-10-17", slug: "offline-pos-system", nav: "Offline POS system", title: "Offline POS system", short: "What the till does with no internet, how the queue syncs in order, and what Needs Attention catches." },
  { kind: "topic", updated: "2026-10-17", slug: "kitchen-display-system", nav: "Kitchen display system", title: "Kitchen display system", short: "Tickets per station with timers, bump and alerts, plus the token screen guests watch." },
  { kind: "topic", updated: "2026-10-17", slug: "restaurant-inventory-software", nav: "Restaurant inventory software", title: "Restaurant inventory software", short: "Recipes that deduct stock on completion, actual vs theoretical, COGS and demand buckets that say what to order." },
  { kind: "type", updated: "2026-12-05", slug: "cafe-pos-system", nav: "Cafe and coffee shop POS", title: "Cafe POS system", short: "Fast counter service with sizes and add-ons, loyalty and vouchers, QR table ordering and a till that never waits for the internet." },
  { kind: "type", updated: "2026-12-05", slug: "fast-food-pos-system", nav: "Fast food POS", title: "Fast food POS system", short: "Deals with choices, a token screen, kitchen stations with timers, riders and Foodpanda orders on one till." },
  { kind: "type", updated: "2026-12-05", slug: "bakery-pos-system", nav: "Bakery POS", title: "Bakery POS system", short: "Barcodes and scale labels by weight or price, label printing, production batches, expiry dates and waste you can count." },
  { kind: "type", updated: "2026-12-05", slug: "canteen-management-system", nav: "Canteen management system", title: "Canteen management system", short: "Fingerprint kiosks, one meal per worker per session, company subsidy and meals deducted from payroll." },
];

export const TOPIC_GUIDES = GUIDES.filter((g) => g.kind === "topic");
export const TYPE_GUIDES = GUIDES.filter((g) => g.kind === "type");

export function guideBySlug(slug: string): Guide | undefined {
  return GUIDES.find((g) => g.slug === slug);
}

/** The guides of the same kind that follow this one in the list, wrapping round, for a Related section at the foot of a
 *  page. Rotating rather than always taking the first three means every guide is linked from three others of its kind. */
export function otherGuides(slug: string, limit = 3): Guide[] {
  const self = guideBySlug(slug);
  const list = self ? GUIDES.filter((g) => g.kind === self.kind) : GUIDES;
  const i = list.findIndex((g) => g.slug === slug);
  const rest = i < 0 ? list : [...list.slice(i + 1), ...list.slice(0, i)];
  return rest.filter((g) => g.slug !== slug).slice(0, limit);
}
