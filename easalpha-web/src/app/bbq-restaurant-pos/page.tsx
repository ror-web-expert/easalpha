import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { BookOpen, Flame, LayoutGrid, Receipt, Scale, ShoppingBag, Wifi } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "bbq-restaurant-pos";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "BBQ restaurant POS for karahi and desi food", description: "BBQ restaurant POS for desi and karahi restaurants: karahi by the kilo, tikka by the plate, family hall tables, big takeaways, riders, khata and tax invoices.", path: `/${SLUG}` });

const FAQ = [
  { q: "How do I sell karahi by the kilo?", a: "Make each karahi one product with its weights as variants: half kg, one kg and two kg, each with its own price and its own recipe. Spice level, desi ghee or butter and extras go in modifier groups. The cashier picks the weight and the options in one sheet, and the kitchen sees exactly what to cook." },
  { q: "Can the till weigh meat on a scale?", a: "The till does not read a scale directly. Most desi restaurants sell karahi and handi in fixed weights, which variants cover. For a cut sold by its actual weight, a scale that prints EAN-13 labels with the price or weight in the barcode can be scanned at the till." },
  { q: "Can regular customers pay at the end of the month?", a: "Yes, through khata. A regular's orders go on their account up to a credit limit you set, payments are received against it, and each payment sends them a WhatsApp message with the new balance. Aging shows who has owed money for more than 30, 60 or 90 days." },
  { q: "Does it issue PRA, SRB or KPRA invoices?", a: "Invoices go to the authority your branch is registered with (FBR, PRA, SRB, KPRA or BRA) once your credentials are entered; we set up the connection with you. The cashier picks the tax rate on each order, so a cash rate and a card rate can both be set up. Rates change, so check the current rate with your authority." },
  { q: "What happens during load-shedding?", a: "The desktop till keeps selling on a UPS or generator with no internet: it takes orders, prints receipts and kitchen tickets, and syncs everything in order when the line returns. Tax invoices issued offline are queued and sent when it reconnects." },
  { q: "Does it suit a desi restaurant outside Pakistan?", a: "Yes. A karahi house in Manchester, Dubai or Toronto can run in its own currency with its own VAT or sales tax, pay for the plan in US dollars from $13.87 a month, and keep Urdu names on the menu and receipts if it wants them. FBR and provincial invoicing only apply in Pakistan." },
];

const POINTS = [
  { icon: Scale, tile: TILE_ORANGE, title: "By the kilo or by the plate", text: "Karahi and handi in half kg and one kg, tikka and seekh kebab by the plate, each size a variant with its own price and recipe. Spice level and extras in modifier groups." },
  { icon: LayoutGrid, tile: TILE_NAVY, title: "Family hall and rooftop", text: "Floors and sections such as the family hall, the gents' area and the rooftop, each table with its code, seats and its own running bill." },
  { icon: ShoppingBag, tile: TILE_ORANGE, title: "Big takeaway orders", text: "Phone orders for a wedding at home or an office dinner, the customer's last order repeated from their number, and the order held until it is collected." },
  { icon: Flame, tile: TILE_NAVY, title: "Grill, tandoor and kitchen", text: "Tikka to the grill, naan to the tandoor, karahi to the kitchen, each with its own screen or printer and a timer, from one order." },
  { icon: BookOpen, tile: TILE_ORANGE, title: "Khata for regulars", text: "Orders on account for regular customers and neighbouring shops, credit limits, payments received, statements and a WhatsApp balance message on each payment." },
  { icon: Receipt, tile: TILE_NAVY, title: "Tax invoices in Pakistan", text: "Invoices to FBR, PRA, SRB, KPRA or BRA, whichever your branch is registered with, once credentials are entered, with Urdu names on the receipt if you want them." },
];

export default function BbqRestaurantPosPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="BBQ restaurant POS" title="A BBQ restaurant POS for karahi, tikka and the family hall"
        text="Desi restaurants sell by the kilo, by the plate and by the dozen naan, to families who sit for two hours and to callers who want food for thirty people at nine. EasAlpha handles weights as variants, sends each item to the grill, tandoor or kitchen, keeps khata for regulars and keeps selling through load-shedding."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.till} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={Wifi} title="Offline" text="through every power cut" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="What a desi restaurant needs" title="Kilos, plates, families and phone calls" />
        <GuideText className="mx-0 mt-8">
          <p>A BBQ and karahi restaurant does not sell a fixed list of dishes at a fixed size. Mutton karahi is ordered by the half kilo or the kilo, chicken tikka by the piece or the plate, seekh kebab by the plate of four, and naan by the dozen. One family table can order four kinds of meat in three weights, ask for less chilli in one and extra butter in another, and add six more naan twice before the meal is over.</p>
          <p>The same evening the phone rings for a large takeaway: food for a gathering at home, or dinner for an office. Regulars from the market next door eat on account and settle at the end of the month. The power goes out at the busiest hour. The tax authority wants an invoice for every sale, and the owner wants to know whether the price of mutton has eaten the margin this month. A POS for this kind of restaurant has to handle all of it without slowing the counter down.</p>
          <p>EasAlpha was built in Pakistan for exactly this mix. It sells by weight and by plate through variants, splits one order across the grill, the tandoor and the kitchen, runs khata for regulars, issues tax invoices and keeps the till running with no internet. Desi restaurants abroad get the same tools in their own currency. Everything is listed on the <Link href="/features" className={GUIDE_LINK}>features page</Link>, and the <Link href="/restaurant-pos-pakistan" className={GUIDE_LINK}>Pakistan guide</Link> covers payments and receipts in more depth.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="On the till" title="What karahi restaurant software has to get right" text="Six jobs a desi restaurant does every night." />
        <ul className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {POINTS.map((f, i) => (
            <Reveal as="li" key={f.title} delay={(i % 3) * 70} className={`flex gap-4 p-6 ${CARD}`}>
              <span className={f.tile}><f.icon className="h-6 w-6" /></span>
              <div>
                <h3 className="font-bold text-[#0B1F3A]">{f.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-slate-600">{f.text}</p>
              </div>
            </Reveal>
          ))}
        </ul>
      </Section>

      <Section>
        <div className="space-y-28">
          <FeatureRow eyebrow="The counter" title="A family order in one pass" text="The cashier picks Mutton Karahi, taps one kg, chooses medium spice and desi ghee, then adds two plates of tikka and a dozen naan. The order type switch covers dine-in, takeaway and delivery. A table's order stays open while the family keeps adding, and the bill can be paid in parts across cash, card, JazzCash, EasyPaisa and Raast. Discounts above a cashier's limit need a manager PIN, and every void is logged with the reason."
            bullets={["Weights and plates as variants, options as modifier groups", "Prices per order type, so delivery can differ from dine-in", "Split payment across cash, card and wallets"]}
            shot={SHOTS.till} caption="Till" />
          <FeatureRow flip eyebrow="Meat and margins" title="Know what a kilo of karahi costs you" text="Each weight has its own recipe: meat, oil or ghee, tomatoes, spices and the charcoal if you track it. Units convert, so meat bought by the kg is used by the gram. Stock is valued at weighted average cost, purchase price history flags a sudden jump in the butcher's rate, and the food cost percent per item shows when the menu price has fallen behind."
            bullets={["Recipes per variant, units with conversions", "Purchase price history and a supplier ledger for the butcher", "Waste with a reason, actual against theoretical between counts"]}
            shot={SHOTS.supplier} caption="Supplier ledger" href="/restaurant-inventory-software" hrefLabel="How inventory works" />
          <FeatureRow eyebrow="Khata" title="Regulars who pay at the end of the month" text="Put a regular's orders on their khata with a credit limit, and the till refuses a sale on account that would pass it. A credit hold can also stop new sales on account once a bill is overdue by the number of days you choose. Payments received come off the balance and send a WhatsApp message with what is left. Aging in 0 to 30, 31 to 60, 61 to 90 and 90-plus days shows who to call, and statements can be sent on WhatsApp."
            bullets={["Credit limit and credit hold per customer", "Automatic WhatsApp balance message on each payment", "Unpaid orders, aging and statements"]}
            shot={SHOTS.whatsapp} caption="WhatsApp" href="/customer-khata-app" hrefLabel="How khata works" />
        </div>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Running it" title="From the first kilo to the end of the night" />
        <GuideText className="mx-0 mt-8">
          <h3>Menu and tables</h3>
          <p>Import the menu from a spreadsheet, with an Urdu name column if you want Urdu on the receipt. Add weights and plates as variants and spice and extras as modifier groups. Then add each floor, such as the family hall and the rooftop, and its tables with their seat counts. For the occasional odd item, an open item lets the cashier type a name and price, behind a permission.</p>
          <h3>Riders and big orders</h3>
          <p>Set the delivery zones with their charges, pair each rider&apos;s phone with a code and assign riders from the till. The rider&apos;s cash is settled against his orders at the end of the shift. For a large takeaway, take the order by phone and hold it until it is ready to go. The <Link href="/restaurant-delivery-software" className={GUIDE_LINK}>delivery guide</Link> walks through riders in detail.</p>
          <h3>Tax and payments</h3>
          <p>Enter the branch&apos;s tax registration. Invoices go to the authority your branch is registered with (FBR, PRA, SRB, KPRA or BRA) once your credentials are entered; we set up the connection with you, and the <Link href="/fbr-pos-integration" className={GUIDE_LINK}>FBR and PRA guide</Link> explains what prints on the receipt. Add payment accounts for cash, card, bank transfer, JazzCash, EasyPaisa and Raast.</p>
          <h3>Hardware and plan</h3>
          <p>Install the desktop till from the <Link href="/download" className={GUIDE_LINK}>download page</Link> on the counter PC, connect the thermal printer and cash drawer, and give the grill and tandoor a printer or a tablet each. Keep the PC and router on a UPS and the till keeps working through load-shedding. Before recipes go in, the free <Link href="/food-cost-calculator" className={GUIDE_LINK}>food cost calculator</Link> shows what a kilo of karahi costs from the meat, oil and tomatoes you bought. Pro covers tables, riders, the kitchen display, inventory and tax invoices; Business adds payroll, Foodpanda and more branches. The <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link> has the numbers in rupees and dollars, with no per-order fees and {TRIAL_DAYS} days free on every plan.</p>
        </GuideText>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About EasAlpha for BBQ and desi restaurants" text="Weights, khata, tax and power cuts." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Ring up a kilo of karahi today" text={`Add your karahi with its weights, set up the family hall and send a test order to the grill. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/contact", label: "Book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
