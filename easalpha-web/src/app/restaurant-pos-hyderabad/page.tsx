import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { Bike, BookOpen, CloudOff, Moon, ReceiptText, Scale, Store } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { OFFICE_ADDRESS, PLANS, TRIAL_DAYS, formatMoney } from "@/components/site/site-helpers";

const SLUG = "restaurant-pos-hyderabad";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Restaurant POS in Hyderabad: SRB and delivery", description: "Restaurant POS in Hyderabad, Sindh: SRB invoices at card and cash rates, sweets by weight and barcode, delivery, late nights and offline selling.", path: `/${SLUG}` });

const price = (i: number) => formatMoney(PLANS[i].pricePkrMinor, "PKR");

const FAQ = [
  { q: "What is the SRB sales tax rate for restaurants in Hyderabad?", a: "Hyderabad is in Sindh, so the Sindh Revenue Board's rate applies. As reported in July 2025, Sindh restaurants charge 15% on bills paid in cash and 8% on bills paid digitally (card, mobile wallet or QR), and SRB has let some restaurants whose POS is integrated with its system charge the full rate on digital payments too. Rates and rules change, so confirm the current position with SRB or your tax adviser before you set it up." },
  { q: "Does EasAlpha send invoices to SRB?", a: "Yes. Invoices go to the authority your branch is registered with (FBR, PRA, SRB, KPRA or BRA) once your credentials are entered; we set up the connection with you. Until then a sandbox issues test numbers so cashiers can see the receipt. Tax invoices are on the Pro and Business plans." },
  { q: "Can I sell cakes, biscuits and sweets by weight at the same till?", a: "Yes. A scale that prints EAN-13 labels with the weight or the price inside the barcode works with the till: set the label's prefix and item digits once, and scanning a label adds the right product at the right quantity or price. Packed items carry their own barcodes, and the admin prints label sheets with name, price and barcode." },
  { q: "We have an outlet in Hyderabad and one in Karachi. Can one account handle both?", a: "Yes, on Business. Both are in Sindh, so both file to SRB, each with its own registration. Menus, stock and reports stay in one account with per-branch prices where you need them, and staff see only the branches they work at." },
  { q: "What happens to sales during load-shedding?", a: "The desktop till keeps selling, taking cash and printing receipts with no internet. Orders save on the device and sync in order when the connection returns; tax invoices for those orders are queued and submitted then. Put the till and printer on a UPS so the switch to the generator does not reboot them." },
  { q: "Is there an EasAlpha office in Hyderabad?", a: `Our office is in Lahore, at ${OFFICE_ADDRESS}. Set-up in Hyderabad is done remotely: send us your menu on WhatsApp, we import it and walk your staff through the till on a call. Support runs 24/7 on WhatsApp and email, in English and Urdu.` },
];

const TRADE = [
  { icon: Scale, tile: TILE_ORANGE, title: "Bakeries and sweet shops by weight", text: "Rabri, mithai, biscuits and cakes sold by the kilo from a label-printing scale, and packed boxes with their own barcodes, scanned at the same till that takes the restaurant's plate orders." },
  { icon: Store, tile: TILE_NAVY, title: "A counter and a floor in one shop", text: "The bakery counter at the front and the tables at the back share one menu and one close of day. Products belong to stations, so a cake order and a biryani order go to different screens." },
  { icon: Bike, tile: TILE_ORANGE, title: "Delivery across the city", text: "Delivery zones with their own charges from Latifabad to Qasimabad, riders who pair their own phone, status steps to delivered and cash per rider settled at shift end. Your own ordering website takes orders with no commission." },
  { icon: Moon, tile: TILE_NAVY, title: "Late nights", text: "A business-day window keeps a night that crosses midnight as one trading day, so the day close and the Z report cover the whole shift and nobody edits yesterday's sales tomorrow." },
  { icon: BookOpen, tile: TILE_ORANGE, title: "Khata for regulars", text: "Shops, offices and families who settle monthly run a khata with a credit limit, aging and a WhatsApp balance message each time they pay. The monthly bill goes out as a PDF or on WhatsApp." },
  { icon: CloudOff, tile: TILE_NAVY, title: "Load-shedding", text: "The till keeps the menu, prices and staff PINs on the device. Orders, cash payments and receipts save locally and sync in order when the line returns, and SRB invoices for those orders are queued until then." },
];

const SOURCES = [
  { label: "Profit by Pakistan Today, 18 July 2025: Pakistan Tax Bar Association accuses Sindh Revenue Board of creating disparity in digital payment at restaurants", href: "https://profit.pakistantoday.com.pk/2025/07/18/pakistan-tax-bar-association-accuses-sindh-revenue-board-of-creating-disparity-in-digital-payment-at-restaurants" },
  { label: "Business Recorder, 18 July 2025: Digital payment programme for restaurants, PTBA accuses SRB of creating disparity", href: "https://www.brecorder.com/news/40373252/digital-payment-programme-for-restaurants-ptba-accuses-srb-of-creating-disparity" },
  { label: "Sindh Revenue Board (check the current rate here)", href: "https://www.srb.gos.pk/" },
];

export default function RestaurantPosHyderabadPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Restaurant POS in Hyderabad" title="A restaurant POS in Hyderabad for SRB invoices, sweets by weight and delivery"
        text="Hyderabad is Sindh's second city, famous for its bakeries and its sweets as much as its restaurants. Its food businesses file sales tax with the Sindh Revenue Board, sell by the kilo and by the plate from the same counter, send bikes across the city and trade late through power cuts. EasAlpha is POS software in Hyderabad that puts the scale, the floor, the riders and the SRB invoice on one till."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.till} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={ReceiptText} title="SRB ready" text="card and cash rates per order" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="Sindh's second city" title="Why a Hyderabad food business is rarely just a restaurant" />
        <GuideText className="mx-0 mt-8">
          <p>Ask anyone in Pakistan what Hyderabad is known for and the answer is usually something sweet: the bakeries, the rabri, the mithai that travellers carry back to Karachi. Many of the city&apos;s food businesses are a bakery counter and a restaurant floor under one roof, selling cakes by the kilo at the front and plates at the back, with a delivery trade that reaches Latifabad and Qasimabad and nights that run late.</p>
          <p>POS software in Hyderabad therefore has to read a scale label and a box barcode as easily as it takes a table order, keep the two sides of the shop in one close of day, track riders and their cash, and keep selling when the electricity goes. Sales tax on restaurant services here is the Sindh Revenue Board&apos;s, with a rate that depends on how the guest pays. This page covers each of these. The <Link href="/restaurant-pos-karachi" className={GUIDE_LINK}>Karachi page</Link> covers the same authority for a bigger delivery city, and the <Link href="/restaurant-pos-pakistan" className={GUIDE_LINK}>restaurant POS for Pakistan</Link> guide covers the national basics such as wallets, khata and Urdu menus.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Sindh Revenue Board" title="SRB sales tax on restaurant services in Hyderabad" />
        <GuideText className="mx-0 mt-8">
          <p>Sindh taxes restaurant services under its own sales tax on services law, administered by the SRB, not FBR. As reported by Profit and Business Recorder in July 2025, restaurants in Sindh charge 15% on a bill paid in cash and a reduced 8% when the guest pays by debit or credit card, mobile wallet or QR code. The same reports say SRB has allowed some restaurants, whose POS is integrated with its system, to charge the full rate on digital payments as well. The sources are listed at the end of this page. <strong>Rates and rules change, so confirm the current position with SRB or your tax adviser before you set it up.</strong></p>
          <p>A shop that is part bakery and part restaurant should ask its adviser how each side of the counter is treated. The till can hold a different rate per item or category and put the right one on each order.</p>
          <h3>How EasAlpha handles it</h3>
          <ul>
            <li><strong>Two rates, chosen per order.</strong> Add a card rate and a cash rate under tax settings. The cashier picks the rate for each order, or No Tax where it applies. Tie the card rate to your card and wallet payment accounts and it is only offered once one of those payments is chosen.</li>
            <li><strong>Inclusive or exclusive, per item or category.</strong> Set whether a price includes tax or has it added on top, so the price card on the counter and the bill agree.</li>
            <li><strong>The invoice reaches SRB.</strong> Invoices go to the authority your branch is registered with once your credentials are entered; we set up the connection with you. Until then a sandbox issues test numbers.</li>
            <li><strong>Outages do not lose invoices.</strong> Orders paid during load-shedding are queued and submitted when the line returns, and a status screen shows sent, accepted and failed.</li>
          </ul>
          <p>The <Link href="/fbr-pos-integration" className={GUIDE_LINK}>e-invoicing guide</Link> explains the filing step by step for every authority.</p>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading eyebrow="Hyderabad trade" title="Six things a Hyderabad till has to cope with" text="All of them on the till today, on the plans shown on the pricing page." />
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
          <FeatureRow eyebrow="The counter" title="A scale label, a box barcode and a plate order on one till" text="Favourites sit at the top of the grid, F1 starts an order, F2 searches and F8 pays. A scale label scans the sweets at the right weight or price, a packed cake scans by its barcode, and the biryani for table four goes on the same order or a separate one. Cash, card, JazzCash, EasyPaisa and Raast QR can be mixed on one bill, and the token prints on the receipt for counter orders."
            bullets={["EAN-13 scale labels with weight or price inside", "Several barcodes per product, label sheets from the admin", "Works offline and syncs in order"]}
            shot={SHOTS.till} caption="Till" href="/bakery-pos-system" hrefLabel="How the bakery set-up works" />
          <FeatureRow flip eyebrow="Stock" title="Milk, sugar and flour, from the crate to the gram" text="Stock items bought by the crate or the sack are used by the gram through unit conversions, and each delivery updates the weighted average cost. Items marked for expiry are received with a batch and date. Recipes per product deduct ingredients as orders complete, waste goes in with a reason, and a stock count shows actual against theoretical use, so the sweet counter and the kitchen are both accounted for."
            bullets={["Recipes per product and per size", "Expiry per batch, waste with reasons", "Actual against theoretical between two counts"]}
            shot={SHOTS.stock} caption="Stock in hand" href="/restaurant-inventory-software" hrefLabel="How inventory works" />
        </div>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Your first week" title="Getting a Hyderabad restaurant or bakery live" />
        <GuideText className="mx-0 mt-8">
          <h3>Day one: menu, scale and till</h3>
          <p>Import the menu from Excel or CSV, with Urdu names beside the English if you like. Add the sweets and bakery items sold by weight and set the scale label format once. Install the desktop till from the <Link href="/download" className={GUIDE_LINK}>download page</Link> on the counter PC and connect an ESC/POS receipt printer, a cash drawer and a USB barcode scanner.</p>
          <h3>Day two: tax and payments</h3>
          <p>Add the card and cash tax rates and switch on the payment methods you take: cash, card, JazzCash, EasyPaisa, Raast QR and bank transfer. Enter the SRB registration details for the branch when you have them; until then the sandbox shows cashiers how the invoice number will appear on the receipt.</p>
          <h3>Rest of the week: riders, kitchen and stock</h3>
          <p>Draw the delivery zones and give riders their pairing code. Pair a tablet as the kitchen screen, and on Pro add stock items and recipes so flour, milk and meat come off with each order. The <Link href="/restaurant-delivery-software" className={GUIDE_LINK}>delivery guide</Link> covers riders and zones in detail.</p>
          <p>Starter is {price(0)} a month, Pro {price(1)} and Business {price(2)}, with no setup fee and no per-order fees. Tax invoices, inventory and the kitchen display need Pro, which also covers a second branch, in Karachi or anywhere else; three or more branches need Business. The full comparison is on the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link> and every feature is on the <Link href="/features" className={GUIDE_LINK}>features page</Link>.</p>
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
          <SectionHeading align="left" eyebrow="Questions" title="About EasAlpha in Hyderabad" text="SRB rates, selling by weight, the Karachi branch, load-shedding and support." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Weigh out your first Hyderabad order today" text={`Add your menu and your sweets, set the card and cash rates and take a test order on the PC you already have. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/contact", label: "Book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
