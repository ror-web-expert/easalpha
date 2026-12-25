import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { Barcode, CloudOff, Moon, ReceiptText, Scale, Sun, Thermometer } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { OFFICE_ADDRESS, PLANS, TRIAL_DAYS, formatMoney } from "@/components/site/site-helpers";

const SLUG = "restaurant-pos-multan";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Restaurant POS in Multan: PRA and sohan halwa", description: "Restaurant POS in Multan: PRA invoices at card and cash rates, sohan halwa by weight and barcode, stock that beats the heat, Ramzan nights and offline selling.", path: `/${SLUG}` });

const price = (i: number) => formatMoney(PLANS[i].pricePkrMinor, "PKR");

const FAQ = [
  { q: "What is the PRA sales tax rate for restaurants in Multan?", a: "Multan is in Punjab, so the Punjab Revenue Authority's rate applies. News reports of 1 and 3 July 2026, citing PRA, put it at 8% for bills paid by debit or credit card, mobile wallet or QR code, and 16% for cash, under the Punjab Finance Act 2026. Rates change with each budget, so check the current rate on the PRA website or with your tax adviser before you set it up." },
  { q: "Can I sell sohan halwa and sweets by weight?", a: "Yes. A scale that prints EAN-13 labels with the weight or the price inside the barcode works with the till: set the label's prefix and item digits once, and scanning a label adds the right product at the right quantity or price. A box of a fixed weight can carry its own barcode and scan as one item." },
  { q: "How do I keep track of what the heat spoils?", a: "Stock items can be marked to track expiry, so each delivery is received with its batch and expiry date and the batch to use first is on record. Anything that spoils is recorded as waste with a reason, and a stock count shows actual against theoretical use, item by item, so you can see what the summer is costing in milk, cream and fruit." },
  { q: "Can the menu change for mango season and Ramzan?", a: "Yes. Items and menus can be set to show on certain dates and times, so mango shakes appear when the season starts and the iftar deals show only in Ramzan. A business-day window keeps a night that runs past midnight, to sehri, as one trading day." },
  { q: "What happens to sales during load-shedding?", a: "The desktop till keeps selling, taking cash and printing receipts with no internet. Orders save on the device and sync in order when the connection returns; tax invoices for those orders are queued and submitted then. Put the till and printer on a UPS so the switch to the generator does not reboot them." },
  { q: "Is there an EasAlpha office in Multan?", a: `Our office is in Lahore, at ${OFFICE_ADDRESS}. Set-up in Multan is done remotely: send us your menu on WhatsApp, we import it and walk your staff through the till on a call. Support runs 24/7 on WhatsApp and email, in English and Urdu.` },
];

const TRADE = [
  { icon: Scale, tile: TILE_ORANGE, title: "Sweets sold by weight", text: "Sohan halwa, barfi and the rest of the sweet counter are sold by the kilo. A label-printing scale's EAN-13 labels, with the weight or price inside, scan straight onto the bill, and fixed-weight gift boxes carry their own barcode." },
  { icon: Barcode, tile: TILE_NAVY, title: "Packed boxes for visitors", text: "Visitors to the shrines and travellers on the motorway buy boxes to take home. Print label sheets with the name, price and barcode, scan a box at the till, and let a USB scanner do the counting on a busy evening." },
  { icon: Thermometer, tile: TILE_ORANGE, title: "Heat and stock", text: "Milk, cream, fruit and meat do not forgive a Multan afternoon. Track expiry per batch, record waste with a reason, and compare what recipes say you used with what the count finds, so spoilage is a number rather than a feeling." },
  { icon: Sun, tile: TILE_NAVY, title: "Mango season", text: "Menus and items can show by date and time, so the mango shakes and lassi flavours appear when the season starts and disappear when it ends, without anyone editing the menu at the counter." },
  { icon: Moon, tile: TILE_ORANGE, title: "Ramzan nights", text: "Iftar deals with choice groups, a rush that starts at one moment, and sehri trade well past midnight. The business-day window keeps the whole night as one trading day with one day close." },
  { icon: CloudOff, tile: TILE_NAVY, title: "Load-shedding", text: "The till keeps the menu, prices and staff PINs on the device. Orders, cash payments and receipts save locally and sync in order when the line returns, and tax invoices for those orders are queued until then." },
];

const SOURCES = [
  { label: "Profit by Pakistan Today, 1 July 2026: Punjab increases restaurant sales tax on digital payments to 8 percent", href: "https://profit.pakistantoday.com.pk/2026/07/01/punjab-increases-restaurant-sales-tax-on-digital-payments-to-8percent-from-today" },
  { label: "ProPakistani, 3 July 2026: Punjab increases restaurant card payment tax", href: "https://propakistani.pk/2026/07/03/punjab-increases-restaurant-card-payment-tax/" },
  { label: "Punjab Revenue Authority (check the current rate here)", href: "https://pra.punjab.gov.pk/" },
];

export default function RestaurantPosMultanPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Restaurant POS in Multan" title="A restaurant POS in Multan for PRA invoices, sweets by weight and the heat"
        text="Multan sells food by the kilo as much as by the plate, to the city and to the visitors who take a box home. Its restaurants deal with the Punjab Revenue Authority, a summer that spoils stock by the afternoon, a mango season, Ramzan nights that run to sehri and power that comes and goes. EasAlpha is POS software in Multan built for that mix."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.till} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={ReceiptText} title="PRA ready" text="card and cash rates per order" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="The city of saints and sweets" title="Why a Multan counter needs a scale as much as a till" />
        <GuideText className="mx-0 mt-8">
          <p>A restaurant in Multan is often a sweet shop and a bakery as well, and the sweet counter sells by weight. Sohan halwa goes out by the kilo and in boxes, to families, to visitors to the shrines and to travellers who stop on the way through. The same business may run a restaurant floor behind the counter, a tandoor and a delivery bike. Then there is the weather: a summer that turns milk and fruit by the afternoon, followed by a mango season the whole city waits for.</p>
          <p>That asks a few specific things of POS software in Multan: a till that reads a scale label and a box barcode as easily as it takes a plate order, stock records that know about expiry and waste, menus that change with the season, a business day that stretches to sehri in Ramzan, and a counter that does not stop when the electricity does. Sales tax on restaurant services here is the Punjab Revenue Authority&apos;s, with a rate that depends on how the guest pays. This page covers each of these. For the national picture, including Urdu menus and wallets, see the <Link href="/restaurant-pos-pakistan" className={GUIDE_LINK}>restaurant POS for Pakistan</Link> guide.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Punjab Revenue Authority" title="PRA sales tax in Multan: one rate for card, another for cash" />
        <GuideText className="mx-0 mt-8">
          <p>Punjab charges a lower sales tax on a restaurant bill paid digitally than on one paid in cash. According to reports of 1 and 3 July 2026 citing the Punjab Revenue Authority, from 1 July 2026 the rate on bills paid by debit or credit card, mobile wallet or QR code went up from 5% to 8%, while cash and other methods stay at 16%, under the Punjab Finance Act 2026. The sources are listed at the end of this page. <strong>Rates change with the budget, so check the current rate with PRA or your tax adviser before you set it up.</strong></p>
          <p>A business that is part sweet shop and part restaurant should ask its adviser how each side of the counter is treated. The till can hold a different rate per item or category and put the right one on each order.</p>
          <h3>How EasAlpha handles it</h3>
          <ul>
            <li><strong>Two rates, chosen per order.</strong> Add a card rate and a cash rate under tax settings. The cashier picks the rate for each order, or No Tax where it applies. Tie the card rate to your card and wallet payment accounts and it is only offered once one of those payments is chosen.</li>
            <li><strong>Inclusive or exclusive, per item or category.</strong> Set whether a price includes tax or has it added on top, so the price card on the sweet counter and the bill agree.</li>
            <li><strong>The invoice reaches PRA.</strong> Invoices go to the authority your branch is registered with once your credentials are entered; we set up the connection with you. Until then a sandbox issues test numbers.</li>
            <li><strong>Outages do not lose invoices.</strong> Orders paid during load-shedding are queued and submitted when the line returns, and a status screen shows sent, accepted and failed.</li>
          </ul>
          <p>The <Link href="/fbr-pos-integration" className={GUIDE_LINK}>e-invoicing guide</Link> explains the filing step by step.</p>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading eyebrow="Multan trade" title="Six things a Multan till has to cope with" text="All of them on the till today, on the plans shown on the pricing page." />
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
          <FeatureRow eyebrow="Stock in the heat" title="Know what the summer is costing you" text="Stock items bought by the kilo or the crate are used by the gram through unit conversions, and each delivery updates the weighted average cost. Items marked for expiry are received with a batch and date, so the batch to use first is on record. Waste goes in with a reason, and a stock count shows actual against theoretical use for every item, so a jump in spoiled cream in June shows as a number on a screen."
            bullets={["Expiry tracked per batch on goods received", "Waste with reasons, actual against theoretical", "Food cost percent per item against a target"]}
            shot={SHOTS.stock} caption="Stock in hand" href="/restaurant-inventory-software" hrefLabel="How inventory works" />
          <FeatureRow flip eyebrow="Seasons" title="See the mango season and Ramzan in the numbers" text="The sales calendar compares every day of the month, and sales by hour show when the iftar rush really starts, so the second cashier and the extra packer come in at the right time. Item reports show which sweets sell with which, and the Grand Report ties sales, discounts, tax and payments together for the day before it is locked."
            bullets={["Sales by hour, day, category and item", "Sales calendar across the month", "27 reports with CSV and PDF export"]}
            shot={SHOTS.calendar} caption="Sales calendar" />
        </div>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Your first week" title="Getting a Multan restaurant or sweet shop live" />
        <GuideText className="mx-0 mt-8">
          <h3>Day one: menu, scale and till</h3>
          <p>Import the menu from Excel or CSV, with Urdu names beside the English if you like. Add the sweets as items sold by weight and set the scale label format once. Install the desktop till from the <Link href="/download" className={GUIDE_LINK}>download page</Link> on the counter PC and connect an ESC/POS receipt printer, a cash drawer and a USB barcode scanner. The <Link href="/bakery-pos-system" className={GUIDE_LINK}>bakery POS guide</Link> covers scales, labels and batches in detail.</p>
          <h3>Day two: tax and payments</h3>
          <p>Add the card and cash tax rates and switch on the payment methods you take: cash, card, JazzCash, EasyPaisa, Raast QR and bank transfer. Enter the PRA registration details for the branch when you have them; until then the sandbox shows cashiers how the invoice number will appear.</p>
          <h3>Rest of the week: stock, seasons and the kitchen</h3>
          <p>On Pro, add the stock items with expiry tracking where it matters and recipes for the best sellers. Set the seasonal items to show by date. Pair a tablet as the kitchen screen for the restaurant side.</p>
          <p>Starter is {price(0)} a month, Pro {price(1)} and Business {price(2)}, with no setup fee and no per-order fees. Tax invoices, inventory and the kitchen display need Pro, which also covers a second branch; three or more branches need Business. The full comparison is on the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link> and every feature is on the <Link href="/features" className={GUIDE_LINK}>features page</Link>.</p>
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
          <SectionHeading align="left" eyebrow="Questions" title="About EasAlpha in Multan" text="PRA rates, sweets by weight, the heat, seasons and support." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Weigh out your first Multan order today" text={`Add your menu and your sweets, set the card and cash rates and take a test order on the PC you already have. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/contact", label: "Book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
