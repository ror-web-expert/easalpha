import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { Barcode, CakeSlice, CalendarClock, Factory, Scale, Tags, Trash2 } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "bakery-pos-system";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Bakery POS system with barcodes and scales", description: "Bakery POS for bakeries and sweet shops: barcode scanning, scale labels by weight or price, label printing, production batches, waste and recipe costing.", path: `/${SLUG}` });

const FAQ = [
  { q: "Can I sell sweets and biscuits by weight?", a: "Yes. A scale that prints EAN-13 labels with the weight or the price inside the barcode works with the till: set the label's prefix and item digits once, and scanning a label adds the right product at the right quantity or price." },
  { q: "Does it print barcode labels for packed items?", a: "Yes. Each product can carry one or more barcodes, and the admin prints label sheets with the product name, price and barcode. A packet of rusks scanned at the till adds itself to the order, and a USB barcode scanner works without any setup because it types like a keyboard." },
  { q: "How do I track what the bakery produced each morning?", a: "Production batches record what was made from what: 20 kg of dough into so many loaves, a sponge base into cakes. The ingredients come out of stock, the finished goods go in, and the cost per kilogram or per piece comes from the sub-recipe and its yield." },
  { q: "Can I record expiry dates?", a: "Stock items can be marked to track expiry. Each delivery is then received with its batch number and expiry date, which stay on the goods received note and the stock documents, so the batch to use first is on record." },
  { q: "What about unsold items at the end of the day?", a: "Record them as waste with a reason, such as Expired or Damaged, or move them to another section. Waste reports show the value thrown away by item and reason, so the morning bake can follow what actually sells." },
  { q: "Does it work for a bakery outside Pakistan?", a: "Yes. Any currency, your own VAT or sales tax rates, and plans billed in US dollars from $13.87 a month. FBR and PRA invoicing switch on only for businesses in Pakistan." },
];

const POINTS = [
  { icon: Barcode, tile: TILE_ORANGE, title: "Scan and go", text: "USB and camera barcode scanning on the till, several barcodes per product, and pack sizes in the code, so a box of six and a single scan as different quantities of the same item." },
  { icon: Scale, tile: TILE_NAVY, title: "Scale labels", text: "EAN-13 labels from a weighing scale with the weight or price embedded. The till reads the item code and the value, so mithai by the kilo and loose biscuits price themselves." },
  { icon: Tags, tile: TILE_ORANGE, title: "Label printing", text: "Print barcode label sheets for packed goods from the admin panel, with name and price, for products you pack yourself." },
  { icon: Factory, tile: TILE_NAVY, title: "Production batches", text: "Turn flour, butter and sugar into dough and dough into loaves, with sub-recipes, yields and the cost per kilogram or per piece worked out for you." },
  { icon: CalendarClock, tile: TILE_ORANGE, title: "Batches and expiry", text: "Items that expire are received with a batch number and expiry date, kept on every stock document for that delivery." },
  { icon: Trash2, tile: TILE_NAVY, title: "Waste that is counted", text: "End-of-day waste by item and reason, at cost, in its own report, so the gap between baked and sold becomes something you can manage." },
];

export default function BakeryPosSystemPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Bakery POS system" title="A bakery POS system that knows what you baked and what you sold"
        text="Bakeries and sweet shops sell packed goods by barcode, loose items by weight and fresh bakes by the piece, all from the same counter. EasAlpha scans and weighs at the till, records each morning's production from its recipe, and shows the waste that the till alone never sees."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.stock} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={CakeSlice} title="By weight" text="or by the piece" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="What a bakery needs" title="Three ways of selling at one counter" />
        <GuideText className="mx-0 mt-8">
          <p>A bakery counter is a small shop, a weighing station and a cafe at the same time. Rusks, cake rusks and biscuits come in packets with barcodes. Mithai, nimko and cookies are weighed on a scale that prints a label. Cakes, pastries, patties and bread are counted by the piece, and some customers want tea and a slice to eat in. A restaurant POS that only knows menu buttons makes the cashier type weights by hand, and a retail POS that only knows barcodes cannot follow a recipe.</p>
          <p>Behind the counter the bakery has a second job that a till never sees: production. Each morning flour, butter, sugar and eggs become dough, sponges and fillings, and those become what goes on the shelf. If that step is not recorded, stock is wrong by lunchtime and nobody knows what a kilogram of barfi really costs. EasAlpha covers both. It is the same system that runs restaurants across Pakistan, so dine-in, takeaway and delivery are there when you need them, and it runs in any currency for bakeries outside Pakistan. The full feature list is on the <Link href="/features" className={GUIDE_LINK}>features page</Link>.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="At the counter and behind it" title="What a bakery POS has to do" text="Each of these is in the product today." />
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
          <FeatureRow eyebrow="Catalog" title="Packets, loose items and fresh bakes in one menu" text="Each product carries its price, photo, category and barcodes. Weighed items are set up once with the scale's label format; packed items get their own barcodes or printed labels. Favourites keep the fresh items on the first screen, where the cashier needs them, and the search finds anything else."
            bullets={["Several barcodes per product, including pack sizes", "Price- or weight-embedded scale labels", "Import the catalog from Excel or CSV"]}
            shot={SHOTS.catalog} caption="Product catalog" />
          <FeatureRow flip eyebrow="Costing" title="What a kilogram of barfi really costs" text="Sub-recipes have a yield and a cost per kilogram: a batch of khoya, a sponge base, a cream filling. Finished items use those sub-recipes, so a change in the price of milk or sugar flows through to the food cost of every item that uses it, updated by weighted average cost on each delivery."
            bullets={["Sub-recipes with yield and cost per kg", "Weighted average cost on each goods receipt", "Food cost percent per item against your target"]}
            shot={SHOTS.stock} caption="Stock in hand" href="/restaurant-inventory-software" hrefLabel="How recipe costing works" />
          <FeatureRow eyebrow="Suppliers" title="Flour, ghee and boxes on account" text="Purchase orders go from draft to received, goods received notes update stock and cost, and each supplier has a ledger with what you owe, aging and payments by method. Purchase returns settle as a credit note or a cash refund."
            bullets={["Purchase orders and goods received notes", "Supplier ledger, aging and numbered payments", "Demand buckets that suggest what to reorder"]}
            shot={SHOTS.supplier} caption="Supplier ledger" />
        </div>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Running it" title="Hardware and plans for a bakery" />
        <GuideText className="mx-0 mt-8">
          <p>A bakery counter needs a PC or touch terminal for the till, an ESC/POS receipt printer, a cash drawer and a USB barcode scanner; a label-printing scale is optional and works through its barcodes, so no special driver is needed. The desktop app is on the <Link href="/download" className={GUIDE_LINK}>download page</Link> for Windows, Linux and Mac. Sales, cash and printing carry on with the internet down, as the <Link href="/offline-pos-system" className={GUIDE_LINK}>offline guide</Link> explains, which matters for a shop that opens at six in the morning.</p>
          <p>Starter covers a single counter with barcodes, customers and khata. Inventory, recipes, production and tax invoices are on Pro, which most bakeries choose; Business adds more branches, loyalty and payroll for a bakery chain. Prices in rupees and dollars are on the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link>, and every plan starts with {TRIAL_DAYS} days free.</p>
        </GuideText>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About EasAlpha for bakeries" text="Weights, labels, production and expiry." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Scan your first packet today" text={`Import your products, plug in the scanner and ring up a sale in minutes. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/contact", label: "Book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
