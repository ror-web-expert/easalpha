import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { Bike, Building2, CloudOff, Globe, Phone, Store } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { PLANS, TRIAL_DAYS, formatMoney } from "@/components/site/site-helpers";

const SLUG = "restaurant-pos-karachi";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Restaurant POS in Karachi: SRB tax and delivery", description: "Restaurant POS in Karachi: SRB invoices with card and cash tax rates, riders and delivery zones, phone orders, many tills per outlet and offline selling.", path: `/${SLUG}` });

const price = (i: number) => formatMoney(PLANS[i].pricePkrMinor, "PKR");

const FAQ = [
  { q: "What is the SRB sales tax rate for restaurants in Karachi?", a: "As reported in July 2025, Sindh restaurants charge 15% on bills paid in cash and 8% on bills paid digitally (card, mobile wallet or QR), and SRB has let some restaurants whose POS is integrated with its system charge the full rate on digital payments too. Rates and rules change, so confirm the current position with SRB or your tax adviser." },
  { q: "Does EasAlpha send invoices to SRB?", a: "Invoices go to the authority your branch is registered with (FBR, PRA, SRB, KPRA or BRA) once your credentials are entered; we set up the connection with you. Until then a sandbox issues test numbers so cashiers can see the receipt. Tax invoices are on the Pro and Business plans." },
  { q: "Can one Karachi outlet run several counters?", a: `Yes. Pro allows 10 tills and unlimited staff for ${price(1)} a month, and Business allows unlimited tills. Kitchen screens, token screens, order-taker tablets and rider phones do not count as tills.` },
  { q: "How are phone orders handled?", a: "Take them at the till as delivery or takeaway orders. Type the customer's phone number and their last order repeats in one tap, so a regular's usual order takes seconds. Order source is recorded as phone, so reports show how much of the trade comes in by call." },
  { q: "We have branches in Karachi and Lahore. Can one account handle both?", a: "Yes, on Business. Each branch is registered with its own authority, so a Karachi branch files to SRB and a Lahore branch to PRA, while menus, reports and stock stay in one account with per-branch prices where you need them." },
  { q: "What happens during a power cut?", a: "The desktop till sells, takes cash and prints with no internet, and syncs in order when the line returns. The kitchen screen needs the connection, so stations fall back to printed kitchen tickets. A UPS on the till and printers stops the generator switch from rebooting them." },
];

const TRADE = [
  { icon: Bike, tile: TILE_ORANGE, title: "Delivery is half the trade", text: "Delivery zones with their own charges, riders assigned at the till, and a rider app with status steps from picked up to delivered or failed. Delivered never closes the order on its own: the cash still has to come back to the counter." },
  { icon: Phone, tile: TILE_NAVY, title: "Phone orders in seconds", text: "Type the caller's number and their last order repeats in one tap. The order is tagged as a phone order, so you can see what share of sales still comes in by call." },
  { icon: Globe, tile: TILE_ORANGE, title: "Your own ordering site", text: "Each restaurant gets its own ordering website and an installable customer app, with no commission. Switch a menu, category or item off online when the kitchen is stretched." },
  { icon: Store, tile: TILE_NAVY, title: "Foodpanda in the same queue", text: "On Business, Foodpanda orders arrive beside counter, phone and website orders, with the commission percent recorded so the margin per channel is real." },
  { icon: Building2, tile: TILE_ORANGE, title: "Big outlets, many counters", text: "Up to 10 tills on Pro and unlimited on Business, stations for each part of the kitchen, order-taker tablets for the floor and a token screen for the counter queue." },
  { icon: CloudOff, tile: TILE_NAVY, title: "Power cuts and patchy lines", text: "The till keeps the menu, prices and staff PINs on the device and saves orders, cash payments and receipts locally first. Tax invoices for those orders are queued and sent when the line returns." },
];

const SOURCES = [
  { label: "Profit by Pakistan Today, 18 July 2025: Pakistan Tax Bar Association accuses Sindh Revenue Board of creating disparity in digital payment at restaurants", href: "https://profit.pakistantoday.com.pk/2025/07/18/pakistan-tax-bar-association-accuses-sindh-revenue-board-of-creating-disparity-in-digital-payment-at-restaurants" },
  { label: "Business Recorder, 18 July 2025: Digital payment programme for restaurants, PTBA accuses SRB of creating disparity", href: "https://www.brecorder.com/news/40373252/digital-payment-programme-for-restaurants-ptba-accuses-srb-of-creating-disparity" },
  { label: "Sindh Revenue Board (check the current rate here)", href: "https://www.srb.gos.pk/" },
];

export default function RestaurantPosKarachiPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Restaurant POS in Karachi" title="A restaurant POS in Karachi for SRB invoices, riders and long nights"
        text="Karachi restaurants file sales tax with the Sindh Revenue Board, send a large share of their food out on bikes, run several counters in one outlet and trade through power cuts. EasAlpha puts the counter, the riders, the phone orders and the SRB invoice on one till."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.orders} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={Bike} title="Delivery first" text="zones, riders and cash per rider" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="The Karachi pattern" title="A city that eats at home as much as it eats out" />
        <GuideText className="mx-0 mt-8">
          <p>Restaurants in Karachi work at a scale and a pace that shapes what they need from a till. Delivery and phone orders make up a large part of the trade, so the counter is often a dispatch desk as much as a cash desk. Popular outlets run several counters, a long kitchen and a floor of waiters at once. Nights are long, and the power supply cannot be taken for granted. On top of that, sales tax on restaurant services in Sindh is collected by the Sindh Revenue Board, with its own rates and its own rules for invoices.</p>
          <p>This page covers what that means in practice: how SRB tax and invoicing fit into the till, how delivery and phone orders are handled, and how a large outlet is set up. The <Link href="/restaurant-pos-pakistan" className={GUIDE_LINK}>Pakistan guide</Link> covers the national basics such as wallets, khata and Urdu menus.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Sindh Revenue Board" title="SRB sales tax on restaurant services" />
        <GuideText className="mx-0 mt-8">
          <p>Sindh taxes restaurant services under its own sales tax on services law, administered by the SRB, not FBR. As reported by Profit and Business Recorder in July 2025, restaurants in Sindh charge 15% on a bill paid in cash and a reduced 8% when the guest pays by debit or credit card, mobile wallet or QR code. The same reports say SRB has given some restaurants, whose POS is integrated with its system, permission to keep charging the full rate on digital payments. The sources are at the end of this page. <strong>Rates and permissions change, so check the current rate with SRB or your tax adviser before you set it up.</strong></p>
          <p>Whatever applies to your outlet, the till has to hold the right rates and the invoice has to reach SRB. A cashier should not have to work out tax by hand during a rush. The same SRB rules apply in <Link href="/restaurant-pos-hyderabad" className={GUIDE_LINK}>Hyderabad</Link>, which has its own page.</p>
          <h3>How EasAlpha handles it</h3>
          <ul>
            <li><strong>The rates you need, picked per order.</strong> Add a cash rate and a card rate, or a single rate if that is what applies to you. The cashier picks the rate for each order, or No Tax, and a rate tied to a payment account is only offered when that payment is chosen.</li>
            <li><strong>Prices the way the menu shows them.</strong> Tax inclusive or exclusive per item or category, with the tax lines on the receipt.</li>
            <li><strong>Invoices to SRB.</strong> Invoices go to the authority your branch is registered with (FBR, PRA, SRB, KPRA or BRA) once your credentials are entered; we set up the connection with you. Until then a sandbox issues test numbers.</li>
            <li><strong>Through power cuts.</strong> Orders paid during an outage are queued and submitted when the line returns, with a status for each invoice.</li>
          </ul>
          <p>The <Link href="/fbr-pos-integration" className={GUIDE_LINK}>e-invoicing guide</Link> walks through the filing, and the same setup works for a branch in another province.</p>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading eyebrow="Karachi trade" title="What a Karachi till has to handle" text="Delivery, phones, aggregators, big outlets and the power supply." />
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
          <FeatureRow eyebrow="Riders" title="Every rider's cash accounted for" text="Riders pair their own phone with a code and update each order as they go. Cash collected sits against the rider until it is handed in, a float can be issued and returned, and the rider's statement settles at the end of the shift. When twenty bikes are out on a Friday night, the counter knows who holds what."
            bullets={["Delivery zones with their own charges", "Status steps: picked up, on the way, arrived, delivered, failed", "Rider float and settlement at shift end"]}
            shot={SHOTS.orders} caption="Orders" href="/restaurant-delivery-software" hrefLabel="How delivery and riders work" />
          <FeatureRow flip eyebrow="Staff" title="Many hands, clear limits" text="In a large outlet, a lot of people touch the till. Each role gets its own permissions, discounts have limits by role, and voids, refunds and price overrides need a manager PIN and are logged with who, when and what changed. Cancelled and modified orders have their own report."
            bullets={["Permissions per role, with presets", "Manager PIN for voids, refunds and overrides", "Cancelled and modified orders report"]}
            shot={SHOTS.permissions} caption="Permissions" />
        </div>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Setting up" title="From one outlet to several across the city" />
        <GuideText className="mx-0 mt-8">
          <p>Start with the menu: import it from Excel or CSV, add deals with their choice groups and set delivery prices where they differ from dine-in, since prices can be set per order type. Install the desktop till from the <Link href="/download" className={GUIDE_LINK}>download page</Link> on each counter, pair the kitchen screens and the riders&apos; phones, and draw your delivery zones with their charges.</p>
          <p>For a second outlet in Clifton, Gulshan or anywhere else, Business covers up to 20 branches in one account. Each branch can have its own prices and its own menu online, stock moves between branches with transfers, and reports show each branch alone or all together. The owner gets push notifications for day close, low stock, cancellations and a till going offline. The <Link href="/multi-branch-restaurant-pos" className={GUIDE_LINK}>multi-branch guide</Link> has the detail.</p>
          <p>Starter is {price(0)} a month, Pro {price(1)} and Business {price(2)}, with no setup fee and no per-order fees. The <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link> compares the plans and the <Link href="/features" className={GUIDE_LINK}>features page</Link> lists everything the system does.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Sources" title="Sources, checked 6 Dec 2026" text="Tax rates as reported on these dates. Check the current rate before you rely on it." />
        <ol className="mt-8 max-w-3xl list-decimal space-y-2 pl-5 text-[15px] text-slate-700 marker:text-[#FF7A1A]">
          {SOURCES.map((s) => (
            <li key={s.href}><a href={s.href} target="_blank" rel="noopener" className={GUIDE_LINK}>{s.label}</a></li>
          ))}
        </ol>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About EasAlpha in Karachi" text="SRB, counters, phone orders, branches and power cuts." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Send out your first test delivery today" text={`Add your menu and a delivery zone, pair a rider's phone and take an order end to end. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/contact", label: "Book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
