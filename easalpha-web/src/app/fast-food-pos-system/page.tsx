import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { Bike, ChefHat, Hash, Layers, ShoppingBag, Timer, Zap } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "fast-food-pos-system";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Fast food POS system for QSR and takeaway", description: "Fast food POS for burger, shawarma and fried chicken counters: deals with choices, token screen, kitchen stations, riders, Foodpanda and offline selling.", path: `/${SLUG}` });

const FAQ = [
  { q: "How do deals with a choice of drink work?", a: "A deal has fixed items and choice groups. A Zinger Meal might be the burger and fries fixed, with a choice of any 345 ml drink. The cashier picks the drink when adding the deal, the kitchen sees each item, and stock deducts each item's own recipe. A deal can be limited to a number of units and shows Sold Out when they are gone." },
  { q: "Can the price be different for delivery and dine-in?", a: "Yes. A product can have a price per order type, so a burger can cost more on delivery than at the counter, and packaging can deduct only on takeaway and delivery orders." },
  { q: "How does the guest know their order is ready?", a: "Each order gets a token number on the receipt. A customer-facing screen shows tokens being prepared and tokens ready, with a sound when one turns ready, so the counter does not have to shout numbers." },
  { q: "Do Foodpanda orders come into the till?", a: "On the Business plan, Foodpanda orders arrive in EasAlpha as delivery orders, go to the kitchen like any other, and carry the commission percent, so reports show the margin after Foodpanda's cut rather than the menu price." },
  { q: "How are delivery riders and their cash handled?", a: "On Pro and Business, the cashier assigns a rider to a delivery order. The rider app shows the order, the address and the status steps. Cash collected is tracked per rider, and the rider's float and settlement close with the shift, so the money the rider brings back is checked against the orders they delivered." },
  { q: "Is it only for Pakistan?", a: "No. It runs in any currency with your own tax rates, and plans are billed in US dollars from $19 a month. In Pakistan it also issues FBR and PRA fiscal invoices and takes JazzCash, EasyPaisa and Raast." },
];

const POINTS = [
  { icon: Layers, tile: TILE_ORANGE, title: "Deals with choices", text: "Meals and family deals with fixed items and choice groups, a deal price, unit limits that turn into Sold Out, and promotions such as a midnight deal or a coupon code, applied by the till." },
  { icon: Zap, tile: TILE_NAVY, title: "Counter speed", text: "Big order type switch for dine-in, takeaway and delivery, favourites on the first screen, keyboard shortcuts, hold and recall, and split payment across cash, card and wallets." },
  { icon: Hash, tile: TILE_ORANGE, title: "Tokens and the ready screen", text: "Every order carries a token number. A second screen shows what is being prepared and what is ready, with a chime, so the counter stays quiet and orderly at rush hour." },
  { icon: ChefHat, tile: TILE_NAVY, title: "Stations in the kitchen", text: "The fryer, the grill and the drinks counter each see only their own items with a timer. CHANGED and CANCELLED tickets reach the station when an order is edited after it was sent." },
  { icon: Bike, tile: TILE_ORANGE, title: "Your own riders", text: "Delivery zones and charges, rider assignment from the till, status from picked up to delivered, cash per rider and the float settled at shift end." },
  { icon: ShoppingBag, tile: TILE_NAVY, title: "Online and Foodpanda", text: "Your own ordering site and app on your subdomain with no commission, plus Foodpanda orders on Business, all on the same kitchen screen and in the same reports." },
];

export default function FastFoodPosSystemPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Fast food POS system" title="A fast food POS system that keeps up with the Friday night rush"
        text="Burger joints, shawarma counters, fried chicken and pizza by the slice all win or lose on speed. EasAlpha takes the order in seconds, sends each item to the right station with a timer, calls the token when it is ready and handles the riders, all from one till that keeps going with no internet."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.kitchen} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={Timer} title="Timers" text="per ticket, per station" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="What a QSR needs" title="Volume, deals and delivery, without a mess at the counter" />
        <GuideText className="mx-0 mt-8">
          <p>A quick-service restaurant runs on three things at once: a counter that never stops, a kitchen that has to make the right thing in the right order, and deliveries leaving by bike or through Foodpanda. Most of the trouble in a busy fast food outlet comes from the gaps between those three: a deal the cashier rings up wrong, a changed order the fryer never hears about, a rider who comes back with less cash than he should.</p>
          <p>EasAlpha closes those gaps by keeping everything on one order. The deal is one line on the till but separate items in the kitchen and in stock. A change after the order was sent becomes a CHANGED ticket at the station. A delivery order carries its rider, its zone charge and its cash until the shift is settled. It is built for Pakistan&apos;s tax and payment rules, and it works in any currency for takeaways anywhere else. Every screen is listed on the <Link href="/features" className={GUIDE_LINK}>features page</Link>.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="On one till" title="What a fast food POS has to handle" text="Six jobs that happen at the same time during a rush." />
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
          <FeatureRow eyebrow="Orders" title="Every channel in one list" text="Counter, phone, delivery, your own website, QR tables and Foodpanda orders all land in the same orders list with their status, type, payment and rider. Filters answer the questions a manager asks at 11 pm: which deliveries are still out, which orders were cancelled and by whom, what is unpaid."
            bullets={["Filters by status, type, payment, rider and source", "Cancelled and modified orders report with the reason and the approver", "Voids and refunds need a manager PIN and are logged"]}
            shot={SHOTS.orders} caption="Orders" />
          <FeatureRow flip eyebrow="Stock" title="Buns, patties and oil that add up" text="Each burger's recipe deducts the bun, the patty, the cheese, the sauce and the box when the order completes. Waste goes in with a reason, and the gap between what you should have used and what you did shows up after each stock count, so a missing tray of chicken is a number, not a feeling."
            bullets={["Recipe deduction on completion, packaging per order type", "Waste with reasons, transfers between sections", "Actual against theoretical between two counts"]}
            shot={SHOTS.deduction} caption="Deduction Health" href="/restaurant-inventory-software" hrefLabel="How inventory works" />
          <FeatureRow eyebrow="Owner" title="Every branch from your phone" text="The dashboard shows today's sales, orders and expenses by branch, with charts by hour. Push notifications arrive with the daily summary, low and negative stock, a cash shortage at shift close and big voids, so an owner with three outlets knows what happened at each without phoning the managers."
            bullets={["Up to 20 branches on the Business plan", "Push alerts for the daily summary, low stock, cash short and big voids", "Grand Report of sales, discounts, tax and payments"]}
            shot={SHOTS.dashboard} caption="Dashboard" />
        </div>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Running it" title="Hardware, plans and the first day" />
        <GuideText className="mx-0 mt-8">
          <p>A fast food counter usually wants a touch terminal or a PC with a touch screen for the till, an ESC/POS thermal printer, a cash drawer, a tablet or a TV for each kitchen station, and a second screen facing customers for the tokens. The desktop app from the <Link href="/download" className={GUIDE_LINK}>download page</Link> runs on Windows, Linux and Mac, prints straight to USB and network printers, and runs a print server for tablets. When the internet drops the till keeps selling and the stations fall back to printed tickets; the <Link href="/offline-pos-system" className={GUIDE_LINK}>offline guide</Link> explains exactly what waits for the line.</p>
          <p>Pro is the plan most fast food outlets start on: up to 10 tills, the kitchen display, riders, inventory, online ordering and tax invoices. Business adds Foodpanda, loyalty and vouchers, payroll and more branches. Prices in rupees and dollars are on the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link>, and there are no per-order fees on any plan. The same till on a laptop runs a truck or a stall with no signal; the <Link href="/food-truck-pos" className={GUIDE_LINK}>food truck POS guide</Link> covers that set-up. In Pakistan, FBR and PRA invoices print on every receipt; the <Link href="/fbr-pos-integration" className={GUIDE_LINK}>FBR guide</Link> covers how.</p>
        </GuideText>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About EasAlpha for fast food" text="Deals, tokens, riders and Foodpanda." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Ring up your best-selling deal in ten minutes" text={`Add the deal, install the till and send a test order to the kitchen screen. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/contact", label: "Book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
