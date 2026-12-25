import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { Citrus, Clock, CupSoda, Hash, IceCreamCone, Scale, Timer } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "juice-shop-pos";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Juice shop POS for juice and ice cream shops", description: "Juice shop POS for juice bars and ice cream parlours: sizes and add-ons in two taps, token numbers, fruit costed per glass, waste by reason and a quick close.", path: `/${SLUG}` });

const FAQ = [
  { q: "How do I set up glass sizes and add-ons?", a: "Each juice or shake is one product with its sizes as variants, such as regular and large, each with its own price. Add-ons such as a scoop of ice cream, dry fruit, honey or extra fruit go in a modifier group with a price each. The cashier taps the drink, the size and any add-ons, and the line is on the order." },
  { q: "Can I see how much fruit goes into each glass?", a: "Yes, on Pro and Business. Give each size a recipe, such as 300 g of mango and 100 ml of milk for a large mango shake. When the order completes, the fruit comes off stock and the food cost percent shows per item. An add-on can deduct its own stock item too, so a scoop of ice cream is counted." },
  { q: "Does it work as an ice cream shop POS?", a: "Yes. Single, double and triple scoops can be variants, cone or cup a required choice, and toppings and sauces an optional group with prices. Tubs and family packs are ordinary products, and a barcode on a packed item can be scanned at the till." },
  { q: "How does the customer know their order is ready?", a: "Each order has a token number on the receipt. A screen facing the customers shows the tokens being made and the tokens ready, with a sound when one turns ready, so the counter does not have to shout over the blender." },
  { q: "How do I record fruit that goes bad?", a: "Record it as waste with a reason, such as overripe or spoiled, and a quantity. Waste is reported separately, and the gap between what recipes say you used and what the stock count finds shows how much fruit is leaving without being sold." },
  { q: "What does closing the shift involve?", a: "The cashier counts the drawer and enters the cash. With blind close switched on, they do not see the expected figure first. The system shows over or short, prints a Z report of cash, card, wallets, discounts and voids, and the day can then be closed and locked." },
];

const POINTS = [
  { icon: CupSoda, tile: TILE_ORANGE, title: "Sizes and add-ons in two taps", text: "Glass sizes as variants with their own prices, add-ons such as ice cream, dry fruit and honey in a group with a price each. Favourites sit on the first screen." },
  { icon: IceCreamCone, tile: TILE_NAVY, title: "Scoops, cones and toppings", text: "Single, double or triple scoops, a required choice of cone or cup, and toppings and sauces priced one by one, so nothing goes over the counter free." },
  { icon: Hash, tile: TILE_ORANGE, title: "Token numbers", text: "A token on every receipt and a screen that shows what is being made and what is ready, with a chime, for a counter where twenty people wait at once." },
  { icon: Citrus, tile: TILE_NAVY, title: "Fruit costed per glass", text: "A recipe per size deducts the fruit, milk, sugar and the cup itself when the order completes, and the food cost percent per item shows against your target." },
  { icon: Scale, tile: TILE_ORANGE, title: "Waste you can see", text: "Overripe fruit and melted stock recorded as waste with a reason, then compared with what recipes say you should have used between two stock counts." },
  { icon: Clock, tile: TILE_NAVY, title: "A quick close", text: "Count the drawer, see over or short, print the Z report and close the day. A late night shift ends in minutes rather than with a calculator." },
];

export default function JuiceShopPosPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Juice shop POS" title="A juice shop POS for long summer evenings and short margins"
        text="A juice bar or an ice cream parlour sells hundreds of small orders a night from fruit that is fresh one day and waste the next. EasAlpha takes a shake with its size and add-ons in two taps, calls the token when it is ready, costs every glass from its fruit and closes the shift in minutes."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.till} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={Timer} title="Two taps" text="for a size and an add-on" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="What a juice shop needs" title="Speed at the counter, honesty in the fruit basket" />
        <GuideText className="mx-0 mt-8">
          <p>A juice shop is busiest when everyone else is: a hot evening, after Friday prayers, the hour after the cricket. The queue is long, the orders are small and nearly every one has a choice in it. A large mango shake with an extra scoop, two regular oranges without sugar, a falooda and a cone with chocolate sauce. If each of those takes the cashier more than a few seconds, the queue turns into a crowd and some of it walks away.</p>
          <p>The money is decided somewhere else, in the fruit. Mango, strawberry and pomegranate change price by the week and by the season, a box of fruit that sat one day too long becomes waste, and a heavy hand on the blender gives away margin one glass at a time. An ice cream parlour has the same problem with scoops: the size of a scoop decides whether a tub makes money. A shop that only counts sales cannot see any of this.</p>
          <p>EasAlpha does both jobs. The till is built for short, quick orders with sizes and add-ons, and the back office knows what each glass and each scoop should use, what was thrown away and what is missing. It runs juice and ice cream shops in Pakistan with tax invoices where needed, and in any currency elsewhere. The <Link href="/features" className={GUIDE_LINK}>features page</Link> has the full list.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="At the counter" title="Six things an ice cream shop POS should do" text="The same six cover a juice bar." />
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
          <FeatureRow eyebrow="The queue" title="Short orders, taken quickly" text="The best sellers sit at the top of the grid. A shake opens its size and add-on sheet, the cashier taps twice and it is on the order. F1 starts a new order, F2 searches and F8 opens payment, and cash, card and wallets can be mixed on one bill. The token prints on the receipt and appears on the customer screen. When the internet drops the till keeps selling and syncs later."
            bullets={["Favourites, keyboard shortcuts, hold and recall", "Token number on the receipt and the order-ready screen", "Works offline and syncs in order"]}
            shot={SHOTS.till} caption="Till" href="/offline-pos-system" hrefLabel="How offline selling works" />
          <FeatureRow flip eyebrow="Fruit and stock" title="What each glass should use, and what it did" text="A recipe per size says how much fruit, milk, sugar and ice a glass takes, with the cup and straw as packaging. Fruit bought by the crate or the kg is used by the gram through unit conversions. Stock is valued at weighted average cost, so a jump in the price of mango shows up in the food cost of every mango shake. Waste goes in with a reason, and a stock count shows actual against theoretical use."
            bullets={["Recipes per size, add-ons deducting their own stock", "Weighted average cost and purchase price history", "Waste with reasons, actual against theoretical"]}
            shot={SHOTS.stock} caption="Stock in hand" href="/restaurant-inventory-software" hrefLabel="How recipe costing works" />
          <FeatureRow eyebrow="The close" title="A shift that ends in minutes" text="Each cashier opens the shift with a float and records cash taken in or out during it. At the end they count the drawer, blind if you prefer, and the system shows over or short and prints a Z report. The day close locks the day so nobody edits yesterday's sales. Sales by hour show when the evening rush really starts, so the second blender and the extra cashier come in at the right time."
            bullets={["Opening float, cash in and out, blind close", "Z report per cashier with over or short", "Sales by hour and the sales calendar"]}
            shot={SHOTS.calendar} caption="Sales calendar" />
        </div>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Running it" title="Opening a juice or ice cream shop on EasAlpha" />
        <GuideText className="mx-0 mt-8">
          <p>A parlour that is mostly ice cream, with tubs by weight and a freezer to cost, has its own page: the <Link href="/ice-cream-shop-pos" className={GUIDE_LINK}>ice cream shop POS guide</Link>.</p>
          <h3>1. Menu with sizes and add-ons</h3>
          <p>Import the menu from a spreadsheet or type it in. Add glass sizes or scoop counts as variants, then an add-on group for extras and a required group for cone or cup. A summer menu or a winter menu of hot drinks and soups can be set to show on certain days and times.</p>
          <h3>2. Recipes for the fruit</h3>
          <p>Add each fruit and dairy item to stock with the unit you buy it in, then give each size a recipe. Start with the five best sellers; they are most of the fruit you buy. The <Link href="/restaurant-food-cost-formula" className={GUIDE_LINK}>food cost formula guide</Link> shows how to check the numbers by hand.</p>
          <h3>3. Till, printer and token screen</h3>
          <p>Install the desktop till from the <Link href="/download" className={GUIDE_LINK}>download page</Link> on the counter PC and connect the receipt printer and cash drawer. A spare screen or a TV facing the customers becomes the token screen. A barcode scanner is useful if you also sell packed tubs or bottled drinks.</p>
          <h3>4. Choose a plan</h3>
          <p>Starter covers two tills and riders with offline selling, receipts, customers and expenses. Pro adds inventory with recipes, the token and kitchen screens and tax invoices, which most juice and ice cream shops want once fruit cost matters. Business adds loyalty and vouchers for regulars, payroll and more branches. The <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link> lists every plan in rupees and dollars, with no per-order fees and {TRIAL_DAYS} days free. A shop with a seating area can add table QR cards too; the <Link href="/cafe-pos-system" className={GUIDE_LINK}>cafe guide</Link> covers that set-up.</p>
        </GuideText>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About EasAlpha for juice and ice cream shops" text="Sizes, fruit, tokens and the close." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Cost your best-selling shake tonight" text={`Add it with its sizes and add-ons, give it a recipe and see what each glass really costs. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/contact", label: "Book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
