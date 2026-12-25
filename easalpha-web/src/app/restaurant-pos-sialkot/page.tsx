import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { Bike, BookOpen, CloudOff, Factory, Fingerprint, ReceiptText, Utensils } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { OFFICE_ADDRESS, PLANS, TRIAL_DAYS, formatMoney } from "@/components/site/site-helpers";

const SLUG = "restaurant-pos-sialkot";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Restaurant POS in Sialkot: PRA and canteens", description: "Restaurant POS in Sialkot: PRA invoices at card and cash rates, factory canteens, staff meals, khata with monthly bills for export houses and offline selling.", path: `/${SLUG}` });

const price = (i: number) => formatMoney(PLANS[i].pricePkrMinor, "PKR");

const FAQ = [
  { q: "What is the PRA sales tax rate for restaurants in Sialkot?", a: "Sialkot is in Punjab, so the Punjab Revenue Authority's rate applies. News reports of 1 and 3 July 2026, citing PRA, put it at 8% for bills paid by debit or credit card, mobile wallet or QR code, and 16% for cash, under the Punjab Finance Act 2026. Rates change with each budget, so check the current rate on the PRA website or with your tax adviser before you set it up." },
  { q: "Can EasAlpha run a factory's canteen?", a: "Yes, on the Business plan. Workers put a finger on a reader at a kiosk, tap the dish and get a token; one meal per worker per session is enforced, the company's share of each meal is recorded as subsidy, and the worker's share comes off the salary in the monthly payroll run. The canteen management system guide explains the set-up." },
  { q: "An export house orders lunch for its staff and pays monthly. How is that handled?", a: "The company is a customer with a khata. Its orders go on account up to a credit limit, the ledger shows every order and payment with the running balance and how old the open amount is, and the bill for the month downloads as a PDF or goes to the accounts office on WhatsApp. Each payment sends a balance message." },
  { q: "How do I handle meals for my own staff?", a: "An order can be marked as a staff meal, so it is reported as a staff meal rather than as a sale, and the staff meal report lists them. Staff attendance, wages and salaries are in the same account on the Business plan, with advances recovered in the run." },
  { q: "What happens to sales during load-shedding?", a: "The desktop till keeps selling, taking cash and printing receipts with no internet. Orders save on the device and sync in order when the connection returns; tax invoices for those orders are queued and submitted then. Put the till and printer on a UPS so the switch to the generator does not reboot them." },
  { q: "Is there an EasAlpha office in Sialkot?", a: `Our office is in Lahore, at ${OFFICE_ADDRESS}. Set-up in Sialkot is done remotely: send us your menu on WhatsApp, we import it and walk your staff through the till on a call. Support runs 24/7 on WhatsApp and email, in English and Urdu.` },
];

const TRADE = [
  { icon: Factory, tile: TILE_ORANGE, title: "Factory canteens", text: "Sialkot's factories feed their workers on site. A fingerprint at a kiosk, one meal per worker per session, the company's subsidy recorded per dish and the worker's share deducted in payroll, with no cash at the counter." },
  { icon: BookOpen, tile: TILE_NAVY, title: "Khata for the export houses", text: "Companies that order lunch for their office or dinner for a visiting buyer settle monthly. Each has a credit limit, a ledger, an aging view of what is overdue and a monthly bill as a PDF or on WhatsApp, with a balance message after each payment." },
  { icon: Utensils, tile: TILE_ORANGE, title: "Staff meals, counted", text: "Mark an order as a staff meal and it is reported separately as a staff meal rather than as a sale, so the staff meal report and the sales figures both stay honest at the end of the month." },
  { icon: Fingerprint, tile: TILE_NAVY, title: "A workforce on shifts", text: "Attendance rules for shift start, grace minutes, late and half day, overtime on a real check-out, advances recovered in instalments and the monthly run that prices it all, for the restaurant's own staff as well as a canteen's." },
  { icon: Bike, tile: TILE_ORANGE, title: "Delivery to the factory gate", text: "Delivery zones with their own charges for the industrial estates and the cantonment, riders who pair their own phone, status steps to delivered and cash per rider settled at shift end." },
  { icon: CloudOff, tile: TILE_NAVY, title: "Load-shedding", text: "The till keeps the menu, prices and staff PINs on the device. Orders, cash payments and receipts save locally and sync in order when the line returns, and tax invoices for those orders are queued until then." },
];

const SOURCES = [
  { label: "Profit by Pakistan Today, 1 July 2026: Punjab increases restaurant sales tax on digital payments to 8 percent", href: "https://profit.pakistantoday.com.pk/2026/07/01/punjab-increases-restaurant-sales-tax-on-digital-payments-to-8percent-from-today" },
  { label: "ProPakistani, 3 July 2026: Punjab increases restaurant card payment tax", href: "https://propakistani.pk/2026/07/03/punjab-increases-restaurant-card-payment-tax/" },
  { label: "Punjab Revenue Authority (check the current rate here)", href: "https://pra.punjab.gov.pk/" },
];

export default function RestaurantPosSialkotPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Restaurant POS in Sialkot" title="A restaurant POS in Sialkot for PRA invoices, factory canteens and company khata"
        text="Sialkot is a city of export houses and the factories behind them, which means canteens that feed a shift, companies that order for their staff and pay monthly, and visiting buyers to be fed well. Its restaurants file with the Punjab Revenue Authority and work through load-shedding. EasAlpha is POS software in Sialkot for the canteen, the restaurant and the company account."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.till} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={ReceiptText} title="PRA ready" text="card and cash rates per order" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="An exporting city" title="Why food in Sialkot is often a company matter" />
        <GuideText className="mx-0 mt-8">
          <p>Sialkot makes things for the rest of the world, and the people who make them have to eat. Much of the city&apos;s food is sold not to a walk-in guest but to a company: the canteen inside a factory that serves a shift in half an hour, the office that orders lunch for its staff every day and settles at the month&apos;s end, the buyer flown in from Europe who is taken to dinner. The restaurant trade for families and travellers runs alongside all of that.</p>
          <p>So POS software in Sialkot has to be comfortable with accounts as well as cash: a canteen that runs on fingerprints and payroll instead of money, a khata that an accounts office trusts, staff meals that are counted but not sold, and a till that keeps selling when the power goes. Sales tax on restaurant services here is the Punjab Revenue Authority&apos;s, with a rate that depends on how the guest pays. This page covers each of these. For the national picture, including Urdu menus and wallets, see the <Link href="/restaurant-pos-pakistan" className={GUIDE_LINK}>restaurant POS for Pakistan</Link> guide.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Punjab Revenue Authority" title="PRA sales tax in Sialkot: one rate for card, another for cash" />
        <GuideText className="mx-0 mt-8">
          <p>Punjab charges a lower sales tax on a restaurant bill paid digitally than on one paid in cash. According to reports of 1 and 3 July 2026 citing the Punjab Revenue Authority, from 1 July 2026 the rate on bills paid by debit or credit card, mobile wallet or QR code went up from 5% to 8%, while cash and other methods stay at 16%, under the Punjab Finance Act 2026. The sources are listed at the end of this page. <strong>Rates change with the budget, so check the current rate with PRA or your tax adviser before you set it up.</strong></p>
          <p>How a company account paid by bank transfer, or a canteen that serves a factory&apos;s own workers, is treated is a question for your adviser. The till holds whatever rates apply and puts the right one on each order, and the monthly bill to a company shows the tax lines.</p>
          <h3>How EasAlpha handles it</h3>
          <ul>
            <li><strong>Two rates, chosen per order.</strong> Add a card rate and a cash rate under tax settings. The cashier picks the rate for each order, or No Tax where it applies. Tie the card rate to your card and wallet payment accounts and it is only offered once one of those payments is chosen.</li>
            <li><strong>Inclusive or exclusive.</strong> Set per item or per category whether the menu price includes tax or has it added on top, so the printed menu and the bill agree.</li>
            <li><strong>The invoice reaches PRA.</strong> Invoices go to the authority your branch is registered with once your credentials are entered; we set up the connection with you. Until then a sandbox issues test numbers.</li>
            <li><strong>Outages do not lose invoices.</strong> Orders paid during load-shedding are queued and submitted when the line returns, and a status screen shows sent, accepted and failed.</li>
          </ul>
          <p>The <Link href="/fbr-pos-integration" className={GUIDE_LINK}>e-invoicing guide</Link> explains the filing step by step.</p>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading eyebrow="Sialkot trade" title="Six things a Sialkot till has to cope with" text="All of them on the till today, on the plans shown on the pricing page." />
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
          <FeatureRow eyebrow="Canteens and payroll" title="From the kiosk to the payslip without a notebook" text="Workers are enrolled once with a fingerprint id that attendance and the canteen share. At the kiosk a finger and a tap on the dish gives a token; the counter serves tokens oldest first. One meal per session is enforced in the database. The company's share of each meal is recorded as subsidy, and the worker's share appears as a Canteen meals line in the monthly payroll run, which also prices attendance, overtime and advances."
            bullets={["Fingerprint or card reader that types an id, no driver needed", "One meal per worker per session, subsidy per dish", "Meals and attendance priced in the same payroll run (Business plan)"]}
            shot={SHOTS.attendance} caption="Attendance and enrolment" href="/canteen-management-system" hrefLabel="How the canteen works" />
          <FeatureRow flip eyebrow="Close of day" title="Cash, cards, wallets and company accounts, all tied out" text="Each cashier closes a shift with a blind count, and the Z report shows cash, card and wallets with any over or short. Orders on a company khata are recorded on account, not as cash in the drawer, so the count is not expected to hold money that is due at the month's end. The Grand Report ties sales, discounts, tax and payments together before the day is locked."
            bullets={["Opening cash, cash in and out, blind close", "Khata orders on account, not in the drawer count", "27 reports with CSV and PDF export"]}
            shot={SHOTS.grand} caption="Grand Report" href="/customer-khata-app" hrefLabel="How khata works" />
        </div>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Your first week" title="Getting a Sialkot restaurant or canteen live" />
        <GuideText className="mx-0 mt-8">
          <h3>Day one: menu and till</h3>
          <p>Import the menu from Excel or CSV, with Urdu names beside the English if you like. Install the desktop till from the <Link href="/download" className={GUIDE_LINK}>download page</Link> on the counter PC and connect an ESC/POS receipt printer and a cash drawer.</p>
          <h3>Day two: tax, payments and company accounts</h3>
          <p>Add the card and cash tax rates and switch on the payment methods you take: cash, card, bank transfer, JazzCash, EasyPaisa and Raast QR. Add each company that orders on account as a customer with a credit limit and the phone number that should receive the monthly bill. Enter the PRA registration details for the branch when you have them.</p>
          <h3>Rest of the week: canteen, staff and stock</h3>
          <p>For a factory canteen, enrol the workers&apos; fingerprint ids and set the day&apos;s plan with the worker&apos;s price per dish. Add your own staff with their pay frequency, and on Pro add recipes so stock comes off with each order; the <Link href="/restaurant-payroll-software" className={GUIDE_LINK}>payroll guide</Link> covers attendance and the monthly run.</p>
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
          <SectionHeading align="left" eyebrow="Questions" title="About EasAlpha in Sialkot" text="PRA rates, canteens, company khata, staff meals, load-shedding and support." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Open your first company khata in Sialkot today" text={`Add your menu, your tax rates and the companies you feed, and take a test order on the PC you already have. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/contact", label: "Book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
