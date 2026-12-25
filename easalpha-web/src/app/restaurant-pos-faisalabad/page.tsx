import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { Bike, BookOpen, CloudOff, Fingerprint, ReceiptText, Users, Zap } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { OFFICE_ADDRESS, PLANS, TRIAL_DAYS, formatMoney } from "@/components/site/site-helpers";

const SLUG = "restaurant-pos-faisalabad";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Restaurant POS in Faisalabad: PRA and canteens", description: "Restaurant POS in Faisalabad: PRA invoices at card and cash rates, shift-change rushes, worker canteens, khata for mill offices and offline selling.", path: `/${SLUG}` });

const price = (i: number) => formatMoney(PLANS[i].pricePkrMinor, "PKR");

const FAQ = [
  { q: "What is the PRA sales tax rate for restaurants in Faisalabad?", a: "Faisalabad is in Punjab, so the Punjab Revenue Authority's rate applies. News reports of 1 and 3 July 2026, citing PRA, put it at 8% for bills paid by debit or credit card, mobile wallet or QR code, and 16% for cash, under the Punjab Finance Act 2026. Rates change with each budget, so check the current rate on the PRA website or with your tax adviser before you set it up." },
  { q: "Does EasAlpha send invoices to PRA from Faisalabad?", a: "Yes. Invoices go to the authority your branch is registered with (FBR, PRA, SRB, KPRA or BRA) once your credentials are entered; we set up the connection with you. Until then a sandbox issues test numbers, so your cashiers see how the receipt will look before anything is filed. Tax invoices are on the Pro and Business plans." },
  { q: "Can EasAlpha run the canteen inside a mill?", a: "Yes, on the Business plan. Workers put a finger on a reader at a kiosk, tap the dish and get a token; the rule is one meal per worker per session, the company's share of each meal is recorded as subsidy, and the worker's share comes off the salary in the monthly payroll run. The canteen management system guide explains the set-up." },
  { q: "Mill offices order lunch on account. How does the khata work?", a: "Each office is a customer with a khata: orders go on account up to a credit limit you set, payments are recorded against it, and the ledger shows every order, payment and the running balance with how old the open amount is. A bill for the month downloads as a PDF or goes to the office on WhatsApp, and each payment sends a balance message." },
  { q: "What happens to sales during load-shedding?", a: "The desktop till keeps selling, taking cash and printing receipts with no internet. Orders save on the device and sync in order when the connection returns; tax invoices for those orders are queued and submitted then. Put the till and printer on a UPS so the switch to the generator does not reboot them." },
  { q: "Is there an EasAlpha office in Faisalabad?", a: `Our office is in Lahore, at ${OFFICE_ADDRESS}, and you are welcome to visit. Set-up in Faisalabad is done remotely: send us your menu on WhatsApp, we import it and walk your staff through the till on a call. Support runs 24/7 on WhatsApp and email, in English and Urdu.` },
];

const TRADE = [
  { icon: Zap, tile: TILE_ORANGE, title: "The shift-change rush", text: "When a mill's shift ends, a hundred people arrive at once and leave together twenty minutes later. Favourites sit at the top of the grid, F1 starts an order, F2 searches and F8 pays. Deals with choice groups price a thali or a roti and salan set in a tap, and a token screen tells people when their order is ready without shouting." },
  { icon: Fingerprint, tile: TILE_NAVY, title: "Worker canteens", text: "A canteen in a factory is a different kind of counter: no cash, a fingerprint at a kiosk, one meal per worker per session, the company's subsidy recorded per meal and the worker's share deducted in payroll. EasAlpha runs that on the Business plan." },
  { icon: BookOpen, tile: TILE_ORANGE, title: "Khata for mill offices", text: "Offices, contractors and shops next door run a tab. Each has a credit limit, a ledger of orders and payments, an aging view of what is overdue and a monthly bill on WhatsApp or as a PDF. A payment sends a balance message so nobody disputes the figure later." },
  { icon: CloudOff, tile: TILE_NAVY, title: "Load-shedding", text: "The till keeps the menu, prices and staff PINs on the device. Orders, cash payments and receipts save locally and sync in order when the line returns. Anything the server rejects lands in a Needs Attention list instead of vanishing." },
  { icon: Bike, tile: TILE_ORANGE, title: "Delivery to the factory gate", text: "Delivery zones with their own charges for the industrial areas and the housing colonies, riders who pair their own phone, status steps from picked up to delivered, and cash per rider settled at shift end." },
  { icon: Users, tile: TILE_NAVY, title: "Family evenings", text: "A floor plan with tables that merge for a large family, a waiter assigned to each table, service charge on dine-in and a split bill when three brothers each insist on paying their part." },
];

const SOURCES = [
  { label: "Profit by Pakistan Today, 1 July 2026: Punjab increases restaurant sales tax on digital payments to 8 percent", href: "https://profit.pakistantoday.com.pk/2026/07/01/punjab-increases-restaurant-sales-tax-on-digital-payments-to-8percent-from-today" },
  { label: "ProPakistani, 3 July 2026: Punjab increases restaurant card payment tax", href: "https://propakistani.pk/2026/07/03/punjab-increases-restaurant-card-payment-tax/" },
  { label: "Punjab Revenue Authority (check the current rate here)", href: "https://pra.punjab.gov.pk/" },
];

export default function RestaurantPosFaisalabadPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Restaurant POS in Faisalabad" title="A restaurant POS in Faisalabad for PRA invoices, mill shifts and khata"
        text="Faisalabad is a city of textile mills and the people who work in them. Its restaurants, dhabas and canteens feed shifts that change at fixed hours, sell to offices on account, file sales tax with the Punjab Revenue Authority and keep going through load-shedding. EasAlpha is POS software built in Punjab for exactly that trade."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.till} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={ReceiptText} title="PRA ready" text="card and cash rates per order" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="An industrial city" title="Why a Faisalabad restaurant runs on the clock of the mills" />
        <GuideText className="mx-0 mt-8">
          <p>Food in Faisalabad follows the factory. Dhabas along the industrial roads fill up when a shift ends and empty again before the next one starts. Canteens inside the mills feed hundreds of workers in a short window. Offices in the mills and the markets order lunch for their staff and settle the account at the end of the month. In the evening the family trade takes over, and at any hour the electricity may go.</p>
          <p>That is a different pattern from a cafe in Lahore or a delivery kitchen in Karachi, and it asks different things of POS software in Faisalabad: speed in short bursts, a canteen that works without cash, a khata that offices trust, and a till that does not stop when the line does. Sales tax on restaurant services is a provincial matter here, collected by the Punjab Revenue Authority rather than FBR, with a rate that depends on how the guest pays. This page covers how EasAlpha handles each of these. For the national picture, including Urdu menus and wallets, see the <Link href="/restaurant-pos-pakistan" className={GUIDE_LINK}>restaurant POS for Pakistan</Link> guide.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Punjab Revenue Authority" title="PRA sales tax in Faisalabad: one rate for card, another for cash" />
        <GuideText className="mx-0 mt-8">
          <p>Punjab charges a lower sales tax on a restaurant bill paid digitally than on one paid in cash. According to reports of 1 and 3 July 2026 citing the Punjab Revenue Authority, from 1 July 2026 the rate on bills paid by debit or credit card, mobile wallet or QR code went up from 5% to 8%, while cash and other methods stay at 16%, under the Punjab Finance Act 2026. The sources are listed at the end of this page. <strong>Rates change with the budget, so check the current rate with PRA or your tax adviser before you set it up.</strong></p>
          <p>A canteen that feeds a mill&apos;s own workers and a dhaba that sells to the public may be treated differently by the authority, and that is a question for your adviser. What the till can do is hold whatever rates apply and put the right one on each order.</p>
          <h3>How EasAlpha handles it</h3>
          <ul>
            <li><strong>Two rates, chosen per order.</strong> Add a card rate and a cash rate under tax settings. The cashier picks the rate for each order, or No Tax where it applies. Tie the card rate to your card and wallet payment accounts and it is only offered once one of those payments is chosen.</li>
            <li><strong>Inclusive or exclusive.</strong> Set per item or per category whether the menu price includes tax or has it added on top, so the board above the counter and the bill agree.</li>
            <li><strong>The invoice reaches PRA.</strong> Invoices go to the authority your branch is registered with once your credentials are entered; we set up the connection with you. Until then a sandbox issues test numbers.</li>
            <li><strong>Outages do not lose invoices.</strong> Orders paid during load-shedding are queued and submitted when the line returns, and a status screen shows sent, accepted and failed.</li>
          </ul>
          <p>The <Link href="/fbr-pos-integration" className={GUIDE_LINK}>e-invoicing guide</Link> explains the filing step by step, for PRA and for the other authorities.</p>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading eyebrow="Faisalabad trade" title="Six things a Faisalabad till has to cope with" text="All of them on the till today, on the plans shown on the pricing page." />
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
          <FeatureRow eyebrow="Canteens and staff" title="A canteen that feeds a shift without touching cash" text="Workers are enrolled once with a fingerprint id. At the kiosk a finger and a tap on the dish gives a token; the counter serves tokens oldest first. One meal per session is enforced in the database, so two kiosks cannot double-serve. The company's share of each meal is recorded as subsidy, and the worker's share is added as a line in the monthly payroll run."
            bullets={["Fingerprint or card reader that types an id, no driver needed", "One meal per worker per session, company subsidy per dish", "Meals deducted from salary in the payroll run (Business plan)"]}
            shot={SHOTS.attendance} caption="Attendance and enrolment" href="/canteen-management-system" hrefLabel="How the canteen works" />
          <FeatureRow flip eyebrow="Kitchen" title="Roti, salan and the tandoor, each with its own ticket" text="Every product belongs to a station. One order with two salans, a dozen rotis and lassi becomes tickets on the right screens or printers, each with a timer that turns amber, then red. When the table adds four more rotis, the tandoor gets a CHANGED ticket and nothing is made twice. With the line down the till prints kitchen tickets on its own printer."
            bullets={["Stations with their own screen or printer", "Token screen for counter orders with a sound when ready", "Printed kitchen tickets as the fallback during an outage"]}
            shot={SHOTS.kitchen} caption="Kitchen display" href="/kitchen-display-system" hrefLabel="How the kitchen display works" />
        </div>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Your first week" title="Getting a Faisalabad restaurant or canteen live" />
        <GuideText className="mx-0 mt-8">
          <h3>Day one: menu and till</h3>
          <p>Import the menu from Excel or CSV, with Urdu names beside the English if you like, and add the set meals as deals with their choices. Install the desktop till from the <Link href="/download" className={GUIDE_LINK}>download page</Link> on the counter PC and connect an ESC/POS receipt printer and a cash drawer.</p>
          <h3>Day two: tax, payments and khata</h3>
          <p>Add the card and cash tax rates and switch on the payment methods you take: cash, card, JazzCash, EasyPaisa, Raast QR and bank transfer. Add the offices that order on account as customers with a credit limit each. Enter the PRA registration details for the branch when you have them.</p>
          <h3>Rest of the week: canteen, kitchen and stock</h3>
          <p>For a mill canteen, enrol the workers&apos; fingerprint ids and set the day&apos;s plan with the worker&apos;s price per dish. Pair a tablet as the kitchen screen, and on Pro add recipes so flour, meat and oil come off stock with each order; the <Link href="/restaurant-inventory-software" className={GUIDE_LINK}>inventory guide</Link> shows how.</p>
          <p>Starter is {price(0)} a month, Pro {price(1)} and Business {price(2)}, with no setup fee and no per-order fees. Tax invoices and the kitchen display need Pro, which also covers a second branch; the canteen and payroll need Business. The full comparison is on the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link> and every feature is on the <Link href="/features" className={GUIDE_LINK}>features page</Link>.</p>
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
          <SectionHeading align="left" eyebrow="Questions" title="About EasAlpha in Faisalabad" text="PRA rates, canteens, khata, load-shedding and support." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Ring up your first Faisalabad order today" text={`Add your menu, set the card and cash rates and take a test order on the PC you already have. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/contact", label: "Book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
