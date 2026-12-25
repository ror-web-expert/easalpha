import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { Bike, BookOpen, CloudOff, Flame, Hash, ReceiptText, Users } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { OFFICE_ADDRESS, PLANS, TRIAL_DAYS, formatMoney } from "@/components/site/site-helpers";

const SLUG = "restaurant-pos-gujranwala";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Restaurant POS in Gujranwala: PRA and BBQ", description: "Restaurant POS in Gujranwala: PRA invoices at card and cash rates, BBQ by the plate and the kilo, family halls, big takeaway orders and offline selling.", path: `/${SLUG}` });

const price = (i: number) => formatMoney(PLANS[i].pricePkrMinor, "PKR");

const FAQ = [
  { q: "What is the PRA sales tax rate for restaurants in Gujranwala?", a: "Gujranwala is in Punjab, so the Punjab Revenue Authority's rate applies. News reports of 1 and 3 July 2026, citing PRA, put it at 8% for bills paid by debit or credit card, mobile wallet or QR code, and 16% for cash, under the Punjab Finance Act 2026. Rates change with each budget, so check the current rate on the PRA website or with your tax adviser before you set it up." },
  { q: "How do I sell BBQ by the plate and by the kilo on the same till?", a: "Add each item once with its sizes as variants: a plate, a half kilo and a kilo, each with its own price and its own stock deduction. The choice of meat or marinade goes in a modifier group. The cashier taps the item and the size, and the kitchen ticket says exactly what was ordered." },
  { q: "Can the till handle a family order of twenty dishes?", a: "Yes. Deals bundle the usual family combinations at a set price, tables can be merged for a large party in the family hall and moved if they change rooms, service charge can apply to dine-in, and the bill can be split across cash, card and wallet at the end." },
  { q: "Does EasAlpha send invoices to PRA?", a: "Yes. Invoices go to the authority your branch is registered with (FBR, PRA, SRB, KPRA or BRA) once your credentials are entered; we set up the connection with you. Until then a sandbox issues test numbers, so your cashiers see how the receipt will look. Tax invoices are on the Pro and Business plans." },
  { q: "What happens to sales during load-shedding?", a: "The desktop till keeps selling, taking cash and printing receipts with no internet. Orders save on the device and sync in order when the connection returns; tax invoices for those orders are queued and submitted then. The kitchen screen needs the connection, so stations fall back to printed kitchen tickets from the till's printer." },
  { q: "Is there an EasAlpha office in Gujranwala?", a: `Our office is in Lahore, at ${OFFICE_ADDRESS}, an hour or so down the GT Road, and you are welcome to visit. Set-up in Gujranwala is usually done remotely: send us your menu on WhatsApp, we import it and walk your staff through the till on a call. Support runs 24/7 on WhatsApp and email, in English and Urdu.` },
];

const TRADE = [
  { icon: Flame, tile: TILE_ORANGE, title: "Grill, tandoor and tawa stations", text: "Tikka, chirray, kebabs and tawa dishes come off different fires. Every product belongs to a station, so one order becomes one ticket per station with a timer that turns amber, then red, and a CHANGED ticket when the table adds more." },
  { icon: Users, tile: TILE_NAVY, title: "Family halls", text: "Merge tables for a party of twenty, assign a waiter to each table, move an open order when the family changes rooms, add service charge on dine-in and split the bill at the end without an argument." },
  { icon: Hash, tile: TILE_ORANGE, title: "The GT Road takeaway counter", text: "Travellers stop, order and want to leave. Deals with choice groups price a family pack in a tap, F8 pays, and a token number on the receipt and on a screen tells them when the parcel is ready." },
  { icon: Bike, tile: TILE_NAVY, title: "Delivery across the city", text: "Delivery zones with their own charges, riders who pair their own phone, status steps from picked up to delivered, and cash per rider settled at shift end. Your own ordering website takes orders with no commission." },
  { icon: BookOpen, tile: TILE_ORANGE, title: "Khata for regulars", text: "Shops, workshops and families who pay at the month's end run a khata with a credit limit, aging and a WhatsApp balance message each time they pay. The monthly bill goes out as a PDF or on WhatsApp." },
  { icon: CloudOff, tile: TILE_NAVY, title: "Load-shedding", text: "The till keeps the menu, prices and staff PINs on the device. Orders, cash payments and receipts save locally and sync in order when the line returns, and tax invoices for those orders are queued until then." },
];

const SOURCES = [
  { label: "Profit by Pakistan Today, 1 July 2026: Punjab increases restaurant sales tax on digital payments to 8 percent", href: "https://profit.pakistantoday.com.pk/2026/07/01/punjab-increases-restaurant-sales-tax-on-digital-payments-to-8percent-from-today" },
  { label: "ProPakistani, 3 July 2026: Punjab increases restaurant card payment tax", href: "https://propakistani.pk/2026/07/03/punjab-increases-restaurant-card-payment-tax/" },
  { label: "Punjab Revenue Authority (check the current rate here)", href: "https://pra.punjab.gov.pk/" },
];

export default function RestaurantPosGujranwalaPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Restaurant POS in Gujranwala" title="A restaurant POS in Gujranwala for PRA invoices, BBQ by the plate and family halls"
        text="Gujranwala has a reputation for its appetite, and its restaurants cook for it: grills that run all evening, family halls that seat whole clans, a takeaway counter on the GT Road and bikes going out across the city. They also file with the Punjab Revenue Authority and lose power like everyone else. EasAlpha is POS software in Gujranwala that keeps the fires, the halls and the tax on one till."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.till} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={ReceiptText} title="PRA ready" text="card and cash rates per order" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="A city that eats" title="Why a Gujranwala restaurant is a kitchen problem first" />
        <GuideText className="mx-0 mt-8">
          <p>In most cities the hard part of a restaurant is filling the tables. In Gujranwala the tables fill themselves; the hard part is the kitchen behind them. A single family order can cover tikka from the grill, naans from the tandoor, a tawa dish, a karahi and a round of drinks, and twenty such orders arrive within the same half hour. Parcels go out of the front door to travellers on the GT Road and out of the back door on bikes. Meat is bought by the kilo in the morning and has to be accounted for by night.</p>
          <p>POS software in Gujranwala therefore has to do more than print a bill. It has to split an order across stations, keep a family hall straight, price a parcel in a tap, track the riders and the cash they bring back, and show what a kilo of meat really earned. Sales tax on restaurant services here is the Punjab Revenue Authority&apos;s, with a rate that depends on how the guest pays. This page covers each of these. For the national picture, including Urdu menus and wallets, see the <Link href="/restaurant-pos-pakistan" className={GUIDE_LINK}>restaurant POS for Pakistan</Link> guide.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Punjab Revenue Authority" title="PRA sales tax in Gujranwala: one rate for card, another for cash" />
        <GuideText className="mx-0 mt-8">
          <p>Punjab charges a lower sales tax on a restaurant bill paid digitally than on one paid in cash. According to reports of 1 and 3 July 2026 citing the Punjab Revenue Authority, from 1 July 2026 the rate on bills paid by debit or credit card, mobile wallet or QR code went up from 5% to 8%, while cash and other methods stay at 16%, under the Punjab Finance Act 2026. The sources are listed at the end of this page. <strong>Rates change with the budget, so check the current rate with PRA or your tax adviser before you set it up.</strong></p>
          <p>In a restaurant where most bills are large family bills, the difference between the two rates is real money on every table, and the cashier has no time to work it out by hand.</p>
          <h3>How EasAlpha handles it</h3>
          <ul>
            <li><strong>Two rates, chosen per order.</strong> Add a card rate and a cash rate under tax settings. The cashier picks the rate for each order, or No Tax where it applies. Tie the card rate to your card and wallet payment accounts and it is only offered once one of those payments is chosen.</li>
            <li><strong>Inclusive or exclusive.</strong> Set per item or per category whether the menu price includes tax or has it added on top, so the printed menu and the bill agree.</li>
            <li><strong>The invoice reaches PRA.</strong> Invoices go to the authority your branch is registered with once your credentials are entered; we set up the connection with you. Until then a sandbox issues test numbers.</li>
            <li><strong>Outages do not lose invoices.</strong> Orders paid during load-shedding are queued and submitted when the line returns, and a status screen shows sent, accepted and failed.</li>
          </ul>
          <p>The <Link href="/fbr-pos-integration" className={GUIDE_LINK}>e-invoicing guide</Link> explains the filing step by step.</p>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading eyebrow="Gujranwala trade" title="Six things a Gujranwala till has to cope with" text="All of them on the till today, on the plans shown on the pricing page." />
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
          <FeatureRow eyebrow="Kitchen" title="One family order, four fires, four tickets" text="Every product belongs to a station. An order with tikka, chirray, six naans, a tawa dish and lassi becomes one ticket on each station's screen or printer the moment it is placed, with the table number and a timer that turns amber, then red. When the table adds a karahi, the karahi station gets a new ticket and the others are untouched. During an outage the till prints kitchen tickets on its own printer."
            bullets={["Stations with their own screen or printer", "CHANGED and CANCELLED tickets when an order is edited", "Printed kitchen tickets as the fallback when the line is down"]}
            shot={SHOTS.kitchen} caption="Kitchen display" href="/kitchen-display-system" hrefLabel="How the kitchen display works" />
          <FeatureRow flip eyebrow="Meat and margins" title="What a kilo of meat really earned" text="Give each plate and each kilo size a recipe, with the marinade as a sub-recipe produced in batches with its own yield. Meat bought by the kilo comes off stock by the gram as orders complete, each delivery updates the weighted average cost, and the food cost percent per item shows against your target, in red when it passes. A stock count at the end of the week shows actual against theoretical, kilo by kilo."
            bullets={["Recipes per size, sub-recipes with yield", "Weighted average cost from each delivery", "Actual against theoretical between two counts"]}
            shot={SHOTS.stock} caption="Stock in hand" href="/restaurant-inventory-software" hrefLabel="How recipe costing works" />
        </div>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Your first week" title="Getting a Gujranwala restaurant live" />
        <GuideText className="mx-0 mt-8">
          <h3>Day one: menu and till</h3>
          <p>Import the menu from Excel or CSV, with Urdu names beside the English if you like. Add the BBQ items with plate and kilo sizes and the family combinations as deals with their choices. Install the desktop till from the <Link href="/download" className={GUIDE_LINK}>download page</Link> on the counter PC and connect an ESC/POS receipt printer and a cash drawer.</p>
          <h3>Day two: tax, payments and the floor</h3>
          <p>Add the card and cash tax rates and switch on the payment methods you take: cash, card, JazzCash, EasyPaisa, Raast QR and bank transfer. Draw the family hall as a floor with its tables. Enter the PRA registration details for the branch when you have them. The <Link href="/bbq-restaurant-pos" className={GUIDE_LINK}>BBQ restaurant guide</Link> covers the floor and the grill in detail.</p>
          <h3>Rest of the week: kitchen, riders and stock</h3>
          <p>Pair a tablet for each station as the kitchen screen, give riders their pairing code and, on Pro, add recipes so meat comes off stock with each order.</p>
          <p>Starter is {price(0)} a month, Pro {price(1)} and Business {price(2)}, with no setup fee and no per-order fees. Tax invoices, tables and the kitchen display need Pro, which also covers a second branch; three or more branches need Business. The full comparison is on the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link> and every feature is on the <Link href="/features" className={GUIDE_LINK}>features page</Link>.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Sources" title="Sources, checked 22 Dec 2026" text="Tax rates as reported on these dates. Check the current rate before you rely on it." />
        <ol className="mt-8 max-w-3xl list-decimal space-y-2 pl-5 text-[15px] text-slate-700 marker:text-[#FF7A1A]">
          {SOURCES.map((s) => (
            <li key={s.href}><a href={s.href} target="_blank" rel="noopener" className={GUIDE_LINK}>{s.label}</a></li>
          ))}
        </ol>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About EasAlpha in Gujranwala" text="PRA rates, BBQ by size, family orders, load-shedding and support." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Put your first Gujranwala order through tonight" text={`Add your menu with plate and kilo sizes, set the card and cash rates and take a test order on the PC you already have. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/contact", label: "Visit or book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
