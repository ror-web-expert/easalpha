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

const SLUG = "toast-alternative";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Toast alternative: EasAlpha vs Toast POS", description: "Looking for a Toast alternative? Compare EasAlpha and Toast POS on countries, offline selling, hardware, card processing, contracts and price, with sources.", path: `/${SLUG}` });

const FAQ = [
  { q: "Is Toast available in Pakistan?", a: "Toast's developer documentation says Toast operates in Australia, Canada, Ireland, the United Kingdom and the United States, and that other locations may be added later. Pakistan is not on that list as of 6 December 2026. EasAlpha is sold in Pakistan and in any other country, priced in rupees or US dollars." },
  { q: "Do I have to use Toast's card processing?", a: "Merchant Maverick's review, updated 9 January 2026, says you must use Toast as your payment processor to use the software. EasAlpha does not process cards: you keep the card machine from your own bank and the cashier records the card payment on the till." },
  { q: "Does Toast have a contract?", a: "Merchant Maverick reports contracts of up to three years that renew for another year, with an early termination fee covering the remaining software fees. EasAlpha's monthly plans cancel any time and run to the end of the paid month; yearly plans run to the end of the paid year." },
  { q: "Can I use my own computer instead of buying terminals?", a: "EasAlpha's till is a desktop app for Windows, macOS and Linux, so an existing PC or touch terminal works, with any ESC/POS receipt printer on USB or the network. Merchant Maverick describes Toast as Android-based with its own hardware, sold from $0 upfront if you accept a higher processing rate." },
  { q: "Which one works better offline?", a: "Both keep taking orders when the internet drops. Toast's documentation says devices store orders locally and send them to Toast's cloud once the connection returns. EasAlpha's till saves orders, cash and khata payments, receipts and shift closes on the device and syncs them in order with no duplicates." },
  { q: "When is Toast the better choice?", a: "For a restaurant in the US, Canada, the UK, Ireland or Australia that wants card processing, hardware and payroll from one vendor and is comfortable with a processing agreement. Toast is built around that bundle; EasAlpha is not a payments company." },
];

const ROWS: [string, string, string][] = [
  ["Where it is sold", "Any country. Any three-letter currency and your own VAT or sales tax rates; billing in rupees or US dollars.", "Australia, Canada, Ireland, the UK and the US, per Toast's developer documentation [1]."],
  ["Selling offline", "Orders, cash and khata payments, receipts, kitchen tickets and shift close all work with no internet, then sync in order.", "Offline mode stores orders on each device and sends them to Toast's cloud when the connection returns [2]."],
  ["Kitchen display", "Stations, timers that turn amber then red, bump, changed and cancelled tickets (Pro and Business). Needs the connection; kitchen printers are the fallback.", "Not covered by the sources we could open; ask Toast."],
  ["Recipe inventory", "Recipes and sub-recipes deduct stock as orders complete; food cost % per dish, actual vs theoretical (Pro and Business).", "Not covered by the sources we could open; ask Toast."],
  ["Accounts", "Double-entry: chart of accounts, journal vouchers, trial balance, profit and loss, balance sheet.", "Not covered by the sources we could open."],
  ["Payroll", "Attendance (fingerprint reader), salary components, advances, tips and commissions (Business).", "Payroll and team management is an add-on with no published price [3]."],
  ["Khata (customer tabs)", "Orders on account, credit limits, ledger, aging, WhatsApp balance message on payment.", "Not covered by the sources we could open."],
  ["Tax invoices in Pakistan", "Invoices go to the authority your branch is registered with (FBR, PRA, SRB, KPRA or BRA) once your credentials are entered.", "Not sold in Pakistan [1]."],
  ["Hardware", "Your own Windows, Mac or Linux PC or touch terminal, any ESC/POS printer, tablets.", "Android-based; Toast hardware from $0 upfront with a higher processing rate [3]."],
  ["Card processing", "Not a processor. Keep your bank's card machine; the till records the card payment.", "Toast Payments is required; Toast can raise processing fees with 30 days' notice [3]."],
  ["Pricing model", "Starter Rs 1,825 / $13.87, Pro Rs 3,649 / $28.47, Business Rs 6,569 / $50.37 a month. No per-order fees.", "$0 a month starter bundle, $69 a month core plan, custom quotes; most add-on prices unpublished [3]."],
  ["Contract", "None. Monthly plans cancel any time; yearly is ten months' price.", "Up to three years, renewing for a year, with an early termination fee [3]."],
];

const SOURCES = [
  { href: "https://doc.toasttab.com/doc/devguide/apiRegionalExpansion.html", label: "Toast developer guide: Technical considerations for regional expansion (countries Toast operates in)" },
  { href: "https://doc.toasttab.com/doc/platformguide/adminOfflineModeOverview.html", label: "Toast platform guide: Offline mode overview" },
  { href: "https://www.merchantmaverick.com/reviews/toast-pos-review/", label: "Merchant Maverick: Toast POS review, last updated 9 January 2026 (pricing, hardware, payments, contract)" },
];

export default function ToastAlternativePage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Toast alternative" title="A Toast alternative that runs on your own PC and sells offline"
        text="Toast is a strong restaurant POS for the five countries it sells in, built around its own hardware and card processing. EasAlpha is a different shape: any country, any PC, no processing agreement and no contract. Here is a fair side-by-side, with sources."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.till} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={Globe} title="Any country" text="any currency, no contract" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="The short version" title="Two different ideas of what a POS should be" />
        <GuideText className="mx-0 mt-8">
          <p>Toast sells a package: Android-based terminals, the POS software, card processing through Toast, and add-ons such as payroll, all from one company. For a restaurant in the US that wants one vendor for everything, that is a real advantage. The trade-off is that the pieces come together. Merchant Maverick&apos;s review, updated in January 2026, says you must use Toast as your payment processor and that contracts can run up to three years.</p>
          <p>EasAlpha sells software only. The till is a desktop app you install on a PC you already own, it prints to any ESC/POS printer, and it keeps working with no internet. Card payments go through your own bank&apos;s machine and are recorded on the till. The back office includes stock with recipes, double-entry accounts, khata, payroll and tax invoices for Pakistan. Plans are monthly or yearly with no contract and no per-order fees.</p>
          <p>People search for a Toast alternative for three common reasons: Toast is not sold in their country, they want to keep their own hardware and card processor, or they do not want a multi-year agreement. If none apply, Toast may suit you well. Every claim about Toast below comes from Toast&apos;s own documentation or a dated review, listed under Sources at the end.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="Side by side" title="EasAlpha and Toast on the points that decide a purchase" text="Numbers in brackets point to the sources at the end of the page. Where a source did not cover a point, we say so rather than guess." />
        <Reveal className="mt-12 overflow-x-auto rounded-[20px] border border-[#E6EBF2] bg-white">
          <table className="w-full min-w-[720px] text-left text-[15px] leading-relaxed">
            <thead className="bg-[#F4F7FB] text-[#0B1F3A]">
              <tr><th scope="col" className="px-5 py-4 font-bold">Criterion</th><th scope="col" className="px-5 py-4 font-bold">EasAlpha</th><th scope="col" className="px-5 py-4 font-bold">Toast</th></tr>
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
          <p>Toast&apos;s developer guide lists five countries: Australia, Canada, Ireland, the United Kingdom and the United States. A restaurant in Pakistan, the Gulf or most of Asia and Africa cannot sign up. EasAlpha takes any three-letter currency, your own tax rates set as inclusive or exclusive, and bills in US dollars outside Pakistan. Inside Pakistan it adds rupee pricing, JazzCash, EasyPaisa and Raast QR as payment methods, and tax invoices to FBR or the provincial authority. The details are in the <Link href="/restaurant-pos-pakistan" className={GUIDE_LINK}>restaurant POS for Pakistan</Link> guide.</p>
          <h3>Hardware you already own</h3>
          <p>Toast is Android-based and sells its own terminals, with hardware from $0 upfront if you accept a higher processing rate. EasAlpha&apos;s till installs on Windows, macOS or Linux from the <Link href="/download" className={GUIDE_LINK}>download page</Link>. It works with touch screens and prints receipts and kitchen tickets to USB or network ESC/POS printers, with a cash drawer.</p>
          <h3>Card processing</h3>
          <p>With Toast, payments are part of the deal. Merchant Maverick also notes Toast can raise processing fees during the contract with 30 days&apos; written notice. EasAlpha is not a payment processor. You keep whichever bank or provider gives you the best rate, and the cashier picks Card, Cash, EasyPaisa, JazzCash, Raast QR, bank transfer, khata or a split. The honest flip side: EasAlpha has no integrated card terminal today, so the amount is keyed on the bank&apos;s machine.</p>
          <h3>Contract and price</h3>
          <p>Merchant Maverick lists a $0 bundle, a $69 a month core plan and custom quotes, with most add-on prices unpublished, and contracts of up to three years that renew automatically for a year. EasAlpha&apos;s prices are on the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link>: $13.87, $28.47 or $50.37 a month (Rs 1,825, Rs 3,649 or Rs 6,569 in Pakistan), yearly at ten months&apos; price, every plan with a {TRIAL_DAYS}-day free trial and no card. There is no setup fee and no lock-in.</p>
          <h3>When the internet drops</h3>
          <p>Toast&apos;s offline mode stores orders on each device and sends them to Toast&apos;s cloud when the connection returns; online orders placed during the outage arrive after it ends. EasAlpha&apos;s till treats no internet as normal: orders, cash and khata payments, receipts, kitchen tickets and shift close are saved on the device and sync in order, never twice. The full account, including what needs the line, is in the <Link href="/offline-pos-system" className={GUIDE_LINK}>offline POS guide</Link>.</p>
          <h3>The back office</h3>
          <p>EasAlpha keeps stock, accounts and people in the same account as the till: recipes that deduct ingredients, food cost per dish, purchase orders and supplier ledgers, double-entry accounts with a trial balance and balance sheet, khata with credit limits, and payroll with attendance. Toast offers payroll as an add-on. We could not confirm Toast&apos;s inventory and accounting features from sources we could open today, so we leave them out rather than guess. The <Link href="/features" className={GUIDE_LINK}>features page</Link> lists EasAlpha&apos;s side in full.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="Who should choose which" title="A fair answer for each kind of restaurant" />
        <div className="mt-12 grid gap-5 md:grid-cols-2">
          <Reveal className={`p-7 ${CARD}`}>
            <h3 className="text-lg font-bold text-[#0B1F3A]">Toast is likely the better fit if</h3>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-slate-600 marker:text-[#FF7A1A]">
              <li>You are in the US, Canada, the UK, Ireland or Australia.</li>
              <li>You want card processing, terminals and payroll from one vendor and one bill.</li>
              <li>You want hardware with no upfront cost and accept a higher processing rate for it.</li>
              <li>A multi-year agreement is acceptable in return for that bundle.</li>
            </ul>
          </Reveal>
          <Reveal delay={70} className={`p-7 ${CARD}`}>
            <h3 className="text-lg font-bold text-[#0B1F3A]">EasAlpha is likely the better fit if</h3>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-slate-600 marker:text-[#FF7A1A]">
              <li>You are outside Toast&apos;s five countries, including Pakistan.</li>
              <li>You want to keep your own PC, printers and card processor.</li>
              <li>You need recipes, accounts, khata and payroll in the same account as the till.</li>
              <li>You want monthly billing with no contract and no per-order fees.</li>
            </ul>
          </Reveal>
        </div>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Switching" title="Moving from Toast or any other POS" />
        <GuideText className="mx-0 mt-8">
          <p>Put your menu into a spreadsheet, then import products, categories and prices into EasAlpha from Excel or CSV. Customers, suppliers and employees import from CSV as well. If the export looks nothing like our template, send it to support on WhatsApp or email and we will help map the columns, in English or Urdu, at any hour.</p>
          <p>A sensible order is: import the menu, pair one till with a code, run it beside the old system for a day, then add recipes and opening stock once sales are flowing. Check your current agreement&apos;s end date and any termination terms before you cancel anything.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About switching from Toast" text="Countries, payments, contracts and hardware." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Sources" title="Sources, checked 6 Dec 2026" />
        <ol className="mt-8 max-w-3xl list-decimal space-y-3 pl-6 text-[15px] leading-relaxed text-slate-700 marker:font-semibold marker:text-[#0B1F3A]">
          {SOURCES.map((s) => (
            <li key={s.href}><a href={s.href} target="_blank" rel="noopener" className={GUIDE_LINK}>{s.label}</a></li>
          ))}
        </ol>
        <p className="mt-6 max-w-3xl text-[15px] leading-relaxed text-slate-600">Toast&apos;s prices and terms change. Confirm them with Toast before you decide. EasAlpha facts are from our own product as of the same date.</p>
      </Section>

      <CtaBand title="Try a Toast alternative on the PC you already have" text={`Install the till, import your menu and sell with the internet off. ${TRIAL_DAYS} days free, no card, no contract.`} secondary={{ href: "/download", label: "Download the till" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
