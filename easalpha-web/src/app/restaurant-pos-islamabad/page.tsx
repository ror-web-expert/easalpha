import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { CalendarCheck, Coffee, GitBranch, QrCode, Soup, UtensilsCrossed } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { PLANS, TRIAL_DAYS, formatMoney } from "@/components/site/site-helpers";

const SLUG = "restaurant-pos-islamabad";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Restaurant POS in Islamabad and Rawalpindi", description: "Restaurant POS in Islamabad: sales tax on services through FBR, Rawalpindi branches under PRA in one account, reservations, QR tables and offline selling.", path: `/${SLUG}` });

const price = (i: number) => formatMoney(PLANS[i].pricePkrMinor, "PKR");

const FAQ = [
  { q: "Who collects sales tax on restaurant services in Islamabad?", a: "In the Islamabad Capital Territory, sales tax on services falls under the Islamabad Capital Territory (Tax on Services) Ordinance, 2001, which FBR administers and publishes. Rawalpindi is in Punjab, so a restaurant there deals with the Punjab Revenue Authority instead." },
  { q: "What is the restaurant tax rate in Islamabad for card and cash?", a: "As reported on 2 July 2025, from 1 July 2025 restaurants in Islamabad charge 5% on bills paid by debit or credit card or QR code, without input tax adjustment, and 15% on bills paid in cash. Rates change with the federal budget, so check the current rate with FBR or your tax adviser." },
  { q: "I have a branch in Islamabad and one in Rawalpindi. How does that work?", a: "Put both branches in one account on the Pro plan. Each branch is registered with its own authority, NTN and POS ID, so the Islamabad branch files through FBR and the Rawalpindi branch through PRA, while the menu, stock and reports stay together." },
  { q: "Does EasAlpha send invoices to FBR and PRA?", a: "Invoices go to the authority your branch is registered with (FBR, PRA, SRB, KPRA or BRA) once your credentials are entered; we set up the connection with you. Until then a sandbox issues test numbers so cashiers can see how the receipt will look. Tax invoices are on Pro and Business." },
  { q: "Can guests book a table and pay a deposit?", a: "Yes. Reservations can take a deposit, and the guest gets a reminder before the booking. Tables sit on a floor plan with their status, so the host can see what is free when the party arrives." },
  { q: "Can guests order from the table with a QR code?", a: "Yes, on Pro and Business. Each table has its own QR card. Guests scan it, order, call the waiter or ask for the bill, and the cashier accepts the order before it goes to the kitchen. The bill keeps running until they pay." },
];

const TRADE = [
  { icon: Coffee, tile: TILE_ORANGE, title: "Cafes and brunch", text: "Sizes and add-ons from one modifier sheet, favourites at the top of the grid and a regular's last order repeated from their phone number. Loyalty points and vouchers are on Business." },
  { icon: UtensilsCrossed, tile: TILE_NAVY, title: "Fine dining", text: "A floor plan with tables by area, a waiter assigned to each, service charge on dine-in, tips, and split bills or split payments when a table of eight pays separately." },
  { icon: CalendarCheck, tile: TILE_ORANGE, title: "Reservations", text: "Bookings with a deposit and a reminder to the guest, so a Saturday dinner service starts with the room already planned." },
  { icon: QrCode, tile: TILE_NAVY, title: "QR table ordering", text: "A QR card per table for the second round of coffee or dessert. Guests can call the waiter or ask for the bill, and the cashier accepts each order." },
  { icon: Soup, tile: TILE_ORANGE, title: "Rawalpindi's busy counters", text: "Deals with choice groups, token numbers on a screen, a kitchen split into stations and riders for delivery, for the takeaway trade that never stops." },
  { icon: GitBranch, tile: TILE_NAVY, title: "Branches across both cities", text: "Up to 20 branches on Business, each with its own prices where needed, stock transfers between them and reports for one branch or all." },
];

const SOURCES = [
  { label: "ProPakistani, 2 July 2025: FBR imposes 15% GST on marriage halls, hotels, clubs, farmhouses in Islamabad (restaurant card and cash rates)", href: "https://propakistani.pk/2025/07/02/fbr-imposes-15-gst-on-marriage-halls-hotels-clubs-farmhouses-in-islamabad/" },
  { label: "FBR: Islamabad Capital Territory (Tax on Services) Ordinance, 2001, as amended", href: "https://www.fbr.gov.pk/categ/islamabad-capital-territory-tax-on-services/771" },
  { label: "Profit by Pakistan Today, 1 July 2026: Punjab increases restaurant sales tax on digital payments to 8 percent", href: "https://profit.pakistantoday.com.pk/2026/07/01/punjab-increases-restaurant-sales-tax-on-digital-payments-to-8percent-from-today" },
];

export default function RestaurantPosIslamabadPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Restaurant POS in Islamabad" title="A restaurant POS in Islamabad that also knows Rawalpindi"
        text="The twin cities sit side by side but answer to different tax authorities. Islamabad's restaurants deal with FBR, Rawalpindi's with the Punjab Revenue Authority. EasAlpha registers each branch with its own authority, and runs the cafes, dining rooms and busy counters of both cities on one account."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.dashboard} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={GitBranch} title="Two cities, one account" text="each branch with its own authority" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="The twin cities" title="Two cities, two kinds of trade" />
        <GuideText className="mx-0 mt-8">
          <p>Islamabad&apos;s restaurant trade leans towards cafes, brunch spots and sit-down dining, with guests who book ahead, linger over a second coffee and expect the bill split three ways. Rawalpindi next door is older, denser and faster: takeaway counters, desi kitchens and delivery that runs late into the night. Many owners serve both, with one outlet in each city or a kitchen in one and a delivery area that crosses into the other.</p>
          <p>That creates a question few other cities have: one business, two tax authorities a few kilometres apart. This page explains how tax works on each side, how EasAlpha keeps a branch in each city filing to the right place, and how the till fits the trade on both sides. The national basics, from wallets to khata, are in the <Link href="/restaurant-pos-pakistan" className={GUIDE_LINK}>Pakistan guide</Link>.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Tax in the twin cities" title="FBR for Islamabad, PRA for Rawalpindi" />
        <GuideText className="mx-0 mt-8">
          <h3>Islamabad Capital Territory</h3>
          <p>Islamabad is not part of a province, so sales tax on services there falls under the Islamabad Capital Territory (Tax on Services) Ordinance, 2001, which FBR administers and publishes on its website. According to a ProPakistani report of 2 July 2025, from 1 July 2025 restaurants in Islamabad charge 5% on bills paid by debit or credit card or QR code, without input tax adjustment, and 15% on bills paid in cash.</p>
          <h3>Rawalpindi, in Punjab</h3>
          <p>Rawalpindi is in Punjab, so its restaurants deal with the Punjab Revenue Authority. Reports of 1 July 2026 put the Punjab rate at 8% for card, wallet and QR payments and 16% for cash, under the Punjab Finance Act 2026. Our <Link href="/restaurant-pos-lahore" className={GUIDE_LINK}>Lahore page</Link> covers PRA in more detail, and the <Link href="/restaurant-pos-rawalpindi" className={GUIDE_LINK}>Rawalpindi page</Link> looks at the twin cities from the Punjab side.</p>
          <p><strong>Rates change with the federal and provincial budgets, so check the current rate with FBR, PRA or your tax adviser before you set them up.</strong> The sources are at the end of this page.</p>
          <h3>How EasAlpha handles a twin-city business</h3>
          <ul>
            <li><strong>Registration per branch.</strong> The authority, NTN and POS ID are stored per branch. Invoices go to the authority your branch is registered with (FBR, PRA, SRB, KPRA or BRA) once your credentials are entered; we set up the connection with you. Until then a sandbox issues test numbers.</li>
            <li><strong>Every rate named and tagged.</strong> Each tax rate has a name and an authority, so &quot;Islamabad card&quot; and &quot;Rawalpindi cash&quot; sit side by side without confusion. The cashier picks the rate for each order, or No Tax.</li>
            <li><strong>Card rates only on card payments.</strong> A rate can be tied to a payment account, so the card rate is only offered after the cashier picks a payment that posts to that account.</li>
            <li><strong>One set of books.</strong> Sales, tax and payments report per branch or combined, and the Grand Report ties them together for each day.</li>
          </ul>
          <p>Two branches run on the Pro plan; three or more need Business. The <Link href="/fbr-pos-integration" className={GUIDE_LINK}>e-invoicing guide</Link> explains the filing itself.</p>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading eyebrow="Twin-city trade" title="From a quiet cafe to a packed Saddar counter" text="The same till, set up for the way each outlet serves." />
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
          <FeatureRow eyebrow="Branches" title="Both cities on one screen" text="Each branch keeps its own prices where they differ, its own menu online and its own stock, with transfers when the Islamabad kitchen borrows from Rawalpindi. Reports show one branch or both, and the owner gets push notifications for day close, low stock, cancellations and a till going offline."
            bullets={["Up to 20 branches on Business", "Prices and online menus per branch", "Reports per branch and combined"]}
            shot={SHOTS.grand} caption="Grand Report" href="/multi-branch-restaurant-pos" hrefLabel="How multi-branch works" />
          <FeatureRow flip eyebrow="Dining room" title="Tables, bookings and the bill, without the paper" text="Tables sit on a floor plan with seats and status. Merge them for a large party, move an open order to another table, and assign a waiter. Service charge is added on dine-in, and the bill can be split, or one payment split across cash, card and wallet."
            bullets={["Reservations with deposit and reminders", "Merge tables and move open orders", "Service charge, tips and split bills"]}
            shot={SHOTS.till} caption="Till" href="/table-management-system" hrefLabel="How tables and reservations work" />
        </div>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Outages and setup" title="Keep selling, then grow into the second city" />
        <GuideText className="mx-0 mt-8">
          <p>Power cuts and patchy internet reach the twin cities too. The desktop till keeps selling, taking cash and printing with no connection and syncs in order when the line returns, and tax invoices for those orders are queued and sent then. The kitchen screen and the waiters&apos; tablets need the connection, so stations fall back to printed kitchen tickets until it comes back. The <Link href="/offline-pos-system" className={GUIDE_LINK}>offline guide</Link> lists what works where.</p>
          <p>To start, import your menu from Excel or CSV, install the till from the <Link href="/download" className={GUIDE_LINK}>download page</Link>, connect an ESC/POS printer and a cash drawer, and add your tax rates. Starter is {price(0)} a month, Pro {price(1)} and Business {price(2)}, with no setup fee and no per-order fees. Tax invoices, tables and QR ordering need Pro, which also covers a branch in the second city; three or more branches need Business. The <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link> compares the plans and the <Link href="/features" className={GUIDE_LINK}>features page</Link> lists the rest.</p>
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
          <SectionHeading align="left" eyebrow="Questions" title="About EasAlpha in Islamabad and Rawalpindi" text="Tax on each side, branches, bookings and QR tables." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Set up both cities in one afternoon" text={`Add your menu, a branch for each city and the rates each one needs, then ring up a test order. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/contact", label: "Book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
