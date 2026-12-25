import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { Bike, CloudOff, Moon, ReceiptText, Users, Wallet, Zap } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { OFFICE_ADDRESS, PLANS, TRIAL_DAYS, formatMoney } from "@/components/site/site-helpers";

const SLUG = "restaurant-pos-lahore";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Restaurant POS in Lahore: PRA and load-shedding", description: "Restaurant POS in Lahore: PRA invoices with card and cash tax rates, a till that sells through load-shedding, late-night business days, riders and Foodpanda.", path: `/${SLUG}` });

const price = (i: number) => formatMoney(PLANS[i].pricePkrMinor, "PKR");

const FAQ = [
  { q: "What is the PRA sales tax rate for restaurants in Lahore?", a: "News reports of 1 and 3 July 2026, citing the Punjab Revenue Authority, put it at 8% for bills paid by debit or credit card, mobile wallet or QR code, and 16% for cash, under the Punjab Finance Act 2026. Rates change with each budget, so check the current rate on the PRA website or with your tax adviser before you set it up." },
  { q: "Can EasAlpha charge a different tax rate for card and cash?", a: "Yes. Set up both rates, for example a card rate and a cash rate, and the cashier picks the right one for each order, or No Tax where that applies. Each item or category can be priced inclusive or exclusive of tax, and the receipt shows the tax lines." },
  { q: "Does EasAlpha send invoices to PRA?", a: "Invoices go to the authority your branch is registered with (FBR, PRA, SRB, KPRA or BRA) once your credentials are entered; we set up the connection with you. Until then a sandbox issues test numbers, so your cashiers see how the receipt will look before anything is filed. Tax invoices are on the Pro and Business plans." },
  { q: "What happens to sales during load-shedding?", a: "The desktop till keeps selling, taking cash and printing receipts with no internet. Orders save on the device and sync in order when the connection returns; tax invoices for those orders are queued and submitted then. Put the till and printer on a UPS so the switch to the generator does not reboot them." },
  { q: "My restaurant is open past midnight. Which day do those sales count to?", a: "The business day has its own window, so a shift that runs from the afternoon to three in the morning closes as one trading day, with one day close and one set of reports, rather than being split at midnight." },
  { q: "Can I visit your office in Lahore?", a: `Yes. EasAlpha is built in Lahore, and our office is at ${OFFICE_ADDRESS}. Message us on WhatsApp first so the right person is there. Support itself runs 24/7 on WhatsApp and email, in English and Urdu.` },
];

const TRADE = [
  { icon: Zap, tile: TILE_ORANGE, title: "The food street rush", text: "When a whole street fills up after Maghrib, the counter cannot slow down. Favourites sit at the top of the grid, F1 starts an order, F2 searches and F8 pays. Deals with choice groups price a family meal in a few taps, and hold and recall keeps the queue moving while a guest decides." },
  { icon: Moon, tile: TILE_NAVY, title: "Late nights and sehri", text: "Lahore eats late, and in Ramzan the busiest hours are after iftar and before sehri. A business-day window keeps a night that crosses midnight as one trading day, and the day close locks it so nobody edits yesterday's sales tomorrow." },
  { icon: CloudOff, tile: TILE_ORANGE, title: "Load-shedding", text: "The till keeps the menu, prices and staff PINs on the device. Orders, cash payments and receipts save locally and sync in order when the line returns. Anything the server rejects lands in a Needs Attention list instead of vanishing." },
  { icon: Bike, tile: TILE_NAVY, title: "Delivery across the city", text: "Delivery zones with their own charges, riders who pair their own phone, status steps from picked up to delivered, and cash per rider settled at the end of the shift. Your own ordering website takes orders with no commission." },
  { icon: Users, tile: TILE_ORANGE, title: "Family tables", text: "A floor plan with merge tables for the extended family, a waiter assigned to each table, service charge on dine-in, and a split bill when the cousins insist on paying their share." },
  { icon: Wallet, tile: TILE_NAVY, title: "Wallets and khata", text: "Cash, card, JazzCash, EasyPaisa, Raast QR and bank transfer, each a payment account with its own balance. Regulars, offices and the shop next door can run a khata with a credit limit and a WhatsApp balance after each payment." },
];

const SOURCES = [
  { label: "Profit by Pakistan Today, 1 July 2026: Punjab increases restaurant sales tax on digital payments to 8 percent", href: "https://profit.pakistantoday.com.pk/2026/07/01/punjab-increases-restaurant-sales-tax-on-digital-payments-to-8percent-from-today" },
  { label: "ProPakistani, 3 July 2026: Punjab increases restaurant card payment tax", href: "https://propakistani.pk/2026/07/03/punjab-increases-restaurant-card-payment-tax/" },
  { label: "Punjab Revenue Authority (check the current rate here)", href: "https://pra.punjab.gov.pk/" },
];

export default function RestaurantPosLahorePage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Restaurant POS in Lahore" title="A restaurant POS in Lahore for PRA invoices, late nights and load-shedding"
        text="Lahore restaurants deal with the Punjab Revenue Authority, two tax rates depending on how the guest pays, food streets that fill up all at once, nights that run past midnight and power that comes and goes. EasAlpha is built in Lahore with all of that in mind."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.till} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={ReceiptText} title="PRA ready" text="card and cash rates per order" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="Built here" title="Why a Lahore restaurant needs more than a billing machine" />
        <GuideText className="mx-0 mt-8">
          <p>A restaurant in Lahore runs on a few local facts. Sales tax on restaurant services is a provincial matter, collected by the Punjab Revenue Authority rather than FBR. The rate depends on how the guest pays. Trade peaks late and often all at once, whether that is a food street after Maghrib, a cafe in Gulberg on a Friday night or a nihari shop at dawn. And the electricity schedule does not care about any of that.</p>
          <p>EasAlpha was written in Lahore, and our office is at {OFFICE_ADDRESS}. This page covers what that means for a Lahore restaurant: how PRA invoices and the two tax rates work, how the till handles the city&apos;s trading pattern, and what a first week on the system looks like. For the national picture, including Urdu menus and wallets, see the <Link href="/restaurant-pos-pakistan" className={GUIDE_LINK}>restaurant POS for Pakistan</Link> guide. The same PRA rules apply across Punjab, and there are pages for <Link href="/restaurant-pos-faisalabad" className={GUIDE_LINK}>Faisalabad</Link>, <Link href="/restaurant-pos-gujranwala" className={GUIDE_LINK}>Gujranwala</Link>, <Link href="/restaurant-pos-sialkot" className={GUIDE_LINK}>Sialkot</Link> and <Link href="/restaurant-pos-multan" className={GUIDE_LINK}>Multan</Link>.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Punjab Revenue Authority" title="PRA sales tax: one rate for card, another for cash" />
        <GuideText className="mx-0 mt-8">
          <p>Punjab charges a lower sales tax on a restaurant bill paid digitally than on one paid in cash. According to reports of 1 and 3 July 2026 citing the Punjab Revenue Authority, from 1 July 2026 the rate on bills paid by debit or credit card, mobile wallet or QR code went up from 5% to 8%, while cash and other methods stay at 16%, under the Punjab Finance Act 2026. The sources are listed at the end of this page. <strong>Rates change with the budget, so check the current rate with PRA or your tax adviser before you set it up.</strong></p>
          <p>For the till, the important point is that one restaurant needs two rates at the same time, and the right one depends on the payment, not the dish. A system that only holds one rate either overcharges card customers or under-collects on cash.</p>
          <h3>How EasAlpha handles it</h3>
          <ul>
            <li><strong>Two rates, chosen per order.</strong> Add a card rate and a cash rate under tax settings. The cashier picks the rate for each order, or No Tax where it applies. Tie the card rate to your card and wallet payment accounts and it is only offered once one of those payments is chosen.</li>
            <li><strong>Inclusive or exclusive.</strong> Set per item or per category whether the menu price includes tax or has it added on top, so the printed menu and the bill agree.</li>
            <li><strong>The invoice reaches PRA.</strong> Invoices go to the authority your branch is registered with (FBR, PRA, SRB, KPRA or BRA) once your credentials are entered; we set up the connection with you. Until then a sandbox issues test numbers.</li>
            <li><strong>Outages do not lose invoices.</strong> Orders paid during load-shedding are queued and submitted when the line returns, and a status screen shows sent, accepted and failed.</li>
          </ul>
          <p>When a rate changes in a future budget, you edit it in one place in the admin. The <Link href="/fbr-pos-integration" className={GUIDE_LINK}>e-invoicing guide</Link> explains the filing step by step.</p>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading eyebrow="Lahore trade" title="Six things a Lahore till has to cope with" text="All of them on the till today, on the plans shown on the pricing page." />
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
          <FeatureRow eyebrow="Kitchen" title="The tandoor, the karahi and the chai counter, each with its own ticket" text="Every product belongs to a station. One order with a karahi, four naans and a doodh patti becomes three tickets on three screens or printers, each with a timer that turns amber, then red. When the table adds a raita, the kitchen gets a CHANGED ticket so nothing is made twice."
            bullets={["Stations with their own screen or printer", "Token screen for counter orders with a sound when ready", "Printed kitchen tickets as the fallback when the line is down"]}
            shot={SHOTS.kitchen} caption="Kitchen display" href="/kitchen-display-system" hrefLabel="How the kitchen display works" />
          <FeatureRow flip eyebrow="Close of day" title="Know the night's takings before you lock up" text="Each cashier closes a shift with a blind count, and the Z report shows cash, card and wallets with any over or short. The Grand Report ties sales, discounts, tax and payments together for the day, so card sales and the tax on them can be checked before the day is locked."
            bullets={["Opening cash, cash in and out, blind close", "Day close that locks the business day", "27 reports with CSV and PDF export"]}
            shot={SHOTS.grand} caption="Grand Report" />
        </div>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Your first week" title="Getting a Lahore restaurant live" />
        <GuideText className="mx-0 mt-8">
          <h3>Day one: menu and till</h3>
          <p>Import the menu from Excel or CSV, with Urdu names beside the English if you like, and add deals with their choice groups. Install the desktop till from the <Link href="/download" className={GUIDE_LINK}>download page</Link> on the counter PC and connect an ESC/POS receipt printer and a cash drawer.</p>
          <h3>Day two: tax and payments</h3>
          <p>Add the card and cash tax rates and switch on the payment methods you take. Enter the PRA registration details for the branch when you have them; until then the sandbox shows cashiers how the invoice number will appear on the receipt.</p>
          <h3>Rest of the week: kitchen, riders and stock</h3>
          <p>Pair a tablet as the kitchen screen, give riders their pairing code and, on Pro, add recipes so ingredients come off stock with each order. The <Link href="/restaurant-inventory-software" className={GUIDE_LINK}>inventory guide</Link> shows how.</p>
          <p>Starter is {price(0)} a month, Pro {price(1)} and Business {price(2)}, with no setup fee and no per-order fees. Tax invoices and the kitchen display need Pro, which also covers a second branch, in Lahore or anywhere else; three or more branches need Business. The full comparison is on the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link> and every feature is on the <Link href="/features" className={GUIDE_LINK}>features page</Link>.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Sources" title="Sources, checked 6 Dec 2026" text="Tax rates as reported on these dates. Check the current rate before you rely on it." />
        <ol className="mt-8 max-w-3xl list-decimal space-y-2 pl-5 text-[15px] text-slate-700 marker:text-[#FF7A1A]">
          {SOURCES.map((s) => (
            <li key={s.href}><a href={s.href} target="_blank" rel="noopener" className={GUIDE_LINK}>{s.label}</a></li>
          ))}
        </ol>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About EasAlpha in Lahore" text="PRA rates, invoices, load-shedding, late nights and our office." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Ring up your first Lahore order today" text={`Add your menu, set the card and cash rates and take a test order on the PC you already have. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/contact", label: "Visit or book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
