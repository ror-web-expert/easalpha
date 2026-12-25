import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { Globe } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, HeroChip, PageHero, Section, SectionHeading, SHOTS } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "foodics-alternative";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Foodics alternative: EasAlpha vs Foodics", description: "A Foodics alternative: EasAlpha and Foodics compared on countries, published prices, hardware, payments, offline selling and back office, with sources.", path: `/${SLUG}` });

const FAQ = [
  { q: "Is Foodics available in Pakistan?", a: "Foodics' website lists support phone numbers for Saudi Arabia, the United Arab Emirates, Egypt, Kuwait and Jordan, and pricing pages for KSA, Egypt, UAE, Kuwait, Oman and Qatar. Pakistan is not among them as of 22 December 2026. EasAlpha is sold in Pakistan and in any other country, priced in rupees or US dollars." },
  { q: "What does Foodics cost?", a: "Foodics' global pricing page lists three bundles billed annually: Starter at USD 684 a year, Basic at USD 900 a year and Advanced at USD 1,500 a year, and says a quote follows based on your hardware and software. Its Saudi page prices per branch with hardware included and no upfront payment. EasAlpha's plans are Rs 1,825, Rs 3,649 and Rs 6,569 a month in Pakistan, or $13.87, $28.47 and $50.37 elsewhere, monthly or yearly, with no hardware to buy from us." },
  { q: "Do I have to use Foodics Pay?", a: "Foodics' pages say payment services are provided by Foodics Pay, a company licensed by and under the supervision of the Saudi Central Bank, with daily settlements. Whether a restaurant must use it was not stated on the pages we could open, so ask Foodics. EasAlpha does not process cards: you keep the card machine from your own bank and the cashier records the card payment on the till." },
  { q: "Does Foodics work offline?", a: "We could not find a statement about offline selling on the Foodics pages we read, which describe a cloud-based POS. Ask Foodics what happens with no internet. EasAlpha's till is a desktop app that saves orders, cash and khata payments, receipts and shift closes on the device with no internet, then syncs in order." },
  { q: "Does EasAlpha do ZATCA e-invoicing for Saudi Arabia?", a: "No. Foodics says its receipts comply with ZATCA's regulations out of the box. EasAlpha's tax invoicing is built for Pakistan: invoices go to FBR or the provincial authority your branch is registered with. Elsewhere it records VAT at your own rates on receipts and reports without filing to an authority." },
  { q: "When is Foodics the better choice?", a: "For a restaurant in Saudi Arabia or the Gulf that wants ZATCA compliance, a vendor with an Arabic-language site and local support lines, and hardware and payments from one company. Foodics is built around that market; EasAlpha is built around Pakistan and restaurants anywhere that want to run on their own PC." },
];

const ROWS: [string, string, string][] = [
  ["Where it is sold", "Any country. Any three-letter currency and your own VAT or sales tax rates; billing in rupees or US dollars.", "Support lines for Saudi Arabia, the UAE, Egypt, Kuwait and Jordan; pricing pages for KSA, Egypt, UAE, Kuwait, Oman and Qatar [1][2][3]."],
  ["Published price", "Starter Rs 1,825 / $13.87, Pro Rs 3,649 / $28.47, Business Rs 6,569 / $50.37 a month. No per-order fees, no setup fee.", "Global page: Starter USD 684, Basic USD 900, Advanced USD 1,500 a year, billed annually, then a quote based on hardware and software [1]. KSA page: per branch, hardware included, no upfront payment, VAT exclusive [2]."],
  ["Hardware", "Your own Windows, Mac or Linux PC or touch terminal, any ESC/POS printer, tablets for the kitchen and floor.", "Hardware is included in the KSA bundles [2]; the device platform is not covered by the sources we could open; ask Foodics."],
  ["Selling offline", "Orders, cash and khata payments, receipts, kitchen tickets and shift close all work with no internet, then sync in order.", "Not covered by the sources we could open; ask Foodics."],
  ["Card processing", "Not a processor. Keep your bank's card machine; the till records the card payment.", "Foodics Pay, licensed by and under the supervision of the Saudi Central Bank, with daily settlements [3][4]; whether it is required is not covered by the sources we could open."],
  ["Tax invoices", "Invoices go to the authority your branch is registered with in Pakistan (FBR, PRA, SRB, KPRA or BRA). No ZATCA filing.", "Receipts compliant with ZATCA's regulations out of the box, at no extra cost [4]."],
  ["Kitchen display", "Stations, timers that turn amber then red, bump, changed and cancelled tickets (Pro and Business). Needs the connection; kitchen printers are the fallback.", "Not covered by the sources we could open; ask Foodics."],
  ["Recipe inventory", "Recipes and sub-recipes deduct stock as orders complete; food cost % per dish, actual vs theoretical (Pro and Business).", "Inventory management with costing and purchasing in the Basic and Advanced bundles [1]."],
  ["Tables and promotions", "Floors and tables with QR cards, running bills, service charge (Pro and Business); promotions, vouchers and loyalty (Business).", "Table management, timed events, coupons, promotions and gift cards in Basic and Advanced; a customer management module in every bundle [1]."],
  ["Accounts and payroll", "Double-entry books, trial balance, profit and loss, balance sheet; attendance and payroll (Business).", "Not covered by the sources we could open; ask Foodics."],
  ["Khata (customer tabs)", "Orders on account, credit limits, ledger, aging, WhatsApp balance message on payment.", "Not covered by the sources we could open; ask Foodics."],
  ["Contract", "None. Monthly plans cancel any time; yearly is ten months' price.", "Billed annually [1][2]; contract length and cancellation terms are not covered by the sources we could open."],
];

const SOURCES = [
  { href: "https://www.foodics.com/pricing", label: "Foodics: Pricing (global page, bundles in USD billed annually)" },
  { href: "https://www.foodics.com/foodics-pricing-ksa/", label: "Foodics: Pricing KSA (per branch, hardware included, no upfront payments, VAT exclusive)" },
  { href: "https://www.foodics.com/", label: "Foodics: home page (country support lines, Foodics Pay settlement note)" },
  { href: "https://www.foodics.com/point-of-sale-restaurant-management-system/", label: "Foodics: Point of Sale and restaurant management system (ZATCA compliance, cloud-based solution, Foodics Pay licence note)" },
];

export default function FoodicsAlternativePage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Foodics alternative" title="A Foodics alternative for restaurants outside the Gulf, on your own PC"
        text="Foodics is a well-known restaurant POS in Saudi Arabia and the Gulf, sold as a bundle of software, hardware and payments with ZATCA compliance built in. EasAlpha is a different shape: any country, any PC, published monthly prices and no payment processing. Here is a fair side-by-side, with sources."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.till} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={Globe} title="Any country" text="any currency, no contract" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="The short version" title="A Gulf bundle against software you run yourself" />
        <GuideText className="mx-0 mt-8">
          <p>Foodics sells a cloud POS for the Middle East. Its website lists support lines for Saudi Arabia, the UAE, Egypt, Kuwait and Jordan and separate pricing pages for six countries, its Saudi bundles include hardware, and payments run through Foodics Pay, a company it says is licensed by the Saudi Central Bank. Receipts comply with ZATCA&apos;s e-invoicing rules out of the box. For a restaurant in Riyadh or Dubai that wants one vendor for all of it, that is a strong offer.</p>
          <p>EasAlpha sells software only. The till is a desktop app you install on a PC you already own, it prints to any ESC/POS printer, and it keeps working with no internet. Card payments go through your own bank&apos;s machine and are recorded on the till. The back office includes stock with recipes, double-entry accounts, khata, payroll and tax invoices for Pakistan. Plans are monthly or yearly with published prices, no contract and no per-order fees.</p>
          <p>People look for a Foodics alternative for three common reasons: Foodics is not sold where they are, they want to keep their own hardware and card machine, or they want a price they can see before a sales call. If you are in Saudi Arabia and need ZATCA compliance, Foodics may be the right answer. Every claim about Foodics below comes from Foodics&apos; own pages, listed under Sources at the end, as they read on 22 December 2026.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="Side by side" title="Foodics vs EasAlpha on the points that decide a purchase" text="Numbers in brackets point to the sources at the end of the page. Where a source did not cover a point, we say so rather than guess." />
        <Reveal className="mt-12 overflow-x-auto rounded-[20px] border border-[#E6EBF2] bg-white">
          <table className="w-full min-w-[720px] text-left text-[15px] leading-relaxed">
            <thead className="bg-[#F4F7FB] text-[#0B1F3A]">
              <tr><th scope="col" className="px-5 py-4 font-bold">Criterion</th><th scope="col" className="px-5 py-4 font-bold">EasAlpha</th><th scope="col" className="px-5 py-4 font-bold">Foodics</th></tr>
            </thead>
            <tbody>
              {ROWS.map(([c, a, b]) => (
                <tr key={c} className="border-t border-[#E6EBF2] align-top">
                  <th scope="row" className="px-5 py-4 font-semibold text-[#0B1F3A]">{c}</th>
                  <td className="px-5 py-4 text-slate-700">{a}</td>
                  <td className="px-5 py-4 text-slate-600">{b}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Reveal>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="The differences in practice" title="What each difference means on a Friday night" />
        <GuideText className="mx-0 mt-8">
          <h3>Where you can buy it</h3>
          <p>Foodics&apos; website speaks to Saudi Arabia, the UAE, Egypt, Kuwait, Jordan, Oman and Qatar. A restaurant in Pakistan, elsewhere in Asia or in Africa is outside that map as far as its pages show. EasAlpha takes any three-letter currency, your own tax rates set as inclusive or exclusive, and bills in US dollars outside Pakistan. Inside Pakistan it adds rupee pricing, JazzCash, EasyPaisa and Raast QR as payment methods, and tax invoices to FBR or the provincial authority. The details are in the <Link href="/restaurant-pos-pakistan" className={GUIDE_LINK}>restaurant POS for Pakistan</Link> guide.</p>
          <h3>Price you can see</h3>
          <p>Foodics publishes yearly bundle prices on its global page, USD 684, 900 and 1,500 a year, and then follows up with a quote built around your hardware and software. Its Saudi page prices per branch with the hardware included. EasAlpha&apos;s prices are on the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link>: $13.87, $28.47 or $50.37 a month (Rs 1,825, Rs 3,649 or Rs 6,569 in Pakistan), yearly at ten months&apos; price, every plan with a {TRIAL_DAYS}-day free trial and no card. There is no setup fee, no hardware bundle and no quote to wait for.</p>
          <h3>Hardware you already own</h3>
          <p>Foodics&apos; Saudi bundles include hardware; the pages we read do not say which devices run the POS. EasAlpha&apos;s till installs on Windows, macOS or Linux from the <Link href="/download" className={GUIDE_LINK}>download page</Link>. It works with touch screens and prints receipts and kitchen tickets to USB or network ESC/POS printers, with a cash drawer, so an existing counter PC is enough to start.</p>
          <h3>Payments and tax</h3>
          <p>With Foodics, payments are offered through Foodics Pay with daily settlement, and receipts carry ZATCA compliance for Saudi Arabia. EasAlpha is not a payment processor. You keep whichever bank or provider gives you the best rate, and the cashier picks Card, Cash, EasyPaisa, JazzCash, Raast QR, bank transfer, khata or a split. On tax, be clear about the gap: EasAlpha files invoices to Pakistan&apos;s authorities and does not do ZATCA e-invoicing. Outside Pakistan it records VAT at your rates on receipts and reports.</p>
          <h3>When the internet drops</h3>
          <p>Foodics describes a cloud-based POS; we could not find what it does with no connection, so ask. EasAlpha&apos;s till treats no internet as normal: orders, cash and khata payments, receipts, kitchen tickets and shift close are saved on the device and sync in order, never twice. The full account, including what needs the line, is in the <Link href="/offline-pos-system" className={GUIDE_LINK}>offline POS guide</Link>.</p>
          <h3>The back office</h3>
          <p>Foodics lists inventory with costing and purchasing, table management, promotions, coupons and gift cards in its Basic and Advanced bundles. EasAlpha keeps stock, accounts and people in the same account as the till: recipes that deduct ingredients, food cost per dish, purchase orders and supplier ledgers, double-entry accounts with a trial balance and balance sheet, khata with credit limits, and payroll with attendance. We could not confirm Foodics&apos; accounting, payroll or customer-credit features from the pages we opened, so we leave them out rather than guess. The <Link href="/features" className={GUIDE_LINK}>features page</Link> lists EasAlpha&apos;s side in full.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="Who should choose which" title="A fair answer for each kind of restaurant" />
        <div className="mt-12 grid gap-5 md:grid-cols-2">
          <Reveal className={`p-7 ${CARD}`}>
            <h3 className="text-lg font-bold text-[#0B1F3A]">Foodics is likely the better fit if</h3>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-slate-600 marker:text-[#FF7A1A]">
              <li>You are in Saudi Arabia or another Gulf country it serves.</li>
              <li>You need ZATCA-compliant e-invoicing from day one.</li>
              <li>You want hardware, software and payments from one vendor with a local support line.</li>
              <li>A yearly bundle with a quote suits how you buy.</li>
            </ul>
          </Reveal>
          <Reveal delay={70} className={`p-7 ${CARD}`}>
            <h3 className="text-lg font-bold text-[#0B1F3A]">EasAlpha is likely the better fit if</h3>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-slate-600 marker:text-[#FF7A1A]">
              <li>You are in Pakistan, or anywhere Foodics does not sell.</li>
              <li>You want to keep your own PC, printers and card machine.</li>
              <li>You need a till that sells through outages, plus recipes, accounts, khata and payroll in one account.</li>
              <li>You want a published monthly price with no contract and no per-order fees.</li>
            </ul>
          </Reveal>
        </div>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Switching" title="Moving from Foodics or any other POS" />
        <GuideText className="mx-0 mt-8">
          <p>Put your menu into a spreadsheet, then import products, categories and prices into EasAlpha from Excel or CSV. Customers, suppliers and employees import from CSV as well. If the export looks nothing like our template, send it to support on WhatsApp or email and we will help map the columns, in English or Urdu, at any hour.</p>
          <p>A sensible order is: import the menu, pair one till with a code, run it beside the old system for a day, then add recipes and opening stock once sales are flowing. Check your current agreement&apos;s end date and any termination terms before you cancel anything.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About switching from Foodics" text="Countries, prices, payments, offline selling and tax." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Sources" title="Sources, checked 22 Dec 2026" />
        <ol className="mt-8 max-w-3xl list-decimal space-y-3 pl-6 text-[15px] leading-relaxed text-slate-700 marker:font-semibold marker:text-[#0B1F3A]">
          {SOURCES.map((s) => (
            <li key={s.href}><a href={s.href} target="_blank" rel="noopener" className={GUIDE_LINK}>{s.label}</a></li>
          ))}
        </ol>
        <p className="mt-6 max-w-3xl text-[15px] leading-relaxed text-slate-600">Foodics&apos; prices and terms change. Confirm them with Foodics before you decide. EasAlpha facts are from our own product as of the same date.</p>
      </Section>

      <CtaBand title="Try a Foodics alternative on the PC you already have" text={`Install the till, import your menu and sell with the internet off. ${TRIAL_DAYS} days free, no card, no contract.`} secondary={{ href: "/download", label: "Download the till" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
