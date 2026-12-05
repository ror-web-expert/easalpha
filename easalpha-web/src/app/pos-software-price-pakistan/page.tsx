import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { Banknote, Building2, FileCheck2, FileText, Lock, Percent, Wrench } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { PLANS, TRIAL_DAYS, formatMoney, yearlyMinor } from "@/components/site/site-helpers";

const SLUG = "pos-software-price-pakistan";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "POS software price in Pakistan: full cost guide", description: "POS software price in Pakistan, in rupees: monthly plans, the hardware a restaurant needs, setup and FBR fees, and the fee questions to ask any vendor.", path: `/${SLUG}` });

const pkr = (minor: number) => formatMoney(minor, "PKR");
const monthly = (i: number) => pkr(PLANS[i].pricePkrMinor);
const yearly = (i: number) => pkr(yearlyMinor(PLANS[i].pricePkrMinor));

const FAQ = [
  { q: "How much does restaurant POS software cost in Pakistan?", a: `Subscription software for a restaurant is usually priced per month, per branch or per till. EasAlpha is ${monthly(0)}, ${monthly(1)} or ${monthly(2)} a month, with yearly billing at ten months' price. On top of the software, budget for a receipt printer, a cash drawer and either a PC you already own or a touch terminal.` },
  { q: "Is there a free POS for restaurants?", a: "Some vendors offer a free basic plan or a free trial. Check what the free version leaves out: tax invoices, the kitchen display, stock and more than one till are the usual limits. EasAlpha has no free plan, but every plan starts with a free trial that runs on the Business plan, with no card needed." },
  { q: "Do I have to pay extra for FBR or PRA integration?", a: "With some vendors, yes: tax integration is sold as a monthly add-on or a one-time setup job. On EasAlpha, tax invoices are part of the Pro and Business plans. Invoices go to the authority your branch is registered with (FBR, PRA, SRB, KPRA or BRA) once your credentials are entered, and we set up the connection with you." },
  { q: "Do I need to buy a special POS machine?", a: "No. The desktop till runs on Windows, macOS and Linux, so a laptop or PC you already own works. A touch terminal is faster at a busy counter but not required. You do need an ESC/POS thermal printer for receipts, and a cash drawer that plugs into the printer if you take cash." },
  { q: "Are there per-order or commission fees?", a: "Not on EasAlpha: the price is the monthly plan, however many orders you ring up, and orders from your own ordering website carry no commission. Delivery apps such as Foodpanda charge their own commission, which is separate from any POS." },
  { q: "What happens if I stop paying?", a: "Monthly plans cancel any time and run to the end of the paid month. If an account has no plan after the trial it goes read-only: you can still log in and export your data, and nothing is deleted without your say." },
];

const QUESTIONS = [
  { icon: Wrench, tile: TILE_ORANGE, title: "Is there a setup fee?", text: "Some vendors charge a one-time fee to enter your menu, stock items and recipes, often scaled to the size of the menu and charged per branch. Ask what it covers and whether you can do the setup yourself instead.", ours: "No setup fee. Import the menu from Excel or CSV, or we help you over WhatsApp." },
  { icon: Building2, tile: TILE_NAVY, title: "How is a second branch priced?", text: "Many systems are priced per branch, so two outlets cost twice the subscription. Others price per till or per device, and some charge for each kitchen screen.", ours: "Business covers up to 20 branches. Kitchen screens, token screens and rider phones do not count as tills." },
  { icon: FileCheck2, tile: TILE_ORANGE, title: "What does tax integration cost?", text: "FBR, PRA, SRB and KPRA integration is sometimes a monthly add-on and sometimes a one-time job. Ask whether it is per branch, and who handles the registration details.", ours: "Included on Pro and Business. We set up the connection with you, branch by branch." },
  { icon: Percent, tile: TILE_NAVY, title: "Is there a fee per order?", text: "Some systems take a small amount per order or a commission on online orders. It looks harmless until a busy month, when it can exceed the subscription.", ours: "No per-order fees, and no commission on your own ordering website." },
  { icon: Lock, tile: TILE_ORANGE, title: "How long is the contract?", text: "Ask about the minimum term, the notice period, the cancellation fee and whether the price can rise during the term. A yearly discount is fine; a three-year lock-in deserves a careful read.", ours: "No contract. Monthly cancels any time; yearly is ten months' price for twelve." },
  { icon: FileText, tile: TILE_NAVY, title: "Can I take my data with me?", text: "Your sales history, customer list and khata balances belong to you. Ask how you export them, in what format, and whether the export still works after you stop paying.", ours: "27 reports with CSV and PDF export, and a read-only account keeps export working." },
];

const SOURCES = [
  { label: "W11stop, POS printers category (Black Copper 80 mm receipt printers)", href: "https://w11stop.com/pos-printers" },
  { label: "W11stop, Black Copper BC-85AC thermal receipt printer", href: "https://w11stop.com/pos-printers/black-copper-printer-bc-85ac-price-in-pakistan" },
  { label: "W11stop, cash drawer category (BayLan cash drawers)", href: "https://w11stop.com/cash-drawer" },
  { label: "W11stop, POS terminal category (HP RP2 and Posiflex JIVA XT-3815)", href: "https://w11stop.com/pos-terminal" },
  { label: "MB Communication, Honeywell Youjie ZL2200 barcode scanner", href: "https://mbcommunication.com.pk/barcode-scanner/1777-honeywell-youjie-zl2200" },
  { label: "W11stop, Honeywell Xenon 1900 barcode scanner", href: "https://w11stop.com/computing-and-gaming/pos-systems/barcode-scanner/honeywell-xenon-1900-scanner" },
];

const TH = "px-4 py-3 text-left text-sm font-bold text-[#0B1F3A]";
const TD = "border-t border-slate-200 px-4 py-3 align-top text-[15px] text-slate-700";

export default function PosSoftwarePricePakistanPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="POS software price in Pakistan" title="POS software price in Pakistan: what a restaurant really pays"
        text={`The monthly fee is only one line of the bill. This guide puts the whole cost in rupees: the software, the printer and drawer, the setup, tax integration and the fees that only show up in the contract. EasAlpha plans start at ${monthly(0)} a month.`}
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.till} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={Banknote} title={`From ${monthly(0)}`} text="a month, no per-order fees" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="The short answer" title="Four parts to the cost of a restaurant POS" />
        <GuideText className="mx-0 mt-8">
          <p>When an owner asks what a POS costs, the vendor usually quotes the software. The real figure has four parts. The first is the <strong>software</strong>, now almost always a monthly or yearly subscription. The second is <strong>hardware</strong>: the screen the cashier uses, a receipt printer, a cash drawer, and perhaps a scanner, a kitchen screen and a tablet for the floor. The third is <strong>setup</strong>: getting the menu, prices, stock items and staff into the system and training the cashiers. The fourth is <strong>the fees around the edges</strong>: tax integration, extra branches, per-order charges and whatever the contract says about leaving.</p>
          <p>Two systems with the same monthly price can differ by a lot once those are added up. A cheap plan with a setup fee per branch, a paid add-on for FBR or PRA invoices and a three-year term can cost more in the first year than a dearer plan with none of those. Below is each part, with real numbers where we could find them.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Software" title="EasAlpha plans in rupees" text="Billed monthly or yearly. Yearly is ten months' price for twelve. Prices exclude sales tax where it applies." />
        <Reveal className="mt-10 overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-[0_10px_30px_-20px_rgba(11,31,58,0.4)]">
          <table className="w-full min-w-[720px] border-collapse">
            <caption className="sr-only">EasAlpha plans and prices in Pakistani rupees</caption>
            <thead className="bg-[#F4F7FB]">
              <tr><th scope="col" className={TH}>Plan</th><th scope="col" className={TH}>Monthly</th><th scope="col" className={TH}>Yearly</th><th scope="col" className={TH}>Tills, staff, branches</th><th scope="col" className={TH}>What it adds</th></tr>
            </thead>
            <tbody>
              {PLANS.map((p, i) => (
                <tr key={p.code}>
                  <th scope="row" className={`${TD} font-bold text-[#0B1F3A]`}>{p.name}</th>
                  <td className={TD}>{monthly(i)}</td>
                  <td className={TD}>{yearly(i)}</td>
                  <td className={TD}>{`${p.limits.tills === null ? "Unlimited tills" : `${p.limits.tills} ${p.limits.tills === 1 ? "till" : "tills"}`}, ${p.limits.staff === null ? "unlimited staff" : `${p.limits.staff} staff logins`}, ${p.limits.branches === 1 ? "1 branch" : `up to ${p.limits.branches} branches`}`}</td>
                  <td className={TD}>{[
                    "Offline selling and receipts, customers, khata and expenses, 300 WhatsApp messages a month",
                    "Kitchen display, inventory with recipe deduction, riders and tables, online ordering and QR, tax invoices, 1,000 WhatsApp messages a month",
                    "Loyalty and vouchers, attendance and payroll, Foodpanda orders, custom domain, WhatsApp from your own number, 3,000 messages a month",
                  ][i]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Reveal>
        <GuideText className="mx-0 mt-8">
          <p>Every plan starts with a {TRIAL_DAYS}-day free trial that runs on Business, so you can try every feature on your own menu before you choose. No card is needed to start, and when the trial ends you pay by card, bank transfer, JazzCash or EasyPaisa. There is no setup fee and no per-order fee, and a plan can be changed at any time. The full comparison, including the dollar prices for restaurants outside Pakistan, is on the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link>, and the complete list of what each area does is on the <Link href="/features" className={GUIDE_LINK}>features page</Link>.</p>
          <p>Starter suits a single takeaway counter. Most restaurants want Pro for the kitchen display, tables, riders, recipe costing and tax invoices. Business is for more than one branch, or for loyalty, payroll and Foodpanda orders.</p>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Hardware" title="What to budget for the counter" text="Prices from Pakistani retailers' websites on 6 December 2026. They change with the exchange rate, so check before you buy." />
        <Reveal className="mt-10 overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-[0_10px_30px_-20px_rgba(11,31,58,0.4)]">
          <table className="w-full min-w-[720px] border-collapse">
            <caption className="sr-only">POS hardware and typical prices in Pakistan</caption>
            <thead className="bg-[#F4F7FB]">
              <tr><th scope="col" className={TH}>Item</th><th scope="col" className={TH}>Do you need it?</th><th scope="col" className={TH}>Listed price</th></tr>
            </thead>
            <tbody>
              <tr><th scope="row" className={`${TD} font-bold text-[#0B1F3A]`}>PC or laptop</th><td className={TD}>Yes, one per till. Any Windows, macOS or Linux machine that runs a browser well; a laptop you already own is fine to start.</td><td className={TD}>Varies too much to quote; often nothing if you reuse one</td></tr>
              <tr><th scope="row" className={`${TD} font-bold text-[#0B1F3A]`}>Touch POS terminal</th><td className={TD}>Optional. Faster at a busy counter and tidier than a laptop; the desktop till supports touch and a kiosk mode.</td><td className={TD}>Rs 97,700 to Rs 115,500 (two models at one retailer)</td></tr>
              <tr><th scope="row" className={`${TD} font-bold text-[#0B1F3A]`}>80 mm thermal receipt printer</th><td className={TD}>Yes. It must speak ESC/POS, on USB or the network. A second one in the kitchen prints tickets.</td><td className={TD}>Rs 11,000 to Rs 25,300</td></tr>
              <tr><th scope="row" className={`${TD} font-bold text-[#0B1F3A]`}>Cash drawer</th><td className={TD}>If you take cash. It plugs into the receipt printer and opens when a cash payment is taken.</td><td className={TD}>Rs 13,000 to Rs 13,510</td></tr>
              <tr><th scope="row" className={`${TD} font-bold text-[#0B1F3A]`}>Barcode scanner</th><td className={TD}>Only if you sell packed items, bakery goods with labels or scale-labelled items. A basic USB scanner is enough.</td><td className={TD}>Rs 5,200 (1D laser) to Rs 27,000 (2D imager)</td></tr>
              <tr><th scope="row" className={`${TD} font-bold text-[#0B1F3A]`}>Tablets</th><td className={TD}>Optional: an Android tablet as the kitchen display, the order-ready screen or the waiter&apos;s order-taker. Mid-range is enough.</td><td className={TD}>Not quoted: prices vary widely by model</td></tr>
              <tr><th scope="row" className={`${TD} font-bold text-[#0B1F3A]`}>UPS</th><td className={TD}>Strongly advised where load-shedding is common, so the till and printer ride through the switch to the generator.</td><td className={TD}>Not quoted: depends on the load</td></tr>
            </tbody>
          </table>
        </Reveal>
        <GuideText className="mx-0 mt-8">
          <p>A one-counter takeaway can start with a laptop it already has, one receipt printer and one cash drawer. A restaurant with a kitchen usually adds a second printer or a tablet for the kitchen screen. A busy outlet with two counters, a kitchen and waiters adds a touch terminal per till and a tablet per waiter. Kitchen screens, token screens and order-taker tablets do not count as tills on any EasAlpha plan, so adding them changes the hardware bill but not the subscription. Install the till from the <Link href="/download" className={GUIDE_LINK}>download page</Link> on the machine you have before you buy anything new; you may find it is enough.</p>
          <p>Ask any vendor whether their software only runs on hardware they sell. EasAlpha prints to any ESC/POS printer and runs on ordinary computers and tablets, so you buy from whichever shop gives the best price and warranty.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="Before you sign" title="Six fee questions to ask any POS vendor" text="Each one with the general point, then EasAlpha's own answer." />
        <ul className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {QUESTIONS.map((f, i) => (
            <Reveal as="li" key={f.title} delay={(i % 3) * 70} className={`flex gap-4 p-6 ${CARD}`}>
              <span className={f.tile}><f.icon className="h-6 w-6" /></span>
              <div>
                <h3 className="font-bold text-[#0B1F3A]">{f.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-slate-600">{f.text}</p>
                <p className="mt-3 text-[15px] font-semibold leading-relaxed text-[#0B1F3A]">EasAlpha: {f.ours}</p>
              </div>
            </Reveal>
          ))}
        </ul>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Value, not just price" title="Where the money is really saved or lost" />
        <GuideText className="mx-0 mt-8">
          <h3>Tax charged at the wrong rate</h3>
          <p>In several provinces a restaurant bill paid by card or wallet carries a lower sales tax rate than one paid in cash. A till that cannot hold both rates either overcharges card customers or underpays the authority. In EasAlpha the cashier picks the tax rate for each order, or No Tax, so a card rate and a cash rate can both be set up. Our <Link href="/fbr-pos-integration" className={GUIDE_LINK}>FBR and PRA guide</Link> explains how the invoices are filed.</p>
          <h3>Stock that walks out of the kitchen</h3>
          <p>When every dish deducts its ingredients on completion, you can compare what the kitchen should have used with what the count says it did. The gap is waste or over-portioning. The <Link href="/restaurant-inventory-software" className={GUIDE_LINK}>inventory guide</Link> shows how actual against theoretical works.</p>
          <h3>Sales lost in a power cut</h3>
          <p>A cloud-only till that stops when the internet drops costs you the orders you cannot ring up and the ones you write on paper and forget. EasAlpha&apos;s till keeps selling, taking cash and printing with no connection and syncs in order when the line returns. The <Link href="/offline-pos-system" className={GUIDE_LINK}>offline guide</Link> lists exactly what works and what waits.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Sources" title="Sources, checked 6 Dec 2026" text="Hardware prices as listed on each retailer's website on that date. Stock and prices change often." />
        <ol className="mt-8 max-w-3xl list-decimal space-y-2 pl-5 text-[15px] text-slate-700 marker:text-[#FF7A1A]">
          {SOURCES.map((s) => (
            <li key={s.href}><a href={s.href} target="_blank" rel="noopener" className={GUIDE_LINK}>{s.label}</a></li>
          ))}
        </ol>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About POS prices in Pakistan" text="Cost, free plans, tax fees, hardware and leaving." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Try it before you spend a rupee" text={`Install the till on the PC you already have, add your menu and ring up a test order today. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/pricing", label: "See the plans" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
