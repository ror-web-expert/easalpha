import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { Scale } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, HeroChip, PageHero, Section, SectionHeading, SHOTS } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "loyverse-alternative";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Loyverse alternative for growing restaurants", description: "Need a Loyverse alternative? When the free POS stops being enough: sub-recipes, food cost, khata, FBR and PRA invoices, accounts and payroll, compared fairly.", path: `/${SLUG}` });

const FAQ = [
  { q: "Is Loyverse really free?", a: "Loyverse's pricing page says the POS is free to use with optional paid add-ons. The free plan shows sales reports for the last 31 days; unlimited history is $5 a month per store, employee management is $5 a month per employee, and advanced inventory is $25 a month per store, each before taxes." },
  { q: "Is Loyverse good for restaurants?", a: "For a small restaurant, yes in many ways. Its own pages list open tickets per table, dine-in, takeout and delivery, kitchen printers and a free kitchen display, modifiers, and ingredients deducted as dishes sell. It starts to strain when you need prep batches with costing, accounts, khata or tax invoices." },
  { q: "Does Loyverse work offline?", a: "Yes, for sales and shifts. Loyverse's help article says refunds are disabled offline, new customers cannot be added, integrated card terminals do not work and open tickets do not sync between devices until the connection returns. EasAlpha's till also takes khata payments offline and syncs every record in order." },
  { q: "Does Loyverse send invoices to FBR or PRA?", a: "Loyverse's pricing, restaurant and inventory pages do not mention FBR, PRA or any Pakistani tax authority. EasAlpha sends invoices to the authority your branch is registered with (FBR, PRA, SRB, KPRA or BRA) once your credentials are entered; we set up the connection with you." },
  { q: "Can I keep using my phone or tablet?", a: "With Loyverse, yes: it runs on an iPhone, iPad or Android device you own. EasAlpha's till runs on a Windows, Mac or Linux PC, and tablets and phones are used for the order-taker, kitchen screen, rider app and the admin panel in a browser." },
  { q: "How do I move from Loyverse to EasAlpha?", a: "Put your item list into a spreadsheet and import products, categories and prices into EasAlpha from Excel or CSV. Customers import from CSV. Support on WhatsApp helps map the columns, in English or Urdu." },
];

const ROWS: [string, string, string][] = [
  ["Where it is sold", "Any country. Any three-letter currency and your own tax rates; billing in rupees or US dollars.", "Prices shown in US dollars, before taxes [1]."],
  ["Selling offline", "Orders, cash and khata payments, receipts, kitchen tickets and shift close, then sync in order.", "Sales and shifts work; refunds, new customers and card terminals do not; open tickets do not sync between devices [4]."],
  ["Kitchen display", "Stations, timers, bump, changed and cancelled tickets on Pro and Business; kitchen printers as fallback.", "Free kitchen display; routes items to stations such as kitchen or bar [1][3]."],
  ["Recipe inventory", "Recipes and sub-recipes in batches with yield and cost, modifiers that deduct stock, food cost % vs target, actual vs theoretical, waste with reasons.", "Composite items deduct components free; purchase orders, transfers, production and valuation in Advanced inventory [2]."],
  ["Accounts", "Double-entry: chart of accounts, journal vouchers, trial balance, profit and loss, balance sheet.", "Connects with accounting apps [3]."],
  ["Payroll", "Attendance, salary components, advances, tips and commissions (Business).", "Clock in and out with hours calculated; payroll not mentioned [3]."],
  ["Khata (customer tabs)", "Orders on account, credit limits, ledger, aging, WhatsApp balance message on payment.", "Not mentioned on the pages we checked."],
  ["Tax invoices in Pakistan", "Invoices to the authority your branch is registered with (FBR, PRA, SRB, KPRA or BRA) once your credentials are entered.", "Not mentioned on the pages we checked."],
  ["Hardware", "Windows, Mac or Linux PC or touch terminal, ESC/POS printers, cash drawer, tablets.", "iPhone, iPad or Android phone or tablet you already own [3]."],
  ["Pricing model", "Starter Rs 1,825 / $13.87, Pro Rs 3,649 / $28.47, Business Rs 6,569 / $50.37 a month. No per-order fees.", "Free POS; add-ons $5 a month per store, $5 per employee, $25 per store [1]."],
  ["Contract", "None. Monthly plans cancel any time; yearly is ten months' price.", "Add-ons monthly or yearly, each with a 14-day trial [1]."],
];

const SOURCES = [
  { href: "https://loyverse.com/pricing", label: "Loyverse: Pricing (free features and paid add-ons)" },
  { href: "https://loyverse.com/advanced-inventory", label: "Loyverse: Advanced inventory" },
  { href: "https://loyverse.com/en-us/restaurants-pos", label: "Loyverse: Restaurant POS" },
  { href: "https://help.loyverse.com/help/offline-work-of-pos", label: "Loyverse Help: Offline use of Loyverse POS" },
];

export default function LoyverseAlternativePage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Loyverse alternative" title="A Loyverse alternative for when the free POS stops being enough"
        text="Loyverse is a free POS that suits many small shops well. As a restaurant grows it usually needs prep batches with costing, customer khata, tax invoices, accounts and payroll. This page compares the two fairly and says when to stay on Loyverse."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.finance} sizes="(max-width: 1024px) 100vw, 560px" priority /></div><HeroChip icon={Scale} title="Fair comparison" text="sources at the end" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="The short version" title="Free is right until the back office gets real" />
        <GuideText className="mx-0 mt-8">
          <p>Loyverse is popular with small food businesses in Pakistan and elsewhere for good reasons. The POS is free, it runs on a phone or tablet you already own, and its own pages list a free kitchen display, loyalty, modifiers, open tickets per table and ingredients deducted as dishes sell. For a tea stall, a juice corner or a small takeaway, that can be all you need.</p>
          <p>The questions change as the business grows. A karahi house makes its masala in batches and wants to know what each plate really costs. Regular customers eat on account and pay at the end of the month. A Lahore restaurant needs PRA invoices on its receipts. The owner wants a profit and loss and a balance sheet, and staff salaries with advances and absences worked out. These are the points where people start searching for a Loyverse alternative. The other free route, Odoo&apos;s one-app-free Point of Sale, has the same shape of trade-off and its own <Link href="/odoo-pos-alternative" className={GUIDE_LINK}>comparison page</Link>.</p>
          <p>EasAlpha is built for that stage. It is a paid POS with no free plan, so this is not a like-for-like swap. What you get is a till that runs offline on a PC, and a back office with recipes and sub-recipes, khata, double-entry accounts, payroll and tax invoices, in one account. Every claim about Loyverse below comes from Loyverse&apos;s own pages, listed at the end.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="Side by side" title="EasAlpha and Loyverse, point by point" text="Numbers in brackets point to the sources at the end of the page. Where Loyverse's pages do not mention something, we say so; that does not prove it is impossible." />
        <Reveal className="mt-12 overflow-x-auto rounded-[20px] border border-[#E6EBF2] bg-white">
          <table className="w-full min-w-[720px] text-left text-[15px] leading-relaxed">
            <thead className="bg-[#F4F7FB] text-[#0B1F3A]">
              <tr><th scope="col" className="px-5 py-4 font-bold">Criterion</th><th scope="col" className="px-5 py-4 font-bold">EasAlpha</th><th scope="col" className="px-5 py-4 font-bold">Loyverse</th></tr>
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
        <SectionHeading align="left" eyebrow="The differences in practice" title="Five things a growing restaurant runs into" />
        <GuideText className="mx-0 mt-8">
          <h3>Recipes, prep and food cost</h3>
          <p>Loyverse&apos;s free inventory deducts the components of a composite item when it sells, and its Advanced inventory add-on, at $25 a month per store, adds purchase orders, transfers, production and an inventory valuation report. EasAlpha&apos;s inventory on Pro and Business goes further into the kitchen: a sub-recipe such as a gravy base is produced in a batch with its own yield and cost per kg, a modifier like extra cheese deducts its own stock, waste is recorded with a reason, and food cost % per dish shows in red above your target. Actual against theoretical then shows where portions are drifting. The <Link href="/restaurant-inventory-software" className={GUIDE_LINK}>restaurant inventory guide</Link> walks through it.</p>
          <h3>Khata</h3>
          <p>Neither Loyverse&apos;s pricing nor its restaurant page mentions customer credit. EasAlpha has khata on every plan, including Starter: orders on account, credit limits and holds, payments received, statements, aging in 30-day buckets, and a WhatsApp message with the new balance whenever a customer pays.</p>
          <h3>Tax invoices in Pakistan</h3>
          <p>We found no mention of FBR or provincial authorities on Loyverse&apos;s pages. EasAlpha prints the invoice number and QR on the receipt once your branch&apos;s credentials are entered and the connection is set up with you. The <Link href="/fbr-pos-integration" className={GUIDE_LINK}>FBR POS integration guide</Link> and the <Link href="/restaurant-pos-pakistan" className={GUIDE_LINK}>restaurant POS for Pakistan</Link> guide explain the details.</p>
          <h3>Accounts and payroll</h3>
          <p>Loyverse connects with separate accounting apps and offers time clock in its employee add-on. EasAlpha keeps a double-entry ledger in the same account as the till, so expenses, supplier payments and sales feed a trial balance, profit and loss and balance sheet. Payroll on Business works out salaries from attendance, advances, absences, shared tips and commissions.</p>
          <h3>Offline and the counter</h3>
          <p>Both keep selling when the internet drops. Loyverse&apos;s help article lists what stops: refunds, new customers, integrated card terminals and syncing open tickets between devices. EasAlpha&apos;s till keeps khata payments, voids with a manager PIN and the shift close going on the PC. See the <Link href="/offline-pos-system" className={GUIDE_LINK}>offline POS guide</Link> for the full list, and the <Link href="/features" className={GUIDE_LINK}>features page</Link> for everything else.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="Who should choose which" title="A fair answer for each kind of shop" />
        <div className="mt-12 grid gap-5 md:grid-cols-2">
          <Reveal className={`p-7 ${CARD}`}>
            <h3 className="text-lg font-bold text-[#0B1F3A]">Stay on Loyverse if</h3>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-slate-600 marker:text-[#FF7A1A]">
              <li>You run a very small shop with a short menu and one counter.</li>
              <li>You want to sell from a phone or tablet and pay nothing for the POS.</li>
              <li>You need no tax invoices, khata or accounts in the POS itself.</li>
              <li>A free kitchen display matters more to you than recipe costing.</li>
            </ul>
          </Reveal>
          <Reveal delay={70} className={`p-7 ${CARD}`}>
            <h3 className="text-lg font-bold text-[#0B1F3A]">Move to EasAlpha if</h3>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-slate-600 marker:text-[#FF7A1A]">
              <li>You need FBR or provincial tax invoices on your receipts.</li>
              <li>Customers eat on khata and you are tracking it in a register.</li>
              <li>You make prep in batches and want the true cost of each dish.</li>
              <li>You want accounts and payroll without adding more apps.</li>
            </ul>
          </Reveal>
        </div>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Switching" title="Moving from Loyverse" />
        <GuideText className="mx-0 mt-8">
          <p>Put your item and customer lists into spreadsheets. Import products, categories and prices into EasAlpha from Excel or CSV, and customers, suppliers and employees from CSV. If a file needs reshaping, send it to support on WhatsApp or email and we help map it, in English or Urdu, 24 hours a day.</p>
          <p>Install the till from the <Link href="/download" className={GUIDE_LINK}>download page</Link> and pair it with a code. Add opening khata balances, then recipes and opening stock once sales are running. Starter costs Rs 1,825 a month and every plan starts with a {TRIAL_DAYS}-day free trial with no card; the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link> shows what each plan includes.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About switching from Loyverse" text="Free plans, offline, tax and moving data." />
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
        <p className="mt-6 max-w-3xl text-[15px] leading-relaxed text-slate-600">Loyverse&apos;s prices and features change. Confirm them on its site before you decide.</p>
      </Section>

      <CtaBand title="Outgrown a free POS?" text={`Import your menu, open khata for your regulars and cost your first dish. ${TRIAL_DAYS} days free, no card, no contract.`} secondary={{ href: "/download", label: "Download the till" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
