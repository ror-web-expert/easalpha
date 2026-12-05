import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { Bike, Calculator, ChefHat, Globe, Package, ShoppingBag, Smartphone } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "cloud-kitchen-pos";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Cloud kitchen POS for delivery-only restaurants", description: "Cloud kitchen POS for delivery-only restaurants: your own ordering site and app, Foodpanda orders in the same kitchen queue, riders, packaging and food cost.", path: `/${SLUG}` });

const FAQ = [
  { q: "What does a cloud kitchen POS need that a normal POS does not?", a: "A delivery-only kitchen has no counter and no tables, so it needs orders from every channel in one queue, riders and their cash, packaging costed per order, and the real margin after each platform's commission. A dine-in POS does those things as extras; for a cloud kitchen they are the whole business." },
  { q: "Can I run several virtual brands from one kitchen?", a: "Not as separate brands yet. EasAlpha has one ordering site, one set of receipts and one name per account, so it cannot show two brands to customers as if they were different restaurants. What works today is one account with each brand as its own menu or category, sharing the kitchen, the stock and the riders. If each brand must have its own website and receipts, it needs its own account, and stock is then kept separately for each." },
  { q: "Do Foodpanda orders come into the same kitchen screen?", a: "Yes, on the Business plan. Foodpanda orders arrive by webhook as delivery orders, can be accepted automatically, and go to the kitchen stations like any other order. Each one carries the commission percent you set, and a report shows gross sales, refunds, commission and net for the period." },
  { q: "Do I pay commission on my own website orders?", a: "No. Each account gets its own ordering website and an installable customer app on its own subdomain, with a custom domain on the Business plan. Orders from it carry no commission and no per-order fee; you pay only the monthly plan." },
  { q: "How is packaging costed?", a: "Packaging is a consumable deducted per order type. A delivery order can take a box, a bag and cutlery, while a dine-in order takes none. The cost goes into stock and food cost, so the true cost of a delivered meal includes its box." },
  { q: "Can I take phone orders as well?", a: "Yes. A phone order is entered on the till as a delivery order with the phone source, so reports separate it from website and platform orders. Type the customer's number and their last order repeats in one tap, which saves time with regulars who order the same meal every week." },
  { q: "What hardware does a cloud kitchen need?", a: "A PC or laptop for the till and orders, a receipt printer, a screen or printer for each kitchen station and the riders' own phones. The rider app installs from a link. Most cloud kitchens start with one PC and one kitchen tablet." },
];

const POINTS = [
  { icon: Globe, tile: TILE_ORANGE, title: "Your own ordering site", text: "An ordering website and an installable customer app on your own subdomain, a custom domain on Business, and no commission on the orders it brings in." },
  { icon: ShoppingBag, tile: TILE_NAVY, title: "Foodpanda in the same queue", text: "Platform orders land beside your own as delivery orders, accepted automatically if you choose, with the commission recorded on each order." },
  { icon: ChefHat, tile: TILE_ORANGE, title: "Stations, not a counter", text: "Grill, fryer and packing each see only their own tickets with timers. A changed order reaches the station as a CHANGED ticket before the wrong box goes out." },
  { icon: Bike, tile: TILE_NAVY, title: "Riders you can account for", text: "Rider assignment, status steps from picked up to delivered, cash per rider, a float with a statement and settlement at the end of each shift." },
  { icon: Package, tile: TILE_ORANGE, title: "Packaging per order type", text: "Boxes, bags, sauce cups and cutlery deducted on delivery orders only, so packaging is counted in stock and in food cost rather than guessed." },
  { icon: Calculator, tile: TILE_NAVY, title: "Food cost per dish", text: "Recipes deduct ingredients when an order completes, and the food cost percent per dish shows against your target, so a dish that loses money after commission is easy to spot." },
];

export default function CloudKitchenPosPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Cloud kitchen POS" title="A cloud kitchen POS for kitchens that only deliver"
        text="A delivery-only kitchen lives on three numbers: orders per hour, minutes from ticket to rider, and what is left after commission and packaging. EasAlpha brings your own website orders and Foodpanda into one kitchen queue, sends riders out with a clear record of their cash, and costs every dish with its box."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.storefrontDesktop} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={Smartphone} title="No commission" text="on your own site's orders" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="What a delivery-only restaurant needs" title="No dining room, so every order has to travel well" />
        <GuideText className="mx-0 mt-8">
          <p>A cloud kitchen, also called a ghost kitchen or a dark kitchen, cooks only for delivery. There is no front of house to smooth over a mistake: the customer meets the food when it is already cold or already wrong. Orders come from the kitchen&apos;s own website, from Foodpanda, from regulars who phone or message, and they all compete for the same grill and the same riders.</p>
          <p>The money is just as unforgiving. A platform takes a share of each order, the box and bag cost real money, and riders carry cash that has to come back. A dish that looks profitable on the menu can lose money once commission and packaging are taken off, and without a system that counts both, the owner only finds out at the end of the month.</p>
          <p>EasAlpha puts every channel into one orders list and one kitchen queue, tracks the commission on platform orders, deducts packaging by order type and settles each rider&apos;s cash at the end of the shift. It runs in rupees with FBR and PRA invoices in Pakistan, and in any currency for delivery kitchens elsewhere. The <Link href="/features" className={GUIDE_LINK}>features page</Link> lists every screen.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="In the kitchen" title="Six things ghost kitchen software has to cover" text="All six work on one account today." />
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
          <FeatureRow eyebrow="Ordering" title="Your own website and app, without the commission" text="Every account gets an ordering website on its own subdomain that customers can install on their phone like an app. The menu is the same one the till uses, with online ordering switched on or off per menu, category and item, so a dish that has run out comes off the site in one click. Orders arrive in the same list as Foodpanda and phone orders, tagged with their source, and go to the kitchen once accepted."
            bullets={["Ordering website and installable customer app per restaurant", "Custom domain on the Business plan", "Delivery zones with a charge and a minimum order"]}
            shot={SHOTS.storefrontDesktop} caption="Ordering website" />
          <FeatureRow flip eyebrow="Riders" title="Every bike, every rupee" text="The cashier or dispatcher assigns a rider to each ready order. The rider app moves through picked up, on the way, arrived and delivered, or failed with a reason. A delivered status never closes the order by itself, so cash on delivery still has to be handed in. Each rider has a float that can be issued, returned and adjusted, and the whole lot is settled at the end of the shift against the orders he carried."
            bullets={["Rider app installed from a link, paired with a code", "Cash per rider and float with a statement", "Settlement at shift end, delivery riders report"]}
            shot={SHOTS.orders} caption="Orders" href="/restaurant-delivery-software" hrefLabel="How delivery and riders work" />
          <FeatureRow eyebrow="Margin" title="Food cost after the box and the commission" text="Recipes take each dish's ingredients off stock when the order completes, and packaging comes off by order type. Food cost percent shows per dish against your target. Foodpanda's commission is recorded on each platform order and shown in its own report, and the profit and loss carries it, so you see the margin per channel rather than one blended number."
            bullets={["Recipe deduction on completion, with a safety net", "Packaging per order type in stock and food cost", "Foodpanda report with gross, refunds, commission and net"]}
            shot={SHOTS.deduction} caption="Deduction Health" href="/restaurant-inventory-software" hrefLabel="How recipe costing works" />
        </div>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Running it" title="Setting up a cloud kitchen, and running more than one brand" />
        <GuideText className="mx-0 mt-8">
          <h3>1. Menu, recipes and packaging</h3>
          <p>Import the menu, add a recipe to each dish, and set the packaging each order type uses. Recipes can wait until the second week if you want to start selling first; the food cost numbers start from the day they are added.</p>
          <h3>2. Open the ordering site and connect Foodpanda</h3>
          <p>Switch on online ordering, set the delivery zones and share the link. On Business, connect Foodpanda with your commission percent and choose whether its orders are accepted automatically. The <Link href="/restaurant-delivery-software" className={GUIDE_LINK}>delivery guide</Link> covers the whole flow from order to settlement.</p>
          <h3>3. Kitchen stations and riders</h3>
          <p>Give each station a screen or a printer and pair each rider&apos;s phone. Install the desktop app from the <Link href="/download" className={GUIDE_LINK}>download page</Link> on the dispatch PC; it keeps taking phone orders and printing tickets when the internet drops, and the <Link href="/offline-pos-system" className={GUIDE_LINK}>offline guide</Link> explains what waits for the line.</p>
          <h3>4. Several brands from one kitchen</h3>
          <p>EasAlpha does not yet run several virtual brands as separate brands with their own websites, names and receipts from one account. The workaround most kitchens use is one account with a menu or category per brand, so each brand&apos;s dishes are grouped, reported apart in the category report, and share one stock, one kitchen queue and one set of riders. Customers then see one ordering site with each brandCustomers then see one ordering site with each brand as a section.apos;s dishes in their own category. If a brand needs its own site and receipts, give it its own account; its stock and reports are then kept apart.</p>
          <h3>5. Choose a plan</h3>
          <p>Pro covers the ordering site, riders, the kitchen display and inventory with recipes. Business adds Foodpanda orders, a custom domain, loyalty and more branches. Prices in rupees and dollars are on the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link>, with no per-order fees, and every plan starts with {TRIAL_DAYS} days free.</p>
        </GuideText>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About EasAlpha for cloud kitchens" text="Channels, brands, riders and margin." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Take your first direct order this week" text={`Open your ordering site, set the delivery zones and send a test order through to the kitchen and a rider. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/contact", label: "Book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
