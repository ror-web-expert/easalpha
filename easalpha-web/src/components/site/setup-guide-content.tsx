import Image from "next/image";
import Link from "next/link";
import { SHOTS_VERSION } from "./shots-version";

// The client setup guide: every configuration screen in first-day order, 3-6 short steps each, one screenshot per
// section. Rendered by /setup-guide (full site page) and /setup-guide/print (bare, for the PDF). Wording follows the
// screens themselves (tmp/setup-guide/raw/labels.json); keep steps imperative and short - clients skim, not read.

export interface GuideSection {
  id: string;
  title: string;
  open: { label: string; href: string }[];
  steps: string[];
  tip?: string;
  img?: string;
  alt?: string;
}

export const SETUP_SECTIONS: GuideSection[] = [
  {
    id: "sign-in", title: "Sign in and see your checklist",
    open: [{ label: "Settings → Setup checklist", href: "/admin/settings/checklist" }],
    steps: [
      "Sign in at easalpha.com/login with the email and password from your welcome message.",
      "Open Settings → Setup checklist. It shows every step below and ticks itself as you finish.",
      "Come back to it any time; the bar shows how much is left.",
    ],
    img: "checklist", alt: "Setup checklist with progress bar",
  },
  {
    id: "store", title: "Store name and phone",
    open: [{ label: "Settings → Store", href: "/admin/settings/store" }],
    steps: [
      "Open Settings → Store.",
      "Fill the store name, phone and address. These print on every receipt.",
      "Press Save.",
    ],
    img: "store", alt: "Store profile screen",
  },
  {
    id: "branding", title: "Logo, colours and receipt",
    open: [{ label: "Settings → Branding", href: "/admin/settings/branding" }],
    steps: [
      "Open Settings → Branding and upload your logo (Replace to change it).",
      "Pick a colour preset for your storefront and apps.",
      "Set the receipt header, footer and paper width (58 or 80 mm) - the preview updates live.",
      "Press Save. Tills pick the logo up on their next sync.",
    ],
    img: "branding", alt: "Branding screen with logo and colour presets",
  },
  {
    id: "hours", title: "Business hours and the business day",
    open: [{ label: "Settings → Business Hours", href: "/admin/settings/business-hours" }],
    steps: [
      "Open Settings → Business Hours.",
      "Set opening hours for each day.",
      "Check the business-day window (06:01 to 02:01 by default). Sales after midnight count to the evening's day, and every daily report follows this window.",
      "Press Save, once per branch.",
    ],
    img: "hours", alt: "Business hours screen",
  },
  {
    id: "modules", title: "Switch on the modules you need",
    open: [{ label: "Settings → Modules", href: "/admin/settings/modules" }],
    steps: [
      "Open Settings → Modules.",
      "Switch on what you use: Inventory, Customer accounts (khata), Canteen, Payroll, Riders.",
      "Leave the rest off - the menu stays short and clean.",
    ],
    tip: "Only the owner can switch modules.",
    img: "modules", alt: "Modules screen with switches",
  },
  {
    id: "menu", title: "Menu: categories and products",
    open: [{ label: "Products → Categories", href: "/admin/products/categories" }, { label: "Products → Product Catalog", href: "/admin/products/catalog" }],
    steps: [
      "Open Products → Categories and add your categories (Burgers, BBQ, Drinks...).",
      "Open Products → Product Catalog and press Add Product: name, category, price, picture, tax.",
      "Add variants (Small / Large) and modifiers on the same form.",
      "In a hurry? While the catalog is empty it offers Load the sample menu, which you can then edit.",
    ],
    img: "catalog", alt: "Product Catalog with products in a grid",
  },
  {
    id: "modifiers", title: "Modifier groups and deals",
    open: [{ label: "Products → Modifier groups", href: "/admin/products/modifier-groups" }, { label: "Products → Deals & Offers", href: "/admin/products/deals" }],
    steps: [
      "Open Products → Modifier groups: make groups like Toppings or Spice level, with each choice's price.",
      "Attach a group to products from the product form.",
      "Open Products → Deals & Offers for bundles (1 burger + 1 drink) at one price.",
    ],
    img: "modifiers", alt: "Modifier groups screen",
  },
  {
    id: "tax", title: "Tax and extra charges",
    open: [{ label: "Products → Tax rates", href: "/admin/products/tax-rates" }, { label: "Settings → Charges & Tax", href: "/admin/settings/charges-tax" }],
    steps: [
      "Open Products → Tax rates and add your rates (for example GST 16%, card 5%).",
      "Pick each product's rate on the product form, or set a default.",
      "Open Settings → Charges & Tax for service charge, delivery charge and how tax shows on the receipt.",
    ],
    img: "charges-tax", alt: "Charges and tax settings",
  },
  {
    id: "payments", title: "Payment methods",
    open: [{ label: "Settings → Payment Methods", href: "/admin/settings/payment-methods" }],
    steps: [
      "Open Settings → Payment Methods.",
      "Press Add on the catalogue methods you take: Cash, Card, JazzCash, EasyPaisa, Bank transfer, Khata (account).",
      "Press New method for anything else. Order them as the till should show them.",
    ],
    img: "payment-methods", alt: "Payment methods with Add from catalogue",
  },
  {
    id: "staff", title: "Staff, roles and PINs",
    open: [{ label: "Staff → Admin Staff", href: "/admin/staff/admin-staff" }, { label: "Staff → Cashiers Management", href: "/admin/staff/cashiers" }, { label: "Staff → Order Takers", href: "/admin/staff/order-takers" }],
    steps: [
      "Open Staff → Admin Staff to add managers: email, role and the permissions you tick.",
      "Open Staff → Cashiers Management and press Add Cashier to add till staff - each gets a 4-digit PIN for the till.",
      "Open Staff → Order Takers to add waiters; orders and commissions can be tracked by waiter.",
      "A forgotten PIN is reset on the same screen.",
    ],
    img: "cashiers", alt: "Cashiers Management with PINs",
  },
  {
    id: "tables", title: "Tables and kitchen stations",
    open: [{ label: "Tables", href: "/admin/tables" }, { label: "Products → Stations", href: "/admin/products/stations" }],
    steps: [
      "Open Tables: press Floor to add floors and Add Table for tables. On the Floor plan tab, Auto arrange lines them up. Drag tables to match your room.",
      "Open Products → Stations if your kitchen has sections (Grill, Fryer, Drinks) - each station gets its own tickets on the kitchen screen.",
      "Point each product at its station on the product form.",
    ],
    img: "tables", alt: "Floor plan with tables",
  },
  {
    id: "till", title: "Pair a till",
    open: [{ label: "Settings → Signed-in devices", href: "/admin/settings/devices" }],
    steps: [
      "Open Settings → Signed-in devices and press New device. Pick Till and note the 6-digit code.",
      "On the till computer or tablet, open easalpha.com/pos/pair and type the code.",
      "The cashier signs in with their 4-digit PIN. The till is ready and keeps selling even without internet.",
      "A kitchen screen pairs the same way - pick Kitchen screen as the kind.",
    ],
    img: "pos-pair", alt: "Till pairing screen with code pad",
  },
  {
    id: "printer", title: "Receipt printer",
    open: [{ label: "Download page", href: "/download" }],
    steps: [
      "Network printer: print from the browser - nothing to install.",
      "USB thermal printer: install the desktop app from the Download page; its print server finds the printer.",
      "Check the paper width in Settings → Branding (58 or 80 mm), then print a test page from the till's printer settings.",
    ],
    img: "download", alt: "Download page with installers",
  },
  {
    id: "first-sale", title: "First sale, shift and day close",
    open: [{ label: "Finance → Day close", href: "/admin/finance/day-close" }],
    steps: [
      "On the till: tap products, then Pay (F8). Take cash or card and the receipt prints.",
      "The cashier closes their shift on the till (My Till) and counts the drawer.",
      "The manager opens Finance → Day close and presses Lock day - the day's numbers are final and locked.",
    ],
    img: "pos", alt: "The till with the menu and an order",
  },
  {
    id: "khata", title: "Customers and khata (credit)",
    open: [{ label: "Customers → Customers", href: "/admin/customers" }, { label: "Customers → Monthly Bills", href: "/admin/customers/bills" }],
    steps: [
      "Open Customers and add people with a phone number and a credit limit.",
      "On the till, pay an order with the Khata method - it goes on that customer's account. One bill can even be split across several accounts.",
      "Take money in with Record khata payment on the customer's page, or Customers → Customer Payments.",
      "Customers → Monthly Bills sends every bill by WhatsApp or PDF in one run.",
    ],
    img: "customers", alt: "Customers list with balances",
  },
  {
    id: "inventory", title: "Inventory and recipes",
    open: [{ label: "Inventory → Items", href: "/admin/inventory/items" }, { label: "Inventory → Recipes", href: "/admin/inventory/recipes" }, { label: "Inventory → Stock Actions", href: "/admin/inventory/stock-actions" }],
    steps: [
      "Open Inventory → Items and add what you buy: flour, oil, chicken, cans.",
      "Open Inventory → Recipes and list each product's ingredients with amounts.",
      "Enter stock with Inventory → Stock Actions (stock in, waste, transfer).",
      "Stock now deducts itself on every completed order. If something looks wrong, Inventory Reports → Deduction Health shows why.",
    ],
    img: "inv-recipes", alt: "Recipes screen",
  },
  {
    id: "whatsapp", title: "WhatsApp receipts and bills",
    open: [{ label: "Settings → WhatsApp Settings", href: "/admin/settings/whatsapp" }],
    steps: [
      "Open Settings → WhatsApp Settings. On the Connection tab press Start pairing and scan the QR code with the business phone.",
      "Turn on the master switch, and auto-send if receipts should go out by themselves.",
      "Templates holds the message texts; Send Logs shows every message and its status.",
    ],
    img: "whatsapp", alt: "WhatsApp settings with connect QR",
  },
  {
    id: "online", title: "Online ordering and QR at tables",
    open: [{ label: "Settings → Website Config", href: "/admin/settings/website" }, { label: "Settings → QR ordering", href: "/admin/settings/qr" }],
    steps: [
      "Open Settings → Website Config: fill each section, press Save Changes, then switch Published on. Customers order at easalpha.com/store/your-name.",
      "Open Settings → QR ordering to let guests order from a code on the table.",
      "Every online and QR order waits in Orders → Online & QR orders for a cashier to accept.",
    ],
    img: "website", alt: "Website config screen",
  },
  {
    id: "extras", title: "Worth a look later",
    open: [
      { label: "Settings → Loyalty Points", href: "/admin/settings/loyalty-points" },
      { label: "Reports → Business Overview", href: "/admin/reports" },
      { label: "Settings → Plan & Billing", href: "/admin/settings/plan" },
    ],
    steps: [
      "Discounts, vouchers and loyalty points: Settings → Regular Discounts, Vouchers, Loyalty Points.",
      "Canteen meal plans (schools, offices, hostels): the Canteen menu, after its module is on.",
      "Salaries and wages: the Payroll menu. Delivery riders and zones: the Riders menu.",
      "Every report is under Reports, each with CSV and PDF buttons.",
      "Your plan, trial and invoices: Settings → Plan & Billing.",
    ],
    img: "reports", alt: "Reports list",
  },
];

/** One section, shared by the site page and the print page. */
export function GuideSectionBlock({ s, n, print }: { s: GuideSection; n: number; print?: boolean }) {
  return (
    <section id={s.id} aria-labelledby={`h-${s.id}`} className={print ? "break-inside-avoid-page pt-8" : "scroll-mt-28 pt-12"}>
      <h2 id={`h-${s.id}`} className="flex items-center gap-3 text-2xl font-extrabold text-[#0B1F3A]">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#FF7A1A] text-base font-bold text-white">{n}</span>
        {s.title}
      </h2>
      <ol className="mt-4 list-decimal space-y-2 pl-6 text-[15px] leading-relaxed text-slate-700 marker:font-semibold marker:text-[#FF7A1A]">
        {s.steps.map((t, i) => <li key={i}>{t}</li>)}
      </ol>
      {s.tip ? <p className="mt-3 rounded-xl bg-[#FFF1E8] px-4 py-2.5 text-sm text-[#7a3c10]">{s.tip}</p> : null}
      <p className="mt-3 text-sm text-slate-500">
        Open:{" "}
        {s.open.map((o, i) => (
          <span key={o.href}>
            {i > 0 ? " · " : ""}
            {print ? <span className="font-medium text-[#0B1F3A]">{o.label}</span> : <Link href={o.href} className="font-medium text-[#0B1F3A] underline decoration-[#FF7A1A] decoration-2 underline-offset-2">{o.label}</Link>}
          </span>
        ))}
      </p>
      {s.img ? (
        <Image src={`/setup-guide/${s.img}.webp?v=${SHOTS_VERSION}`} alt={s.alt ?? s.title} width={1200} height={750} unoptimized={print} loading={print ? "eager" : "lazy"}
          className="mt-5 w-full rounded-2xl border border-[#E6EBF2] shadow-[0_10px_30px_-20px_rgba(11,31,58,0.35)]" />
      ) : null}
    </section>
  );
}
