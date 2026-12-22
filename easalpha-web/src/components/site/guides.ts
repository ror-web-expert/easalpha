/** The long-form landing pages under /<slug>: listed in the footer, linked from the homepage and the /guides hub, in the
 *  sitemap, given the public header policy (next.config.ts), and cross-linked from each other. Each page's own copy lives
 *  in src/app/<slug>/page.tsx.
 *  kind: "topic" answers a buying question (tax, offline, kitchen, stock); "type" is one kind of food business; "feature"
 *  is one area of the product; "local" is for buyers in Pakistan (cities, prices, the market); "compare" weighs EasAlpha
 *  against other systems or helps plan the purchase. Each kind needs at least four pages for the Related rotation.
 *  updated is the date the page's copy last changed, used as the sitemap's lastModified. */
export type GuideKind = "topic" | "type" | "feature" | "local" | "compare";
export interface Guide { slug: string; title: string; short: string; nav: string; kind: GuideKind; updated: string }

export const GUIDE_KINDS: { kind: GuideKind; title: string; text: string; cta: string }[] = [
  { kind: "topic", title: "Buying questions", text: "The things that decide a POS purchase: tax filing, power cuts, the kitchen and stock.", cta: "Read the guide" },
  { kind: "type", title: "By kind of restaurant", text: "How the same account is set up for each way of serving food.", cta: "See how it works" },
  { kind: "feature", title: "By feature", text: "One area of the product at a time, from QR tables to payroll.", cta: "See the feature" },
  { kind: "local", title: "For restaurants in Pakistan", text: "Prices in rupees, the market, and the tax rules of each city.", cta: "Read the page" },
  { kind: "compare", title: "Compare and plan", text: "EasAlpha beside other systems, and the numbers to work out before you buy.", cta: "Read the comparison" },
];

const D1 = "2026-10-17";
const D2 = "2026-12-05";
const D3 = "2026-12-06";
const D4 = "2026-12-22";

export const GUIDES: Guide[] = [
  { kind: "topic", updated: D1, slug: "restaurant-pos-pakistan", nav: "Restaurant POS in Pakistan", title: "Restaurant POS for Pakistan", short: "FBR and PRA invoices, JazzCash and EasyPaisa, Urdu receipts, khata and a till that runs through load-shedding." },
  { kind: "topic", updated: D1, slug: "fbr-pos-integration", nav: "FBR and PRA e-invoicing", title: "FBR POS integration", short: "Fiscal invoice numbers and QR codes on every receipt, queued when the internet is down, for FBR, PRA, SRB, KPRA and BRA." },
  { kind: "topic", updated: D4, slug: "offline-pos-system", nav: "Offline POS system", title: "Offline POS system", short: "What the till does with no internet, how the queue syncs in order, and what Needs Attention catches." },
  { kind: "topic", updated: D1, slug: "kitchen-display-system", nav: "Kitchen display system", title: "Kitchen display system", short: "Tickets per station with timers, bump and alerts, plus the token screen guests watch." },
  { kind: "topic", updated: D1, slug: "restaurant-inventory-software", nav: "Restaurant inventory software", title: "Restaurant inventory software", short: "Recipes that deduct stock on completion, actual vs theoretical, COGS and demand buckets that say what to order." },
  { kind: "topic", updated: D4, slug: "kitchen-order-ticket-system", nav: "Kitchen order tickets (KOT)", title: "Kitchen order ticket system", short: "One KOT per station the moment an order is placed, printed or on a screen, with changed and cancelled tickets, timers and the token that follows." },
  { kind: "topic", updated: D4, slug: "restaurant-epos-system", nav: "Restaurant EPOS (UK)", title: "Restaurant EPOS system", short: "An EPOS till for UK cafes, coffee shops, pizza shops and restaurants that runs on your own PC, takes VAT your way and keeps selling offline." },

  { kind: "type", updated: D4, slug: "cafe-pos-system", nav: "Cafe and coffee shop POS", title: "Cafe POS system", short: "Fast counter service with sizes and add-ons, loyalty and vouchers, QR table ordering and a till that never waits for the internet." },
  { kind: "type", updated: D2, slug: "fast-food-pos-system", nav: "Fast food POS", title: "Fast food POS system", short: "Deals with choices, a token screen, kitchen stations with timers, riders and Foodpanda orders on one till." },
  { kind: "type", updated: D2, slug: "bakery-pos-system", nav: "Bakery POS", title: "Bakery POS system", short: "Barcodes and scale labels by weight or price, label printing, production batches, expiry dates and waste you can count." },
  { kind: "type", updated: D2, slug: "canteen-management-system", nav: "Canteen management system", title: "Canteen management system", short: "Fingerprint kiosks, one meal per worker per session, company subsidy and meals deducted from payroll." },
  { kind: "type", updated: D3, slug: "pizza-pos-system", nav: "Pizza shop POS", title: "Pizza POS system", short: "Sizes, crusts and toppings priced in one sheet, deals with choices, delivery zones and riders, and dough and cheese costed per pie." },
  { kind: "type", updated: D3, slug: "fine-dining-pos-system", nav: "Fine dining and full-service POS", title: "Fine dining POS system", short: "Tables and floors, waiters on tablets, service charge, part payments, reservations with deposits and a calm kitchen pass." },
  { kind: "type", updated: D3, slug: "cloud-kitchen-pos", nav: "Cloud kitchen POS", title: "Cloud kitchen POS", short: "Delivery-first: your own ordering site, Foodpanda in the same queue, riders, packaging per order and food cost per dish." },
  { kind: "type", updated: D3, slug: "bbq-restaurant-pos", nav: "BBQ and desi restaurant POS", title: "BBQ and desi restaurant POS", short: "Karahi by the kilo, tikka by the plate, family hall tables, big takeaway orders and riders on one till." },
  { kind: "type", updated: D3, slug: "juice-shop-pos", nav: "Juice and ice cream shop POS", title: "Juice and ice cream shop POS", short: "Sizes and add-ons in two taps, token numbers, fruit costed per glass and a quick close at the end of a long day." },
  { kind: "type", updated: D4, slug: "ice-cream-shop-pos", nav: "Ice cream shop POS", title: "Ice cream shop POS system", short: "Scoops, cones and toppings in a few taps, tubs by weight or barcode, freezer stock costed per scoop, melt and waste recorded, and a summer rush that closes in minutes." },
  { kind: "type", updated: D4, slug: "food-truck-pos", nav: "Food truck POS", title: "Food truck POS", short: "A till on a laptop or tablet that sells with no internet all day, prints on a USB printer, numbers tokens at the window and syncs when the truck is back on Wi-Fi." },

  { kind: "feature", updated: D3, slug: "qr-menu-ordering", nav: "QR menu and table ordering", title: "QR menu ordering", short: "A QR card per table: guests order, call the waiter and ask for the bill; the cashier accepts and the kitchen sees it." },
  { kind: "feature", updated: D3, slug: "restaurant-delivery-software", nav: "Delivery and rider management", title: "Restaurant delivery software", short: "Delivery zones and charges, a rider app with status steps, cash per rider and the float settled at shift end." },
  { kind: "feature", updated: D3, slug: "customer-khata-app", nav: "Customer khata", title: "Customer khata for restaurants", short: "Orders on account, credit limits, payments received, aging and an automatic WhatsApp balance message." },
  { kind: "feature", updated: D3, slug: "whatsapp-receipts", nav: "WhatsApp receipts", title: "WhatsApp receipts and alerts", short: "Receipts, khata balances, statements and alerts on WhatsApp from the restaurant's own number, linked by scanning a QR code." },
  { kind: "feature", updated: D3, slug: "restaurant-accounting-software", nav: "Restaurant accounting", title: "Restaurant accounting software", short: "Double-entry books fed by the till: chart of accounts, journal vouchers, trial balance, balance sheet and profit and loss." },
  { kind: "feature", updated: D4, slug: "restaurant-payroll-software", nav: "Attendance and payroll", title: "Restaurant payroll software", short: "Fingerprint attendance, salary components, advances, absence deductions and tips shared to staff in the monthly run." },
  { kind: "feature", updated: D3, slug: "multi-branch-restaurant-pos", nav: "Multi-branch POS", title: "Multi-branch restaurant POS", short: "Up to 20 branches in one account: staff limited to their branches, stock per branch, reports side by side and alerts on your phone." },
  { kind: "feature", updated: D3, slug: "table-management-system", nav: "Tables and reservations", title: "Table management system", short: "Floors and tables with QR cards, running bills, call-waiter requests, service charge and reservations with deposits and reminders." },

  { kind: "local", updated: D3, slug: "pos-software-price-pakistan", nav: "POS software price in Pakistan", title: "POS software price in Pakistan", short: "What a restaurant POS costs in rupees: monthly plans, setup, hardware, FBR integration and the fees to ask about." },
  { kind: "local", updated: D3, slug: "best-restaurant-pos-pakistan", nav: "Best restaurant POS in Pakistan", title: "Best restaurant POS in Pakistan", short: "How the main restaurant POS systems sold in Pakistan compare on offline selling, FBR and PRA, price and support." },
  { kind: "local", updated: D3, slug: "restaurant-pos-lahore", nav: "Restaurant POS in Lahore", title: "Restaurant POS in Lahore", short: "PRA invoices, cash and card tax rates, food street rushes and load-shedding: a POS set up for Lahore." },
  { kind: "local", updated: D3, slug: "restaurant-pos-karachi", nav: "Restaurant POS in Karachi", title: "Restaurant POS in Karachi", short: "SRB sales tax on services, delivery-heavy trade, late nights and power cuts: a POS set up for Karachi." },
  { kind: "local", updated: D3, slug: "restaurant-pos-islamabad", nav: "Restaurant POS in Islamabad", title: "Restaurant POS in Islamabad", short: "Islamabad's sales tax on services, Rawalpindi branches under PRA, cafes and fine dining: a POS for the twin cities." },
  { kind: "local", updated: D3, slug: "restaurant-pos-peshawar", nav: "Restaurant POS in Peshawar", title: "Restaurant POS in Peshawar", short: "KPRA sales tax, big family orders, BBQ by the kilo and a till that keeps going through outages: a POS for Peshawar." },
  { kind: "local", updated: D4, slug: "restaurant-pos-faisalabad", nav: "Restaurant POS in Faisalabad", title: "Restaurant POS in Faisalabad", short: "PRA invoices, factory-shift meal times, worker canteens and khata for the mills: a POS set up for Faisalabad." },
  { kind: "local", updated: D4, slug: "restaurant-pos-rawalpindi", nav: "Restaurant POS in Rawalpindi", title: "Restaurant POS in Rawalpindi", short: "PRA invoices beside an Islamabad branch on FBR, Saddar and Murree Road counters, big takeaway trade and outages: a POS for Rawalpindi." },
  { kind: "local", updated: D4, slug: "restaurant-pos-multan", nav: "Restaurant POS in Multan", title: "Restaurant POS in Multan", short: "PRA invoices, sweets and sohan halwa sold by weight and barcode, the summer heat on stock, and long Ramzan nights: a POS for Multan." },
  { kind: "local", updated: D4, slug: "restaurant-pos-gujranwala", nav: "Restaurant POS in Gujranwala", title: "Restaurant POS in Gujranwala", short: "PRA invoices, BBQ and chirray by the plate, family halls, big takeaway orders and delivery across GT Road: a POS for Gujranwala." },
  { kind: "local", updated: D4, slug: "restaurant-pos-sialkot", nav: "Restaurant POS in Sialkot", title: "Restaurant POS in Sialkot", short: "PRA invoices, factory canteens and staff meals, khata for the export houses and a till that works through outages: a POS for Sialkot." },
  { kind: "local", updated: D4, slug: "restaurant-pos-hyderabad", nav: "Restaurant POS in Hyderabad", title: "Restaurant POS in Hyderabad", short: "SRB invoices with card and cash rates, bakeries and sweet shops by weight, delivery and long nights: a POS for Hyderabad, Sindh." },

  { kind: "compare", updated: D3, slug: "toast-alternative", nav: "Toast alternative", title: "Toast alternative", short: "Where EasAlpha and Toast differ: offline selling, hardware lock-in, payment processing, contracts and price outside the US." },
  { kind: "compare", updated: D3, slug: "square-for-restaurants-alternative", nav: "Square for Restaurants alternative", title: "Square for Restaurants alternative", short: "EasAlpha beside Square for Restaurants: inventory with recipes, accounts, payroll, offline mode and where each fits." },
  { kind: "compare", updated: D3, slug: "loyverse-alternative", nav: "Loyverse alternative", title: "Loyverse alternative", short: "When a free POS stops being enough: recipes, kitchen stations, khata, tax invoices and accounts beside Loyverse." },
  { kind: "compare", updated: D4, slug: "foodics-alternative", nav: "Foodics alternative", title: "Foodics alternative", short: "EasAlpha beside Foodics: countries, published prices, hardware, payments, offline selling and the back office, with sources." },
  { kind: "compare", updated: D4, slug: "odoo-pos-alternative", nav: "Odoo POS alternative", title: "Odoo POS alternative", short: "EasAlpha beside Odoo Point of Sale: per-user pricing, implementation, hardware, offline mode and what a restaurant gets on day one, with sources." },
  { kind: "compare", updated: D4, slug: "petpooja-alternative", nav: "Petpooja alternative", title: "Petpooja alternative", short: "EasAlpha beside Petpooja: countries, offline selling, hardware, pricing and the back office, with sources, for restaurants outside India and in it." },
  { kind: "compare", updated: D4, slug: "restaurant-food-cost-formula", nav: "Food cost formula", title: "Restaurant food cost formula", short: "How to work out food cost percent per dish and for the month, with worked examples in rupees and dollars." },
  { kind: "compare", updated: D4, slug: "food-cost-calculator", nav: "Food cost calculator", title: "Food cost calculator", short: "A free calculator: ingredient costs, servings, menu price and target percent in; cost per serving, food cost percent and a suggested price out. No sign-up." },
  { kind: "compare", updated: D3, slug: "how-to-choose-a-restaurant-pos", nav: "How to choose a restaurant POS", title: "How to choose a restaurant POS", short: "A checklist of 25 questions to ask any POS vendor before you sign, from offline mode to data export." },
];

export const TOPIC_GUIDES = GUIDES.filter((g) => g.kind === "topic");
export const TYPE_GUIDES = GUIDES.filter((g) => g.kind === "type");
export const guidesOfKind = (kind: GuideKind) => GUIDES.filter((g) => g.kind === kind);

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
