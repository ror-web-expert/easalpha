import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { Bike, Layers, MapPin, Percent, Pizza, Scale, Timer } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "pizza-pos-system";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Pizza POS system for pizza shops and delivery", description: "Pizza POS system for pizza shops: sizes, crusts and toppings with their own prices, deals with choices, delivery zones, riders and dough costed per pie.", path: `/${SLUG}` });

const FAQ = [
  { q: "How do I set up pizza sizes, crusts and toppings?", a: "Each pizza is one product with its sizes as variants, such as small, medium and large, each with its own price. Crusts go in a required modifier group where the cashier must pick exactly one, and toppings go in an optional group with a maximum if you want one. Every modifier carries its own price, so stuffed crust or extra cheese adds the right amount to the bill." },
  { q: "Can a deal let the customer choose the pizzas and the drink?", a: "Yes. A deal is built from fixed items and choice groups. Two medium pizzas and a 1.5 litre drink can be one deal where the cashier picks which two pizzas and which drink. The kitchen sees each pizza as its own line, stock deducts each item's own recipe, and a deal can be limited to a number of units so it shows Sold Out when they are gone." },
  { q: "Does it support half-and-half pizzas?", a: "Not yet. A pizza with two different halves priced and costed per half is not available in EasAlpha today. Most shops that sell them now ring them up as a separate product, such as a Half and Half Large, with its own price and recipe, and write the two flavours in the order note for the kitchen." },
  { q: "Can delivery cost more than takeaway?", a: "Yes. A product can have a different price per order type, so a large pizza can be priced higher on delivery than at the counter. Delivery zones add their own charge and minimum order on top, matched from the area in the customer's address." },
  { q: "How is cheese costed when a customer adds extra?", a: "Each size can have its own recipe, so a large pizza deducts more dough, sauce and cheese than a small one. A modifier such as extra cheese can deduct its own stock item, for example 40 g of mozzarella, so the stock and the food cost both include it." },
  { q: "Does it work for pizza shops outside Pakistan?", a: "Yes. Pick any three-letter currency, set your own VAT or sales tax as inclusive or exclusive, and pay for the plan in US dollars from $13.87 a month. FBR and PRA invoices only apply to branches in Pakistan." },
];

const POINTS = [
  { icon: Pizza, tile: TILE_ORANGE, title: "Sizes, crusts and toppings", text: "Sizes as variants with their own prices. Crust as a required choice, toppings as an optional group with a maximum. The cashier builds a pizza in one sheet without leaving the order screen." },
  { icon: Layers, tile: TILE_NAVY, title: "Deals that ask the right question", text: "Two mediums and a drink, a family box or a midweek lunch deal: fixed items plus choice groups, a deal price, and a unit limit that turns into Sold Out on the till." },
  { icon: Percent, tile: TILE_ORANGE, title: "Price per order type", text: "One menu, three prices if you want them: dine-in, takeaway and delivery. Promotions run by date and time, such as a Tuesday offer or a coupon code from a flyer." },
  { icon: MapPin, tile: TILE_NAVY, title: "Delivery zones", text: "Areas grouped into zones, each with a delivery charge and a minimum order. The zone is matched from the address, so the charge is the same whichever cashier takes the call." },
  { icon: Bike, tile: TILE_ORANGE, title: "Riders and their cash", text: "Assign a rider from the till. The rider app shows each step from picked up to delivered, and the cash each rider collects is settled against his orders at the end of the shift." },
  { icon: Scale, tile: TILE_NAVY, title: "Dough and cheese costed", text: "Dough as a sub-recipe made in batches with a cost per kg, a recipe per size, and toppings that deduct their own stock. The food cost of every pizza is a number you can check." },
];

export default function PizzaPosSystemPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Pizza POS system" title="A pizza POS system for the counter, the oven and the bikes"
        text="A pizza shop sells the same few bases in hundreds of combinations, most of them on the phone and most of them going out on a bike. EasAlpha puts sizes, crusts and toppings in one sheet, builds deals with choices, prices delivery by zone and costs every pie from its dough up."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.till} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={Timer} title="One sheet" text="size, crust and toppings" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="What a pizza shop needs" title="Many combinations, thin margins, most orders on the road" />
        <GuideText className="mx-0 mt-8">
          <p>On paper a pizza menu is short. In practice a single item can be ordered in three sizes, on two or three crusts, with any of a dozen extra toppings, and then sold inside a deal that bundles it with a second pizza, garlic bread and a drink. A till that treats each of those combinations as a separate button soon has hundreds of buttons. A till that does not price them properly gives away stuffed crust and extra cheese every night.</p>
          <p>The other half of the job happens after the order is taken. The phone rings, the address has to be checked against the areas you deliver to, the oven has to know what to make first, and a rider has to leave with the right boxes and come back with the right cash. Meanwhile the cost of cheese moves with the market, and a shop that does not watch it can sell more pizzas each month and still make less.</p>
          <p>EasAlpha handles a pizza menu with the tools it already has: variants for sizes, modifier groups for crusts and toppings, deals with choice groups, prices per order type, delivery zones, riders and recipes that deduct stock. It runs restaurants across Pakistan with FBR and PRA invoices, and it works in any currency for pizza shops in other countries. Every screen is listed on the <Link href="/features" className={GUIDE_LINK}>features page</Link>.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="On the till" title="Six things a pizza POS has to do well" text="All six are in the product today." />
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
          <FeatureRow eyebrow="Menu" title="One product per pizza, not one button per combination" text="Set up Chicken Tikka Pizza once. Its sizes are variants with their own prices. A Crust group is required with exactly one choice, so a pizza cannot reach the oven without one. A Toppings group is optional, with a price on each topping and a maximum if you want to stop a twelve-topping order. The same groups attach to every pizza, so a price change on extra cheese is made once."
            bullets={["Variants for size, each with its own price and recipe", "Required and optional modifier groups with minimum and maximum picks", "Online on or off per menu, category and item"]}
            shot={SHOTS.catalog} caption="Product catalog" />
          <FeatureRow flip eyebrow="Delivery" title="From the phone call to the doorstep" text="Type the customer's phone number and their last order repeats in one tap. The delivery zone and its charge come from the address. The order goes to the oven, the cashier assigns a rider, and the rider app moves through picked up, on the way, arrived and delivered. Marking it delivered does not close the order by itself, so the cash still has to come back to the counter."
            bullets={["Delivery zones with a charge and a minimum order", "Rider app installed from a link, paired with a code", "Cash per rider, float and settlement at shift end"]}
            shot={SHOTS.orders} caption="Orders" href="/restaurant-delivery-software" hrefLabel="How delivery and riders work" />
          <FeatureRow eyebrow="Food cost" title="Know what a large pizza really costs" text="Make dough a sub-recipe: flour, water, yeast, oil and salt, with a batch yield, so the system knows the cost per kg. Record each production batch and the dough goes into stock. A large pizza's recipe then takes its dough, sauce, cheese and box, and a topping modifier takes its own stock item. When the order completes, the ingredients come off stock, and the food cost percent per item shows against your target."
            bullets={["Sub-recipes with yield and cost per kg, production batches", "Packaging such as boxes deducted only on takeaway and delivery", "Actual against theoretical cheese use between two counts"]}
            shot={SHOTS.stock} caption="Stock in hand" href="/restaurant-inventory-software" hrefLabel="How recipe costing works" />
        </div>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Running it" title="Setting up a pizza shop on EasAlpha" />
        <GuideText className="mx-0 mt-8">
          <h3>1. Build the menu around groups</h3>
          <p>Start with the modifier groups, not the pizzas: a Crust group, a Toppings group, a Dips group. Then add each pizza with its sizes as variants and attach the groups. Deals come last, because they pick from pizzas that already exist. A menu of twenty pizzas usually takes an afternoon, and a spreadsheet import saves typing the names and prices.</p>
          <h3>2. Set delivery zones and order-type prices</h3>
          <p>List the areas you deliver to, group them into zones and give each zone its charge and minimum order. If delivery prices differ from the counter, add them per order type. Pair each rider&apos;s phone with a code; the rider app installs from a link and needs no app store.</p>
          <h3>3. Put the oven on a screen</h3>
          <p>Give pizzas, sides and drinks their own stations so the oven sees only what it bakes. Each ticket has a timer that turns amber, then red, and an order changed after it was sent arrives as a CHANGED ticket. If the screen goes down, tickets print on the kitchen printer instead. The <Link href="/kitchen-display-system" className={GUIDE_LINK}>kitchen display guide</Link> covers the details.</p>
          <h3>4. Install the till and pick a plan</h3>
          <p>Install the desktop till from the <Link href="/download" className={GUIDE_LINK}>download page</Link> on the counter PC and connect the receipt printer and cash drawer. It keeps selling when the internet drops and syncs when it returns. Pro covers riders, the kitchen display, inventory with recipes and your own ordering site; Business adds Foodpanda orders, loyalty and more branches. Prices are on the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link>, with no per-order fees, and every plan starts with {TRIAL_DAYS} days free.</p>
          <h3>What is not there yet</h3>
          <p>Half-and-half pizzas, with each half priced and costed on its own, are not available yet. If you sell them, set up a separate product for each size with an average price and recipe, and put the two flavours in the order note.</p>
        </GuideText>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About EasAlpha for pizza shops" text="Sizes, deals, delivery and food cost." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Set up your best-selling pizza tonight" text={`Add its sizes, crusts and toppings, build one deal and send a test order to the oven screen. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/contact", label: "Book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
