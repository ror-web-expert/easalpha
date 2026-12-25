import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { BookOpen } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, HeroChip, PageHero, Section, SectionHeading, SHOTS } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "square-for-restaurants-alternative";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Square for Restaurants alternative, compared", description: "A Square for Restaurants alternative with sub-recipes, accounts, khata and payroll built in. EasAlpha and Square compared on offline mode, price and countries.", path: `/${SLUG}` });

const FAQ = [
  { q: "Is Square for Restaurants available in Pakistan?", a: "Square's help centre says card payment acceptance with the Square app is available in the US, Canada, Australia, Japan, the UK, Ireland, France and Spain. Pakistan is not on that list as of 6 December 2026. EasAlpha is sold in Pakistan and in any other country." },
  { q: "Does Square for Restaurants track ingredients?", a: "Yes, on the Plus and Premium plans, through Square Recipes, which Square labels a beta feature. Square's help article says a recipe cannot use an ingredient that has its own recipe, modifiers do not track inventory or costs, and items with several variations cannot have recipes. EasAlpha supports sub-recipes and modifiers that deduct their own stock." },
  { q: "Can Square take payments offline?", a: "Yes. Square's help article says offline card payments process when the device reconnects, recommends doing so within 24 hours and says payments not uploaded within 72 hours expire. You are responsible for any that are declined. EasAlpha's till takes cash and khata payments offline and saves the whole order, receipt and shift on the device." },
  { q: "Is Square cheaper than EasAlpha?", a: "Square has a free plan at $0 a month and charges a percentage on every card payment. EasAlpha has no free plan but charges no per-order or per-payment fee: $13.87, $28.47 or $50.37 a month, or Rs 1,825, Rs 3,649 or Rs 6,569 in Pakistan. Which costs less depends on your card volume and which features you need." },
  { q: "Does EasAlpha process card payments like Square?", a: "No. EasAlpha is not a payment processor and has no integrated card reader today. You keep the card machine from your bank and the cashier records Card on the till, so you choose the processor and its rate." },
  { q: "Can I move my Square menu to EasAlpha?", a: "Put your item list into a spreadsheet, then import products, categories and prices into EasAlpha from Excel or CSV. Customers import from CSV too. Support helps map the columns if the file needs work." },
];

const ROWS: [string, string, string][] = [
  ["Where it is sold", "Any country. Any three-letter currency and your own VAT or sales tax rates; billing in rupees or US dollars.", "Card acceptance in the US, Canada, Australia, Japan, the UK, Ireland, France and Spain [4]."],
  ["Selling offline", "Orders, cash and khata payments, receipts, kitchen tickets and shift close all work with no internet, then sync in order.", "Offline card payments, uploaded within 72 hours; close of day reports and new online orders wait for the connection [2]."],
  ["Kitchen display", "Stations, timers, bump, changed and cancelled tickets, included on Pro and Business. Needs the connection; kitchen printers are the fallback.", "Square KDS app at $30 a month per device on Plus, $20 on Premium; not listed on Free [1]."],
  ["Recipe inventory", "Recipes and sub-recipes, modifiers that deduct stock, food cost % per dish against a target, actual vs theoretical (Pro and Business).", "Square Recipes on Plus and Premium, in beta: no sub-recipes, modifiers do not track stock or cost [3]."],
  ["Accounts", "Double-entry: chart of accounts, journal vouchers, trial balance, profit and loss, balance sheet.", "Not covered by the sources we checked."],
  ["Payroll", "Attendance (fingerprint reader), salary components, advances, tips and commissions (Business). Any country.", "Square Payroll on the US site: $35 a month plus $6 per person paid [5]."],
  ["Khata (customer tabs)", "Orders on account, credit limits, ledger, aging, WhatsApp balance message on payment.", "Not covered by the sources we checked."],
  ["Tax invoices in Pakistan", "Invoices go to the authority your branch is registered with (FBR, PRA, SRB, KPRA or BRA) once your credentials are entered.", "Not sold in Pakistan [4]."],
  ["Hardware", "Your own Windows, Mac or Linux PC or touch terminal, any ESC/POS printer, tablets.", "Square's hardware, or hardware you already own [6]."],
  ["Card processing", "Not a processor. Keep your bank's card machine; the till records the payment.", "Built in: 2.6% + 15¢ in person on Free, 2.5% on Plus, 2.4% on Premium [1]."],
  ["Pricing model", "Starter $13.87 / Rs 1,825, Pro $28.47 / Rs 3,649, Business $50.37 / Rs 6,569 a month. No per-order fees.", "Free $0, Plus $49, Premium $149 a month per location, plus processing [1]."],
  ["Contract", "None. Monthly plans cancel any time; yearly is ten months' price.", "No long-term contract required; custom rates or discounted hardware may need one [6]."],
];

const SOURCES = [
  { href: "https://squareup.com/us/en/point-of-sale/restaurants/pricing", label: "Square: Restaurant POS pricing (US)" },
  { href: "https://squareup.com/help/us/en/article/7777-process-card-payments-with-offline-mode", label: "Square Support: Process card payments with offline mode" },
  { href: "https://squareup.com/help/us/en/article/8629-beta-track-ingredient-costs-with-square-recipes", label: "Square Support: (Beta) Track ingredient costs with Square Recipes" },
  { href: "https://squareup.com/help/us/en/article/4956-international-availability", label: "Square Support: International availability" },
  { href: "https://squareup.com/us/en/payroll/pricing", label: "Square Payroll pricing (US)" },
  { href: "https://squareup.com/us/en/point-of-sale/restaurants/switch-to-square", label: "Square: Switch to Square (contracts and hardware)" },
];

export default function SquareForRestaurantsAlternativePage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Square for Restaurants alternative" title="A Square for Restaurants alternative with the back office built in"
        text="Square for Restaurants is quick to start and has a free plan, with card processing included. EasAlpha adds what a growing kitchen needs next: sub-recipes, double-entry accounts, khata and payroll in one account, in any country. A fair comparison, with sources."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.stock} sizes="(max-width: 1024px) 100vw, 560px" priority /></div><HeroChip icon={BookOpen} title="Sub-recipes" text="and food cost per dish" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="The short version" title="Payments built in, or the back office built in" />
        <GuideText className="mx-0 mt-8">
          <p>Square for Restaurants is a good product, and for many small counters it is the easiest way to start. The free plan costs $0 a month, card payments are built in, and Square says no long-term contract is required. Each card payment carries a percentage fee, and more restaurant features arrive on the Plus and Premium plans.</p>
          <p>EasAlpha takes a different route. It does not process payments, so there is no percentage on your sales. Instead you pay a flat monthly plan, and the account includes the parts of the business that sit behind the counter: stock driven by recipes and sub-recipes, purchase orders and supplier ledgers, double-entry accounts, customer khata, attendance and payroll, and tax invoices for Pakistan. The till is a desktop app that keeps selling with no internet.</p>
          <p>The usual reasons people look for a Square for Restaurants alternative: Square does not accept cards in their country, their recipes need more depth than Square&apos;s beta recipe feature, or they want accounts and payroll without adding more apps. Every claim about Square below comes from Square&apos;s own pages, listed at the end.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="Side by side" title="EasAlpha and Square for Restaurants, point by point" text="Numbers in brackets point to the sources at the end of the page. Where a source did not cover a point, we say so." />
        <Reveal className="mt-12 overflow-x-auto rounded-[20px] border border-[#E6EBF2] bg-white">
          <table className="w-full min-w-[720px] text-left text-[15px] leading-relaxed">
            <thead className="bg-[#F4F7FB] text-[#0B1F3A]">
              <tr><th scope="col" className="px-5 py-4 font-bold">Criterion</th><th scope="col" className="px-5 py-4 font-bold">EasAlpha</th><th scope="col" className="px-5 py-4 font-bold">Square for Restaurants</th></tr>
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
        <SectionHeading align="left" eyebrow="The differences in practice" title="Where the two systems part ways" />
        <GuideText className="mx-0 mt-8">
          <h3>Recipes that match a real kitchen</h3>
          <p>Square&apos;s recipe feature is in beta on Plus and Premium. Its help article lists the limits: an ingredient with its own recipe cannot go into another recipe, modifiers do not track inventory or cost, and items with several variations cannot have recipes. In a restaurant kitchen those are common cases. A karahi uses a masala base made in batches; a burger&apos;s extra cheese is real stock. In EasAlpha a sub-recipe is produced in batches with its own yield and cost per kg, then deducted like any item, and a modifier can deduct its own stock item. Food cost per dish shows against your target, and actual against theoretical shows where the kitchen used more than the recipes say. The <Link href="/restaurant-inventory-software" className={GUIDE_LINK}>restaurant inventory guide</Link> covers it in depth.</p>
          <h3>Offline: payments versus the whole till</h3>
          <p>Square&apos;s offline mode is mainly about card payments: they are stored and processed when the device reconnects, ideally within 24 hours and at most 72, and you carry the risk of declines. Close of day reporting and new online orders wait for the connection. EasAlpha&apos;s till saves every order, cash and khata payment, receipt, kitchen ticket and shift event on the device and syncs them in order, never twice. See the <Link href="/offline-pos-system" className={GUIDE_LINK}>offline POS guide</Link> for what still needs the line.</p>
          <h3>What you pay for</h3>
          <p>Square&apos;s plans are $0, $49 and $149 a month per location, with card rates from 2.4% to 2.6% plus 15 cents in person, and the kitchen display app at $20 or $30 a month per device. EasAlpha&apos;s plans are on the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link>: the kitchen display is included from Pro, with no per-device fee, and there is no percentage on sales. You still pay your bank&apos;s card rate on card payments. Every plan has a {TRIAL_DAYS}-day free trial with no card.</p>
          <h3>Accounts, khata and payroll</h3>
          <p>EasAlpha keeps a double-entry ledger behind every sale, expense and supplier payment, so the trial balance, profit and loss and balance sheet come from the same data as the till. Customers can buy on account with credit limits and get a WhatsApp message with their balance when they pay. Payroll on Business covers attendance by fingerprint reader, advances, shared tips and commissions. Square Payroll is listed on Square&apos;s US site at $35 a month plus $6 per person. The full list is on the <Link href="/features" className={GUIDE_LINK}>features page</Link>.</p>
          <h3>Country and tax</h3>
          <p>Square accepts cards in eight countries. EasAlpha runs in any currency with your own tax rates, and in Pakistan sends invoices to the authority your branch is registered with once your credentials are entered. The <Link href="/fbr-pos-integration" className={GUIDE_LINK}>FBR POS integration guide</Link> explains how.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="Who should choose which" title="A fair answer for each kind of restaurant" />
        <div className="mt-12 grid gap-5 md:grid-cols-2">
          <Reveal className={`p-7 ${CARD}`}>
            <h3 className="text-lg font-bold text-[#0B1F3A]">Square for Restaurants is likely the better fit if</h3>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-slate-600 marker:text-[#FF7A1A]">
              <li>You are in one of Square&apos;s eight card countries and want payments built into the POS.</li>
              <li>You run a small counter with simple recipes and want to start on a $0 plan.</li>
              <li>You prefer one vendor for card readers, software and payroll in the US.</li>
            </ul>
          </Reveal>
          <Reveal delay={70} className={`p-7 ${CARD}`}>
            <h3 className="text-lg font-bold text-[#0B1F3A]">EasAlpha is likely the better fit if</h3>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-slate-600 marker:text-[#FF7A1A]">
              <li>You are outside Square&apos;s countries, including Pakistan.</li>
              <li>Your kitchen uses prep batches, sub-recipes and add-ons that cost money.</li>
              <li>You want accounts, khata and payroll in the same account as the till.</li>
              <li>You would rather pay a flat plan than a percentage on sales.</li>
            </ul>
          </Reveal>
        </div>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Switching" title="Moving from Square" />
        <GuideText className="mx-0 mt-8">
          <p>Put your item and customer lists into spreadsheets. Import products, categories and prices into EasAlpha from Excel or CSV, and customers, suppliers and employees from CSV. If the columns do not line up, send the file to support on WhatsApp or email and we will help, in English or Urdu, 24 hours a day.</p>
          <p>Then pair a till with a code, run it beside Square for a day, and add recipes and opening stock once sales are flowing. Keep your existing card machine or bank terminal for card payments.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About switching from Square" text="Countries, recipes, offline payments and price." />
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
        <p className="mt-6 max-w-3xl text-[15px] leading-relaxed text-slate-600">Square&apos;s US prices are shown; other countries differ, and prices and features change. Confirm them with Square before you decide.</p>
      </Section>

      <CtaBand title="Try it with your own recipes" text={`Import your menu, add a recipe with a sub-recipe and see the food cost per dish. ${TRIAL_DAYS} days free, no card, no contract.`} secondary={{ href: "/download", label: "Download the till" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
