import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { CreditCard, Globe, Monitor, Percent, Printer, Wifi } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { PLANS, TRIAL_DAYS, formatMoney } from "@/components/site/site-helpers";

const SLUG = "restaurant-epos-system";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Restaurant EPOS system for cafes and takeaways", description: "Restaurant EPOS system for UK cafes, coffee shops and pizza shops: runs on your own PC, prints to any receipt printer, handles VAT your way and sells offline.", path: `/${SLUG}` });

const usd = (i: number) => formatMoney(PLANS[i].priceUsdMinor, "USD");

const FAQ = [
  { q: "What is the difference between EPOS and POS?", a: "Nothing that matters. EPOS, electronic point of sale, is the usual term in the UK and Ireland; POS is the same thing everywhere else. Both mean the till and the software behind it: taking orders, payments, receipts, the kitchen, stock and reports." },
  { q: "Does the EPOS run on my own hardware?", a: "Yes. The till is a desktop app for Windows, macOS and Linux, so an existing PC, laptop or touch screen works. It prints to any ESC/POS receipt printer on USB or the network and opens a cash drawer connected to the printer. There is no proprietary terminal to buy and no licence per device." },
  { q: "How is VAT handled?", a: "You set your own rates and whether each item or category is priced inclusive or exclusive of tax, so a takeaway and an eat-in price can carry different treatment. The receipt shows the tax lines. The Pakistani FBR and PRA invoicing is switched off for businesses outside Pakistan." },
  { q: "Can it take card payments?", a: "Card payments go through the card machine from your own bank or provider, and the cashier records the card payment on the till, split with cash if the guest wants. EasAlpha is not a payment processor and has no integrated card terminal, so the amount is keyed on your machine." },
  { q: "Does the till work when the broadband drops?", a: "Yes, on every plan. The till keeps the menu, prices and staff PINs on the device, takes orders and cash, prints receipts and kitchen tickets and closes the shift with no internet, then syncs in order when the connection returns. The kitchen screen needs the connection; printed kitchen tickets are the fallback." },
  { q: "What does it cost in the UK?", a: `Plans are billed in US dollars outside Pakistan: Starter ${usd(0)}, Pro ${usd(1)} and Business ${usd(2)} a month, or ten months' price for a year. There is no contract, no setup fee and no per-order fee, and every plan starts with ${TRIAL_DAYS} days free with no card.` },
  { q: "Where is EasAlpha based, and what about support?", a: "EasAlpha is built in Lahore, Pakistan, and sold anywhere. Support runs 24 hours a day on WhatsApp and email in English, which for a UK restaurant means someone answers during the evening service as well as in the morning." },
];

const POINTS = [
  { icon: Monitor, tile: TILE_ORANGE, title: "Your own PC or touch screen", text: "A desktop till for Windows, macOS and Linux. Install it on the PC behind the counter, enable touch for a terminal screen, or run it in kiosk mode so the counter shows nothing else." },
  { icon: Printer, tile: TILE_NAVY, title: "Any receipt printer", text: "ESC/POS printers on USB or the network, 58 or 80 mm paper, a cash drawer on the printer's kick port, and a print server so a tablet can print through the till." },
  { icon: Percent, tile: TILE_ORANGE, title: "VAT your way", text: "Rates you set, inclusive or exclusive per item or category, shown as tax lines on the receipt. Any three-letter currency, so the same account runs in pounds, euros or dollars." },
  { icon: Wifi, tile: TILE_NAVY, title: "Sells with the broadband down", text: "Orders, cash, receipts, kitchen tickets and the shift close all work offline and sync in order later. A cafe on a flaky shared connection never has to turn a customer away." },
  { icon: CreditCard, tile: TILE_ORANGE, title: "Your own card machine", text: "Keep the card terminal your bank gives you and record the payment on the till, split with cash where needed. No processing agreement and no percentage of every sale." },
  { icon: Globe, tile: TILE_NAVY, title: "No contract", text: "Monthly or yearly plans in US dollars, cancelled from the account at any time. No setup fee, no per-order fee, no hardware lock-in, and a free trial with no card." },
];

export default function RestaurantEposSystemPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Restaurant EPOS system" title="A restaurant EPOS system that runs on your own till and keeps selling offline"
        text="An EPOS for cafes, coffee shops, pizza shops and restaurants that installs on the PC you already have, prints to any receipt printer, handles VAT the way you price, and does not stop when the broadband does. Software only, billed monthly, no contract."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.till} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={Monitor} title="Your PC" text="Windows, Mac or Linux" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="EPOS, explained" title="What a restaurant EPOS should do, and what it should not cost" />
        <GuideText className="mx-0 mt-8">
          <p>EPOS is the UK word for the till and the software behind it. A good restaurant EPOS takes the order quickly with its sizes and extras, sends each item to the right part of the kitchen, takes payment, prints the receipt with the VAT shown, and feeds stock, staff and the accounts without anyone typing the day&apos;s sales into a spreadsheet. The buying question is rarely whether a system can do those things; it is what you have to sign up to in order to get them.</p>
          <p>Many EPOS packages come as a bundle: their own terminals, their own card processing with a percentage of every sale, and a contract to match. EasAlpha is software only. The till installs on a Windows, macOS or Linux PC or touch screen you already own, prints to any ESC/POS printer, records card payments made on your own bank&apos;s machine, and keeps working when the broadband drops. The back office in the same account covers the kitchen, stock with recipes, double-entry accounts, customer accounts and payroll. Plans are billed monthly in US dollars with no contract. EasAlpha is built in Lahore, Pakistan, and sold in any country; this page is written for the way a UK cafe or restaurant organises itself. The full list is on the <Link href="/features" className={GUIDE_LINK}>features page</Link>.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="The till" title="Six things to check in any EPOS for cafes and restaurants" text="EasAlpha's answer to each, as the product stands today." />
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
          <FeatureRow eyebrow="Coffee shop EPOS" title="A flat white with oat milk and an extra shot, in a few taps" text="Sizes are variants and extras are modifier groups with their own prices, so a drink and its choices go on the order from one sheet. Favourites sit at the top of the grid, a regular's last order repeats from their phone number, and a loyalty programme with points and vouchers runs on the till itself on the Business plan. Each drink can carry a recipe, so the cost of a cup follows the price of milk and beans."
            bullets={["Variants and modifier groups, required or optional", "Favourites, keyboard shortcuts, hold and recall", "Recipe costing per drink on Pro and Business"]}
            shot={SHOTS.till} caption="Till" href="/cafe-pos-system" hrefLabel="The cafe guide" />
          <FeatureRow flip eyebrow="Pizza shop EPOS" title="Sizes, crusts and toppings priced in one sheet, then to the oven" text="A pizza is one product with its sizes as variants, the crust as a required choice and toppings as priced extras, and a deal bundles two pizzas and a drink at a set price. Each item belongs to a kitchen station, so the oven and the fryer each get their own ticket with a timer. Delivery zones with their own charges and a rider app cover the collection and delivery trade."
            bullets={["Deals with choice groups and sold-out limits", "Kitchen tickets per station, printed or on a screen", "Delivery zones, riders and your own ordering site"]}
            shot={SHOTS.kitchen} caption="Kitchen display" href="/pizza-pos-system" hrefLabel="The pizza guide" />
          <FeatureRow eyebrow="Back office" title="Stock, accounts and staff in the same account as the till" text="Recipes deduct ingredients as orders complete and show food cost per dish against a target. Purchase orders and supplier ledgers, double-entry accounts with a trial balance and balance sheet, customer accounts with credit limits, and attendance with payroll all sit behind the same login, so the figures tie out without a spreadsheet in between."
            bullets={["Recipes, waste and actual against theoretical", "Chart of accounts, journal vouchers, profit and loss", "Attendance, payroll, advances and tips on Business"]}
            shot={SHOTS.stock} caption="Stock in hand" href="/restaurant-inventory-software" hrefLabel="How inventory works" />
        </div>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Honest limits" title="What this EPOS does not do" />
        <GuideText className="mx-0 mt-8">
          <p>EasAlpha has no integrated card terminal, so the amount is keyed on your bank&apos;s machine and recorded on the till; the trade-off is that you keep whichever provider gives you the best rate and sign nothing with us. The kitchen display needs the connection to the server, so while the broadband is down stations work from printed kitchen tickets, which the till prints with no internet. There is no built-in payroll tax table for PAYE; a deduction can be added as a component, but your payroll provider or accountant keeps the tax side. The <Link href="/offline-pos-system" className={GUIDE_LINK}>offline guide</Link> lists exactly what works without the line and what waits for it.</p>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Getting started" title="From an empty account to the first receipt" />
        <GuideText className="mx-0 mt-8">
          <h3>1. Set the currency and VAT</h3>
          <p>Choose GBP, EUR or any other three-letter currency, add your VAT rates and set each item or category as inclusive or exclusive. Cash rounding is a setting if you want it.</p>
          <h3>2. Bring in the menu</h3>
          <p>Import products, categories and prices from Excel or CSV, or type them in with the quick-add screen. Add sizes as variants and extras as modifier groups, and put a photo on the items guests point at.</p>
          <h3>3. Install the till</h3>
          <p>Install the desktop app from the <Link href="/download" className={GUIDE_LINK}>download page</Link> on the counter PC, pair it with a code and connect the receipt printer and cash drawer. A tablet for the kitchen or for table orders pairs the same way.</p>
          <h3>4. Choose a plan</h3>
          <p>Starter ({usd(0)} a month) covers two tills and riders with offline selling, receipts, customers and expenses. Pro ({usd(1)}) adds the kitchen display, tables, QR ordering, inventory with recipes and online ordering, which is what most cafes and pizza shops want. Business ({usd(2)}) adds loyalty, vouchers, payroll and more branches. Yearly plans cost ten months, there is no contract or per-order fee, and every plan starts with {TRIAL_DAYS} days free. The <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link> has every limit side by side.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About EasAlpha as an EPOS" text="Hardware, VAT, cards, broadband and price." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Try the EPOS on the PC behind your counter" text={`Install the till, import your menu and ring up a test order with the broadband off. ${TRIAL_DAYS} days free, no card, no contract.`} secondary={{ href: "/download", label: "Download the till" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
