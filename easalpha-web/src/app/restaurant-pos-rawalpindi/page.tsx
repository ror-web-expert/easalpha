import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { Bike, Building2, CloudOff, Hash, Moon, Phone, ReceiptText } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { OFFICE_ADDRESS, PLANS, TRIAL_DAYS, formatMoney } from "@/components/site/site-helpers";

const SLUG = "restaurant-pos-rawalpindi";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Restaurant POS in Rawalpindi: PRA and riders", description: "Restaurant POS in Rawalpindi: PRA invoices at card and cash rates, an Islamabad branch on FBR in one account, takeaway counters, riders and offline selling.", path: `/${SLUG}` });

const price = (i: number) => formatMoney(PLANS[i].pricePkrMinor, "PKR");

const FAQ = [
  { q: "What is the PRA sales tax rate for restaurants in Rawalpindi?", a: "Rawalpindi is in Punjab, so the Punjab Revenue Authority's rate applies, not Islamabad's. News reports of 1 and 3 July 2026, citing PRA, put it at 8% for bills paid by debit or credit card, mobile wallet or QR code, and 16% for cash, under the Punjab Finance Act 2026. Rates change with each budget, so check the current rate on the PRA website or with your tax adviser before you set it up." },
  { q: "My other branch is in Islamabad. Is the tax the same there?", a: "No. Islamabad is the capital territory, where sales tax on services falls under the Islamabad Capital Territory (Tax on Services) Ordinance, 2001, administered by FBR. A business with a counter on each side of the line deals with two authorities. Our Islamabad page covers the FBR side." },
  { q: "Can one EasAlpha account hold a Rawalpindi branch and an Islamabad branch?", a: "Yes, on the Business plan. Each branch is registered with its own authority, NTN and POS id, so the Rawalpindi branch files to PRA and the Islamabad branch to FBR, while the menu, stock, staff and reports stay in one account. Staff see only the branches they work at, and reports show the branches side by side." },
  { q: "Can takeaway and delivery carry different prices?", a: "Yes. A product can have a price per order type, so a karahi can cost one amount at the table and another on delivery, and packaging can deduct from stock only on takeaway and delivery orders. Deals with choice groups price a family meal in one tap." },
  { q: "How are riders and their cash handled?", a: "On every plan the cashier assigns a rider to a delivery order. The rider app on the rider's own phone shows the order, the address and the status steps to delivered. Cash collected is tracked per rider and settled against the orders they delivered when the shift closes. Delivery zones carry their own charges, so Saddar and Bahria Town can cost differently." },
  { q: "Is there an EasAlpha office in Rawalpindi?", a: `Our office is in Lahore, at ${OFFICE_ADDRESS}. Set-up in Rawalpindi and Islamabad is done remotely: send us your menu on WhatsApp, we import it and walk your staff through the till on a call. Support runs 24/7 on WhatsApp and email, in English and Urdu.` },
];

const TRADE = [
  { icon: Hash, tile: TILE_ORANGE, title: "Saddar and Raja Bazaar counters", text: "A counter in the bazaar sells to a crowd that does not sit down. Favourites at the top of the grid, deals with choice groups, F8 to pay, and a token number on the receipt and on a screen facing the queue, with a sound when an order turns ready." },
  { icon: Building2, tile: TILE_NAVY, title: "The Islamabad branch", text: "One business, two tax authorities a few kilometres apart. Each branch in the account is registered with its own authority, so Rawalpindi files to PRA and Islamabad to FBR, and the owner reads both on one dashboard." },
  { icon: Bike, tile: TILE_ORANGE, title: "Delivery across both cities", text: "Delivery zones with their own charges from Murree Road to the sectors across the line, riders on their own phones with status steps, and cash per rider settled at the end of the shift. Your own ordering website takes orders with no commission." },
  { icon: Phone, tile: TILE_NAVY, title: "Phone orders and regulars", text: "Type a phone number and the regular's last order repeats in one tap. The customer page keeps their addresses and history, and a WhatsApp receipt goes out from the restaurant's own number if they want one." },
  { icon: Moon, tile: TILE_ORANGE, title: "Late nights on Murree Road", text: "A business-day window keeps a night that crosses midnight as one trading day, so the day close and the Z report cover the whole shift and nobody edits yesterday's sales tomorrow." },
  { icon: CloudOff, tile: TILE_NAVY, title: "Load-shedding", text: "The till keeps the menu, prices and staff PINs on the device. Orders, cash payments and receipts save locally and sync in order when the line returns, and tax invoices for those orders are queued until then." },
];

const SOURCES = [
  { label: "Profit by Pakistan Today, 1 July 2026: Punjab increases restaurant sales tax on digital payments to 8 percent", href: "https://profit.pakistantoday.com.pk/2026/07/01/punjab-increases-restaurant-sales-tax-on-digital-payments-to-8percent-from-today" },
  { label: "ProPakistani, 3 July 2026: Punjab increases restaurant card payment tax", href: "https://propakistani.pk/2026/07/03/punjab-increases-restaurant-card-payment-tax/" },
  { label: "Punjab Revenue Authority (check the current rate here)", href: "https://pra.punjab.gov.pk/" },
];

export default function RestaurantPosRawalpindiPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Restaurant POS in Rawalpindi" title="A restaurant POS in Rawalpindi for PRA invoices, bazaar counters and the branch across the line"
        text="Rawalpindi shares its roads, its customers and often its owners with Islamabad, but not its tax authority. Its restaurants file with the Punjab Revenue Authority, sell a great deal over the counter and on bikes, trade late and lose power like everywhere else. EasAlpha is POS software in Rawalpindi that keeps all of that on one till, with the Islamabad branch in the same account."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.till} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={ReceiptText} title="PRA ready" text="FBR for the Islamabad branch" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="The older twin" title="Why a Rawalpindi restaurant is not an Islamabad restaurant" />
        <GuideText className="mx-0 mt-8">
          <p>Islamabad&apos;s trade leans towards cafes and sit-down dining. Rawalpindi&apos;s is older, denser and faster: counters in Saddar and Raja Bazaar that serve a standing crowd, the restaurants along Murree Road that stay open late, and a takeaway and delivery trade that reaches both cities. Many owners run an outlet on each side of the line, and the first surprise is that the two outlets answer to different tax authorities.</p>
          <p>This page is about the Rawalpindi side: the PRA rates and invoices, the counter and delivery trade, how one account holds a branch in each city, and what the first week looks like. The <Link href="/restaurant-pos-islamabad" className={GUIDE_LINK}>Islamabad page</Link> covers FBR and the capital&apos;s cafes, and the <Link href="/restaurant-pos-pakistan" className={GUIDE_LINK}>restaurant POS for Pakistan</Link> guide covers the national basics such as wallets, khata and Urdu menus.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Punjab Revenue Authority" title="PRA in Rawalpindi, FBR in Islamabad" />
        <GuideText className="mx-0 mt-8">
          <p>Rawalpindi is in Punjab, so sales tax on restaurant services is collected by the Punjab Revenue Authority. According to reports of 1 and 3 July 2026 citing PRA, from 1 July 2026 the rate on bills paid by debit or credit card, mobile wallet or QR code went up from 5% to 8%, while cash and other methods stay at 16%, under the Punjab Finance Act 2026. The sources are listed at the end of this page. <strong>Rates change with the budget, so check the current rate with PRA or your tax adviser before you set it up.</strong></p>
          <p>Across the line, Islamabad&apos;s restaurants fall under the Islamabad Capital Territory (Tax on Services) Ordinance, 2001, which FBR administers. A business with a branch in each city therefore registers each branch separately, with its own credentials, and files to two authorities.</p>
          <h3>How EasAlpha handles it</h3>
          <ul>
            <li><strong>Two rates, chosen per order.</strong> Add a card rate and a cash rate under tax settings. The cashier picks the rate for each order, or No Tax where it applies. Tie the card rate to your card and wallet payment accounts and it is only offered once one of those payments is chosen.</li>
            <li><strong>One branch per authority.</strong> On the Business plan each branch is registered with its own authority, NTN and POS id. The Rawalpindi branch files to PRA, the Islamabad branch to FBR, and the menu, stock, staff and reports stay in one account.</li>
            <li><strong>Inclusive or exclusive.</strong> Set per item or per category whether the menu price includes tax or has it added on top, so the printed menu and the bill agree.</li>
            <li><strong>Outages do not lose invoices.</strong> Orders paid during load-shedding are queued and submitted when the line returns, and a status screen shows sent, accepted and failed.</li>
          </ul>
          <p>The <Link href="/fbr-pos-integration" className={GUIDE_LINK}>e-invoicing guide</Link> explains the filing step by step for every authority, and the <Link href="/multi-branch-restaurant-pos" className={GUIDE_LINK}>multi-branch guide</Link> shows how two branches share one account.</p>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading eyebrow="Rawalpindi trade" title="Six things a Rawalpindi till has to cope with" text="All of them on the till today, on the plans shown on the pricing page." />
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
          <FeatureRow eyebrow="Two branches" title="Both cities on one dashboard" text="The owner opens one admin panel and sees Rawalpindi and Islamabad side by side: sales, orders, tax collected under each authority and the day close of each branch. Staff are limited to the branches they work at, stock is counted per branch, and prices can differ per branch where the trade differs. Alerts for a short drawer or a big void reach the owner's phone from either side."
            bullets={["Up to 20 branches in one account on Business", "Staff limited to their branches, stock per branch", "Reports side by side and alerts on your phone"]}
            shot={SHOTS.dashboard} caption="Admin dashboard" href="/multi-branch-restaurant-pos" hrefLabel="How multi-branch works" />
          <FeatureRow flip eyebrow="Kitchen" title="Tikka, karahi and the tandoor, each on its own screen" text="Every product belongs to a station. An order with a chicken karahi, six naans and two lassis becomes three tickets on three screens or printers, each with a timer that turns amber, then red. When the counter adds two more naans the tandoor gets a CHANGED ticket. During an outage the till prints kitchen tickets on its own printer."
            bullets={["Stations with their own screen or printer", "Token screen for counter orders with a sound when ready", "Printed kitchen tickets as the fallback when the line is down"]}
            shot={SHOTS.kitchen} caption="Kitchen display" href="/kitchen-display-system" hrefLabel="How the kitchen display works" />
        </div>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Your first week" title="Getting a Rawalpindi restaurant live" />
        <GuideText className="mx-0 mt-8">
          <h3>Day one: menu and till</h3>
          <p>Import the menu from Excel or CSV, with Urdu names beside the English if you like, and add the deals with their choice groups. Set takeaway and delivery prices where they differ from the table. Install the desktop till from the <Link href="/download" className={GUIDE_LINK}>download page</Link> on the counter PC and connect an ESC/POS receipt printer and a cash drawer.</p>
          <h3>Day two: tax and payments</h3>
          <p>Add the card and cash tax rates and switch on the payment methods you take: cash, card, JazzCash, EasyPaisa, Raast QR and bank transfer. Enter the PRA registration details for the branch when you have them; until then the sandbox shows cashiers how the invoice number will appear on the receipt.</p>
          <h3>Rest of the week: riders, kitchen and the second branch</h3>
          <p>Draw the delivery zones and give riders their pairing code. Pair a tablet as the kitchen screen. If you have an outlet in Islamabad, add it as a second branch on Pro with its FBR registration, and the <Link href="/restaurant-delivery-software" className={GUIDE_LINK}>delivery guide</Link> covers riders and zones in detail.</p>
          <p>Starter is {price(0)} a month, Pro {price(1)} and Business {price(2)}, with no setup fee and no per-order fees. Tax invoices and the kitchen display need Pro, which also covers a second branch, in Islamabad or anywhere else; three or more branches need Business. The full comparison is on the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link> and every feature is on the <Link href="/features" className={GUIDE_LINK}>features page</Link>.</p>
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
          <SectionHeading align="left" eyebrow="Questions" title="About EasAlpha in Rawalpindi" text="PRA rates, the Islamabad branch, delivery, load-shedding and support." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Ring up your first Rawalpindi order today" text={`Add your menu, set the card and cash rates and take a test order on the PC you already have. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/contact", label: "Book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
