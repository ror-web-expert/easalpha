import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { BookOpen, CloudOff, Flame, Phone, Scale, Users } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { PLANS, TRIAL_DAYS, formatMoney } from "@/components/site/site-helpers";

const SLUG = "restaurant-pos-peshawar";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Restaurant POS in Peshawar: KPRA and big orders", description: "Restaurant POS in Peshawar: KPRA tax invoices, karahi by the kilo, large family orders, meat costed per kilo and a till that keeps selling through outages.", path: `/${SLUG}` });

const price = (i: number) => formatMoney(PLANS[i].pricePkrMinor, "PKR");

const FAQ = [
  { q: "What is the KPRA sales tax rate for restaurants?", a: "KPRA collects sales tax on restaurant services in Khyber Pakhtunkhwa, and the rate has been changed by several Finance Acts. We could not confirm today's rate from an official KPRA source, so ask KPRA or your tax adviser for the current rate, including whether a card or wallet payment carries a different rate from cash. Once you know, the till can hold every rate you need." },
  { q: "Does EasAlpha send invoices to KPRA?", a: "Invoices go to the authority your branch is registered with (FBR, PRA, SRB, KPRA or BRA) once your credentials are entered; we set up the connection with you. Until then a sandbox issues test numbers so cashiers can see the receipt. Tax invoices are on the Pro and Business plans." },
  { q: "How do I sell karahi by the kilo?", a: "Add the karahi as one product with sizes such as half kilo and one kilo, each with its own price, and put the choices of meat or style in a modifier group. The cashier picks the size in one tap, and each size can deduct its own quantity of meat from stock." },
  { q: "Can the till handle a family order of twenty dishes?", a: "Yes. Deals bundle the usual family combinations at a set price, tables can be merged for a large party in the family hall, and the kitchen gets one ticket per station, so the grill, the tandoor and the karahi section each see only their part of the order." },
  { q: "What happens when the electricity goes?", a: "The desktop till keeps selling, taking cash and printing with no internet, and syncs in order when the line returns. The kitchen screen needs the connection, so stations fall back to printed kitchen tickets. A UPS on the till and printer keeps them running while the generator starts." },
  { q: "Can I see what a kilo of karahi really costs me?", a: "Yes, on Pro and Business. Give the dish a recipe with meat, oil, tomatoes and spices, and use sub-recipes with a yield for anything prepared in bulk. The food cost percent then shows per item against your target, in red when it goes over." },
];

const TRADE = [
  { icon: Scale, tile: TILE_ORANGE, title: "Sold by the kilo", text: "Karahi by the half kilo or kilo, tikka and chops by the plate, each size with its own price and its own stock deduction. A label-printing scale's EAN-13 labels, with the weight or price inside, scan straight onto the bill." },
  { icon: Users, tile: TILE_NAVY, title: "Family halls and big parties", text: "Merge tables for the extended family, move an open order when they change rooms, add service charge on dine-in and split the payment across cash, card and wallet at the end." },
  { icon: Flame, tile: TILE_ORANGE, title: "Grill, tandoor and karahi stations", text: "One order becomes one ticket per station, with timers that turn amber, then red. When the table adds two more naans, the tandoor gets a CHANGED ticket." },
  { icon: Phone, tile: TILE_NAVY, title: "Large takeaway orders", text: "Type a regular's phone number and their last order repeats in one tap. Takeaway and delivery can carry their own prices, and riders take the order out with status steps to delivered." },
  { icon: BookOpen, tile: TILE_ORANGE, title: "Khata for regulars", text: "Shops, families and regulars who pay later run a khata with a credit limit, aging and a WhatsApp balance message each time they pay." },
  { icon: CloudOff, tile: TILE_NAVY, title: "Outages", text: "Menu, prices and staff PINs live on the till. Orders, cash and receipts save locally first and sync in order later, and tax invoices for those orders are queued until the line returns." },
];

const SOURCES = [
  { label: "KPRA, 23 March 2020: KPRA has successfully installed Restaurant Invoice Monitoring System (RIMS) in 100 restaurants across Khyber Pakhtunkhwa", href: "https://kpra.gov.pk/kpra-has-successfully-installed-restaurant-invoice-monitoring-system-rims-in-100-restaurants-across-khyber-pakhtunkhwa" },
  { label: "Khyber Pakhtunkhwa Revenue Authority (check the current rate here)", href: "https://kpra.gov.pk/" },
];

export default function RestaurantPosPeshawarPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Restaurant POS in Peshawar" title="A restaurant POS in Peshawar for karahi by the kilo and family-sized orders"
        text="Peshawar restaurants sell meat by weight, feed big families at one table, cook over charcoal at several stations and keep going when the power does not. EasAlpha handles all of that on one till, and sends tax invoices to KPRA once your branch is registered."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.kitchen} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={Flame} title="Grill, tandoor, karahi" text="one ticket per station" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="How Peshawar eats" title="Meat by weight, food by the tray, guests by the dozen" />
        <GuideText className="mx-0 mt-8">
          <p>A Peshawar restaurant rarely sells a neat list of single plates. Karahi is ordered by the half kilo or the kilo, tikka and chops by the plate or the dozen, and a family of fifteen orders for the whole table at once and then adds more. Takeaway orders for a gathering at home can run to trays. Behind the counter, the grill, the tandoor and the karahi section all work at the same time, and the power schedule decides when the generator earns its keep.</p>
          <p>A till built for a cafe struggles with that. This page covers how EasAlpha is set up for it: selling and costing by weight, handling large orders and family halls, keeping the kitchen in step, staying up through outages, and how sales tax with the Khyber Pakhtunkhwa Revenue Authority fits in. Our <Link href="/bbq-restaurant-pos" className={GUIDE_LINK}>BBQ and desi restaurant guide</Link> goes deeper on the menu side.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Khyber Pakhtunkhwa Revenue Authority" title="KPRA sales tax on restaurant services" />
        <GuideText className="mx-0 mt-8">
          <p>In Khyber Pakhtunkhwa, sales tax on services, including restaurant services, is collected by KPRA rather than FBR. KPRA has also run its own Restaurant Invoice Monitoring System, known as RIMS. In a post dated 23 March 2020 it said RIMS had been installed in 100 restaurants, and that those restaurants charged 5% sales tax instead of 8%. That was the position in 2020; later Finance Acts have changed restaurant rates, and we could not confirm today&apos;s rates from an official KPRA source.</p>
          <p><strong>So before you set up tax, ask KPRA or your tax adviser for the current rate for your outlet, and whether a card or wallet payment carries a different rate from cash.</strong> The KPRA website is listed in the sources at the end of this page.</p>
          <h3>How EasAlpha handles it</h3>
          <ul>
            <li><strong>Every rate you need.</strong> Add each rate with its name and KPRA as the authority. The cashier picks the rate for each order, or No Tax. If card and cash differ, tie the card rate to your card and wallet payment accounts and it is only offered when one of those is chosen.</li>
            <li><strong>Inclusive or exclusive.</strong> Decide per item or category whether the menu price includes tax, so the menu board and the bill agree.</li>
            <li><strong>Invoices to KPRA.</strong> Invoices go to the authority your branch is registered with (FBR, PRA, SRB, KPRA or BRA) once your credentials are entered; we set up the connection with you. Until then a sandbox issues test numbers.</li>
            <li><strong>Through outages.</strong> Orders paid while the line is down are queued and submitted when it returns, each with a status.</li>
          </ul>
          <p>The <Link href="/fbr-pos-integration" className={GUIDE_LINK}>e-invoicing guide</Link> explains the filing in more detail.</p>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading eyebrow="Peshawar trade" title="Six things a Peshawar till has to get right" text="Each one is on the till today, on the plans shown on the pricing page." />
        <ul className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {TRADE.map((f, i) => (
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

      <Section tone="tint">
        <div className="space-y-28">
          <FeatureRow eyebrow="Meat costing" title="Know what every kilo costs before you price it" text="Meat is the biggest cost on the menu and the one that moves most. Give each dish a recipe in grams and use sub-recipes with a yield for marinades and gravies prepared in bulk. The cost per kilo follows the weighted average price you actually paid, and the food cost percent per item turns red when it passes your target."
            bullets={["Recipes and sub-recipes with yield and cost per kg", "Weighted average cost from each goods receipt", "Actual against theoretical usage between counts"]}
            shot={SHOTS.stock} caption="Stock in hand" href="/restaurant-inventory-software" hrefLabel="How recipe costing works" />
          <FeatureRow flip eyebrow="Suppliers" title="The butcher's bill, settled properly" text="Record what each supplier delivers against a purchase order, with goods received and returns. The supplier ledger shows what you owe, how old it is and every payment made, so the month-end settlement with the butcher and the vegetable supplier is a report, not a notebook."
            bullets={["Purchase orders and goods received", "Supplier ledger with aging and payments", "Waste recorded with a reason"]}
            shot={SHOTS.supplier} caption="Supplier ledger" />
        </div>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Getting started" title="Setting up a Peshawar restaurant" />
        <GuideText className="mx-0 mt-8">
          <p>Import the menu from Excel or CSV, then add sizes for anything sold by weight and deals for the family combinations you already sell. Install the desktop till from the <Link href="/download" className={GUIDE_LINK}>download page</Link> on the counter PC, connect an ESC/POS receipt printer and a cash drawer, and put a ticket printer or a tablet at each station. Add your KPRA rates once you have confirmed them, and the branch&apos;s registration details when you have them.</p>
          <p>Starter is {price(0)} a month, Pro {price(1)} and Business {price(2)}, with no setup fee and no per-order fees. Recipe costing, the kitchen display, tables and tax invoices are on Pro, which also covers a second branch; three or more branches need Business. The <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link> compares the plans, the <Link href="/features" className={GUIDE_LINK}>features page</Link> lists everything, and the <Link href="/offline-pos-system" className={GUIDE_LINK}>offline guide</Link> shows exactly what works during an outage. Support runs 24/7 on WhatsApp and email, in English and Urdu.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Sources" title="Sources, checked 6 Dec 2026" text="The KPRA post is from 2020 and rates have changed since. Check the current rate before you rely on it." />
        <ol className="mt-8 max-w-3xl list-decimal space-y-2 pl-5 text-[15px] text-slate-700 marker:text-[#FF7A1A]">
          {SOURCES.map((s) => (
            <li key={s.href}><a href={s.href} target="_blank" rel="noopener" className={GUIDE_LINK}>{s.label}</a></li>
          ))}
        </ol>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About EasAlpha in Peshawar" text="KPRA, karahi by the kilo, big orders, outages and costing." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Put your karahi menu on the till today" text={`Add sizes by the kilo, a family deal and your stations, then ring up a test order. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/contact", label: "Book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
