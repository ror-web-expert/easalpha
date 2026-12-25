import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { Barcode, Gift, Hash, IceCreamCone, Snowflake, Trash2 } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "ice-cream-shop-pos";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Ice cream shop POS system for parlours", description: "Ice cream shop POS for parlours: scoops, cones and toppings in a few taps, tubs by barcode or weight, freezer stock costed per scoop and melt counted as waste.", path: `/${SLUG}` });

const FAQ = [
  { q: "How do I set up scoops, cones and toppings?", a: "Each flavour or sundae is one product with single, double and triple scoop as variants, each with its own price. Cone or cup is a required modifier group, so the cashier has to pick one before the item goes on the order, and toppings and sauces are an optional group priced one by one. A family pack or a one-litre tub is an ordinary product with a barcode." },
  { q: "Can I sell tubs by weight?", a: "Yes. A scale that prints EAN-13 labels with the weight or the price inside the barcode works with the till: set the label's prefix and item digits once, and scanning a label adds the right product at the right quantity or price. Packed tubs with a normal barcode are scanned the same way." },
  { q: "How do I know what a scoop costs me?", a: "On Pro and Business, give each flavour a recipe per scoop, such as 90 g of the tub, plus the cone or cup and the napkin, and give toppings their own stock items. When the order completes, the stock comes off and the food cost percent shows per item against your target, so a tub bought by the five litres is costed by the scoop." },
  { q: "What about ice cream that melts or goes off?", a: "Record it as waste with a reason, such as melted, freezer failure or expired, and a quantity. Waste is reported separately, and a stock count shows actual use against what the recipes say you should have used, so a freezer that keeps losing stock shows up as a number rather than a feeling." },
  { q: "How does the customer know their order is ready?", a: "Each order carries a token number on the receipt. A screen facing the customers shows tokens being made and tokens ready, with a sound when one turns ready, so the counter stays quiet on a summer evening when twenty people are waiting." },
  { q: "Can I run a loyalty card for regulars?", a: "Loyalty points and vouchers are on the Business plan. Customers earn points on each paid order and redeem them for a reward you define, and vouchers can be printed in batches with a value, a minimum spend and an expiry date, for a school holiday promotion or a tenth scoop free." },
  { q: "Does the till keep working when the internet drops?", a: "Yes, on every plan. The till keeps the menu, prices and staff PINs on the device, takes orders and cash, prints receipts and closes the shift with no internet, then syncs in order when the connection returns." },
];

const POINTS = [
  { icon: IceCreamCone, tile: TILE_ORANGE, title: "Scoops, cones and toppings", text: "Single, double or triple as variants, cone or cup as a required choice, toppings and sauces priced one by one, so nothing goes over the counter free." },
  { icon: Barcode, tile: TILE_NAVY, title: "Tubs by barcode or by weight", text: "Family packs and litre tubs scan by barcode. A scale label with the weight or price inside the EAN-13 scans straight onto the bill for ice cream sold loose." },
  { icon: Hash, tile: TILE_ORANGE, title: "Token numbers", text: "A token on every receipt and a screen that shows what is being made and what is ready, with a chime, for the evening when the queue reaches the door." },
  { icon: Snowflake, tile: TILE_NAVY, title: "Freezer stock costed per scoop", text: "A recipe per flavour deducts grams from the tub with each scoop, plus the cone or cup. The food cost percent per item shows against your target as tub prices change." },
  { icon: Trash2, tile: TILE_ORANGE, title: "Melt and waste you can see", text: "Melted, spoiled or expired stock recorded with a reason, then compared with what the recipes say you should have used between two counts." },
  { icon: Gift, tile: TILE_NAVY, title: "Regulars and promotions", text: "Loyalty points, voucher batches and happy-hour promotions on Business, and a seasonal menu that switches on and off by date and time without retyping anything." },
];

export default function IceCreamShopPosPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Ice cream shop POS" title="An ice cream shop POS system for the summer rush and the freezer"
        text="An ice cream parlour sells hundreds of small orders a night, every one with a choice in it, from stock that melts if the power or the planning fails. EasAlpha takes a double scoop in a cup with two toppings in a few taps, calls the token when it is ready, costs every scoop from the tub and closes the shift in minutes."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.till} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={IceCreamCone} title="Few taps" text="scoops, cone, toppings" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="What a parlour needs" title="Speed at the counter, and a clear view into the freezer" />
        <GuideText className="mx-0 mt-8">
          <p>An ice cream parlour is a quiet shop until it is not. On a hot evening, after school, or when a cricket match ends, the queue forms all at once, and nearly every order has a decision in it: two scoops or three, cone or cup, which two flavours, chocolate sauce or sprinkles, and a litre tub of mango to take home. If each of those takes the cashier more than a few seconds the queue becomes a crowd, and a crowd at an ice cream counter does not wait long.</p>
          <p>The money is decided in the freezer. A five-litre tub makes money or loses it depending on the size of the scoop, the number of samples handed over the counter, and how much is thrown away when a flavour stops selling or the power goes off overnight. A shop that counts sales but not scoops cannot see any of that.</p>
          <p>EasAlpha does both jobs. The till is built for short orders with sizes and add-ons, and the back office knows what each scoop should use, what was wasted and what is missing. It runs parlours in Pakistan with tax invoices where needed, and in any currency elsewhere. A shop that also blends shakes and juices is covered in the <Link href="/juice-shop-pos" className={GUIDE_LINK}>juice shop guide</Link>, and the full product is on the <Link href="/features" className={GUIDE_LINK}>features page</Link>.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="At the counter" title="Six things an ice cream parlour POS should do" text="All of them on the till today." />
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
          <FeatureRow eyebrow="The queue" title="A double scoop in a cup with two toppings, in a few taps" text="The best-selling flavours sit at the top of the grid. Tapping one opens its sheet: the number of scoops, cone or cup, then toppings and sauces, and it is on the order. F1 starts a new order, F2 searches and F8 opens payment, and cash, card and wallets can be mixed on one bill. The token prints on the receipt and appears on the customer screen, and when the internet drops the till keeps selling and syncs later."
            bullets={["Variants for scoops, a required cone or cup group, priced toppings", "Token number on the receipt and the order-ready screen", "Works offline and syncs in order"]}
            shot={SHOTS.till} caption="Till" href="/offline-pos-system" hrefLabel="How offline selling works" />
          <FeatureRow flip eyebrow="The freezer" title="What each scoop should use, and what the freezer says" text="A recipe per flavour says how many grams a scoop takes from the tub, with the cone, cup, spoon and napkin as packaging. Tubs bought by the five litres are used by the gram through unit conversions, and stock is valued at weighted average cost, so a price rise on a tub shows in the food cost of every scoop. Melted or expired stock goes in as waste with a reason, and a stock count shows actual against theoretical use."
            bullets={["Recipes per scoop, toppings deducting their own stock", "Weighted average cost and purchase price history", "Waste with reasons, actual against theoretical"]}
            shot={SHOTS.stock} caption="Stock in hand" href="/restaurant-inventory-software" hrefLabel="How recipe costing works" />
          <FeatureRow eyebrow="The close" title="A long summer shift that ends in minutes" text="Each cashier opens the shift with a float and records cash taken in or out. At the end they count the drawer, blind if you prefer, and the system shows over or short and prints a Z report of cash, card, wallets, discounts and voids. Sales by hour show when the evening really starts, so the second scooper comes in at the right time, and the sales calendar shows which days of the month carried the shop."
            bullets={["Opening float, cash in and out, blind close", "Z report per cashier with over or short", "Sales by hour and the sales calendar"]}
            shot={SHOTS.calendar} caption="Sales calendar" />
        </div>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Running it" title="Opening an ice cream parlour on EasAlpha" />
        <GuideText className="mx-0 mt-8">
          <h3>1. Flavours, scoops and toppings</h3>
          <p>Import the menu from a spreadsheet or type it in. Add scoop counts as variants, a required group for cone or cup, and an optional group for toppings and sauces with a price each. Sundaes and shakes are products of their own. A summer menu and a winter menu of hot desserts can be set to show on certain dates and times.</p>
          <h3>2. Tubs and the scale</h3>
          <p>Give packed tubs and family packs their barcodes so they scan at the till. If you sell ice cream loose, set up the scale&apos;s EAN-13 label format once, and the weight or price in the label prices the item on the bill.</p>
          <h3>3. Recipes for the freezer</h3>
          <p>Add each tub flavour, cone, cup and topping to stock in the unit you buy it, then give each scoop size a recipe. Start with the five flavours that sell most; they are most of the freezer. The <Link href="/restaurant-food-cost-formula" className={GUIDE_LINK}>food cost formula guide</Link> shows how to check the figures by hand.</p>
          <h3>4. Till, printer and token screen</h3>
          <p>Install the desktop till from the <Link href="/download" className={GUIDE_LINK}>download page</Link> on the counter PC and connect the receipt printer, cash drawer and barcode scanner. A spare screen or a TV facing the customers becomes the token screen.</p>
          <h3>5. Choose a plan</h3>
          <p>Starter covers two tills and riders with offline selling, receipts, customers and expenses. Pro adds inventory with recipes, the token and kitchen screens and tax invoices, which most parlours want once the freezer is costed. Business adds loyalty and vouchers for regulars, payroll and more branches. The <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link> lists every plan in rupees and dollars, with no per-order fees and {TRIAL_DAYS} days free.</p>
        </GuideText>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About EasAlpha for ice cream parlours" text="Scoops, tubs, the freezer, tokens and the close." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Cost your best-selling flavour tonight" text={`Add it with its scoops and toppings, give it a recipe and see what each scoop really costs. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/contact", label: "Book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
