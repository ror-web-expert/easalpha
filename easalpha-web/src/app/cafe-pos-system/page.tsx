import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { Coffee, Gift, Keyboard, QrCode, Repeat, Timer, Wifi } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "cafe-pos-system";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Cafe POS (EPOS) system for coffee shops", description: "Cafe POS (EPOS) for coffee shops: sizes and add-ons in two taps, loyalty and vouchers, QR table ordering, recipe costing per cup and a till that works offline.", path: `/${SLUG}` });

const FAQ = [
  { q: "How fast is a coffee order on the till?", a: "A regular order is the drink, its size and its add-ons from one modifier sheet, then pay: a handful of taps. Favourite items sit at the top of the grid, F1 starts a new order, F2 searches and F8 opens payment, and a customer's last order repeats in one tap from their phone number." },
  { q: "Can I charge for oat milk, extra shots and syrups?", a: "Yes. Modifier groups hold the choices with their own prices, such as a size group (small, regular, large) and an extras group (extra shot, oat milk, caramel syrup). A group can be required or optional with a minimum and maximum, and the ingredients an add-on uses come off stock with the order." },
  { q: "Does it have a loyalty programme?", a: "Loyalty points and vouchers are on the Business plan. Customers earn points on each paid order and redeem them for a reward you define; vouchers can be printed in batches or made one per customer with a value, a minimum spend and an expiry date." },
  { q: "Can guests order from the table?", a: "Yes, on Pro and Business. Each table has a QR card. A guest scans it, sees your menu, orders and can call the waiter or ask for the bill. The order reaches the till for a cashier to accept, then goes to the kitchen or the bar station like any other." },
  { q: "Does the cafe POS work outside Pakistan?", a: "Yes. The business currency is any three-letter code (USD, GBP, AED, EUR and so on), tax rates are yours to set as inclusive or exclusive VAT or sales tax, and plans are billed in US dollars from $13.87 a month. FBR and PRA invoicing are only switched on for businesses in Pakistan." },
  { q: "What hardware do I need?", a: "A Windows, Mac or Linux PC or a touch terminal for the till, an ESC/POS receipt printer on USB or the network, and optionally a cash drawer, a barcode scanner and a tablet for the bar's ticket screen. You can start on a laptop you already own." },
];

const POINTS = [
  { icon: Coffee, tile: TILE_ORANGE, title: "Sizes and add-ons in one sheet", text: "Variants for size, modifier groups for milk, shots, syrups and toppings, each with its own price. Required groups make the cashier pick before the item is added, so a latte never goes out without a size." },
  { icon: Keyboard, tile: TILE_NAVY, title: "Built for the morning queue", text: "Favourites at the top of the grid, a search on F2, keyboard shortcuts for every main action, hold and recall for the guest who forgot their wallet, and split payment across cash, card and wallet." },
  { icon: Repeat, tile: TILE_ORANGE, title: "Regulars served by name", text: "Type a phone number and the customer's last order repeats in one tap. Their order history and balance are on the customer page, with WhatsApp receipts if they want them." },
  { icon: Gift, tile: TILE_NAVY, title: "Loyalty and vouchers", text: "Points per order, rewards you choose, voucher batches with value, minimum spend and expiry, and promotions such as a happy hour on cold drinks from 3 to 5 pm, all applied by the till itself." },
  { icon: QrCode, tile: TILE_ORANGE, title: "QR table ordering", text: "A QR card per table for guests who want to order a second round without queuing. The cashier accepts it, the bar sees it, and the table's running bill stays open until they pay." },
  { icon: Wifi, tile: TILE_NAVY, title: "No internet, no problem", text: "The till sells, takes cash and prints with the line down, and syncs in order when it comes back. A cafe on a shared building connection never has to turn customers away." },
];

export default function CafePosSystemPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Cafe POS system" title="A cafe POS system for the morning rush and the slow afternoon"
        text="Coffee shops live on speed at the counter and regulars who come back. EasAlpha puts sizes and add-ons in one sheet, remembers each regular's order, runs loyalty and vouchers, costs every cup from its recipe, and keeps selling when the internet does not."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.till} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={Timer} title="Seconds" text="from order to receipt" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="What a cafe needs" title="Fast at the counter, careful with the margins" />
        <GuideText className="mx-0 mt-8">
          <p>A cafe sells many small orders with a lot of variation. One customer wants a large flat white with oat milk and an extra shot, the next wants two iced lattes and a croissant warmed up, and the one after that has a loyalty card and a voucher. A POS that makes the cashier hunt through screens for each choice costs a minute per order, and at eight in the morning that minute is the queue out of the door.</p>
          <p>The money side is just as particular. A cup of coffee is mostly milk, beans, the cup and the lid, and the margin depends on what the barista actually pours. Without recipe costing a cafe knows its sales but not which drinks make money. EasAlpha handles both: a till built for speed and a back office that knows what each cup costs. It is the same product that runs restaurants across Pakistan, set up for the way a cafe serves, and it works in any currency for coffee shops anywhere else. The full list of what it does is on the <Link href="/features" className={GUIDE_LINK}>features page</Link>.</p>
          <h3>A cafe EPOS, if that is the word you use</h3>
          <p>In the UK and Ireland the same thing is usually called a cafe EPOS system, or a coffee shop EPOS: electronic point of sale, the till plus the software behind it. EasAlpha is that EPOS. The till runs on a Windows, Mac or Linux PC or touch screen you already own, prints to any ESC/POS receipt printer, takes VAT as inclusive or exclusive at your own rates, and bills in US dollars outside Pakistan. The <Link href="/restaurant-epos-system" className={GUIDE_LINK}>restaurant EPOS guide</Link> covers the UK set-up in detail.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="At the counter" title="Six things a coffee shop POS has to get right" text="Each one is on the till today, not on a roadmap." />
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
          <FeatureRow eyebrow="Cost per cup" title="Know which drinks make money" text="Give each drink a recipe: grams of coffee, millilitres of milk, the cup, the lid and the sleeve. Add-ons deduct their own ingredients too, so an extra shot takes more coffee and oat milk takes oat milk. When the order completes the ingredients come off stock, and the food cost percent shows per item, red when it passes your target."
            bullets={["Recipes per drink and per add-on, packaging per order type", "Food cost percent per item against a target you set", "Actual against theoretical usage between two stock counts"]}
            shot={SHOTS.stock} caption="Stock in hand" href="/restaurant-inventory-software" hrefLabel="How recipe costing works" />
          <FeatureRow flip eyebrow="Bar and kitchen" title="Drinks to the bar, food to the kitchen" text="Each product belongs to a station. A drink goes to the bar's screen or printer and a toastie goes to the kitchen's, from the same order, each with a timer. When an order changes after it was sent, the station gets a CHANGED ticket so nobody makes the old version."
            bullets={["Stations such as Bar, Kitchen and Pastry, with their own screen or printer", "Timers that turn amber, then red", "Order-ready screen with the guest's token number"]}
            shot={SHOTS.kitchen} caption="Kitchen display" href="/kitchen-display-system" hrefLabel="How the kitchen display works" />
          <FeatureRow eyebrow="Reports" title="The hour that pays the rent" text="Sales by hour show when the queue really forms, so rotas follow it. The sales calendar compares every day of the month, item reports show what sells with what, and each cashier's shift closes with a Z report of cash, card, wallets, discounts and voids."
            bullets={["Sales by hour, day, category and item", "Z report per cashier with over or short", "27 reports with CSV and PDF export"]}
            shot={SHOTS.calendar} caption="Sales calendar" />
        </div>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Getting started" title="From an empty account to the first cup" />
        <GuideText className="mx-0 mt-8">
          <h3>1. Bring in the menu</h3>
          <p>Import the menu from Excel or CSV, or type it in with the quick-add screen. Add sizes as variants and add-ons as modifier groups, and put a photo on the items guests point at. A seasonal menu can switch on and off by date and time.</p>
          <h3>2. Install the till</h3>
          <p>Install the desktop app from the <Link href="/download" className={GUIDE_LINK}>download page</Link> on the counter PC, pair it with a code, and connect the receipt printer and cash drawer. A second till or a tablet for the bar pairs the same way.</p>
          <h3>3. Set tax and payment methods</h3>
          <p>Add your tax rate as inclusive or exclusive, and switch on the payment methods you take: cash, card, bank transfer, and in Pakistan JazzCash, EasyPaisa and Raast. Cash rounding to the nearest coin or note is a setting, shown on the receipt.</p>
          <h3>4. Choose a plan</h3>
          <p>Starter covers two tills and riders with offline selling, customers and expenses. Pro adds the kitchen display, tables, QR ordering, inventory with recipes and tax invoices, which is what most cafes want. Business adds loyalty, vouchers, payroll and more branches. The numbers are on the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link>, in rupees and dollars, and every plan starts with {TRIAL_DAYS} days free.</p>
        </GuideText>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About EasAlpha for cafes" text="Speed, add-ons, loyalty and hardware." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Pour the first one on the house" text={`Set up your menu with sizes and add-ons, install the till and ring up a test order today. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/contact", label: "Book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}

