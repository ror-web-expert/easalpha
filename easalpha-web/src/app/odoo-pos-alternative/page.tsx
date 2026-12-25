import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { Users } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, HeroChip, PageHero, Section, SectionHeading, SHOTS } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "odoo-pos-alternative";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Odoo POS alternative: EasAlpha vs Odoo", description: "An Odoo POS alternative: EasAlpha and Odoo Point of Sale compared on per-user pricing, implementation, hardware, offline mode and kitchen, with sources.", path: `/${SLUG}` });

const FAQ = [
  { q: "Is Odoo POS free?", a: "Odoo's pricing page offers a One App Free plan: one app, free forever, for unlimited users, and if that app depends on others you get those too. The Point of Sale restaurant page says the same. Installing more applications moves you to the Standard or Custom plan, which are priced per user per month. EasAlpha has no free plan; its prices are per restaurant, not per user, and every plan starts with a free trial." },
  { q: "How is Odoo priced for a restaurant?", a: "Standard and Custom are priced per user per month, shown in Canadian dollars on the page we read, with a yearly or monthly toggle and a discount for the first year on the initial users. A Light User price is listed too, and Odoo's FAQ says light users may use the Point of Sale as employees. The exact figures depend on your country and the period you pick, so check the page. EasAlpha is one monthly price per restaurant whatever the number of cashiers." },
  { q: "Does Odoo POS work offline?", a: "Odoo's hardware page says the POS is designed to function seamlessly in offline mode and that offline transactions sync with the server once the connection is restored; the restaurant page says offline payments are synchronised when you reconnect. Which features need the connection was not stated on the pages we read. EasAlpha's till saves orders, cash and khata payments, receipts, kitchen tickets and shift closes on the device with no internet, then syncs in order." },
  { q: "What hardware does Odoo POS need?", a: "Odoo's pages say the POS runs on any device with a modern web browser, prints to Epson ePOS printers on the network, and uses the IoT Box for other printers and all label printers. EasAlpha's till is a desktop app for Windows, macOS and Linux that prints straight to any ESC/POS printer on USB or the network, with a cash drawer, and runs a print server for tablets." },
  { q: "Who sets Odoo up?", a: "Odoo's pricing FAQ says small companies usually work directly with Odoo using Success Packs, mid-size and large companies usually work with a partner, and the cost comes from a project estimator. Implementation services are not included in the subscription. EasAlpha is set up by the owner in an afternoon with the setup guide, and support on WhatsApp and email runs 24/7." },
  { q: "When is Odoo the better choice?", a: "When the POS is one piece of a wider system: a company that wants sales, purchasing, manufacturing, accounting and HR in one ERP, has an IT person or a partner to implement it, and counts its users. Odoo is an ERP with a restaurant POS inside it; EasAlpha is a restaurant system and nothing else." },
];

const ROWS: [string, string, string][] = [
  ["What it is", "A restaurant POS with its own back office: till, kitchen, stock with recipes, khata, accounts, payroll, riders, WhatsApp.", "A suite of open source business apps; Point of Sale is one app, with a restaurant mode [2][3]."],
  ["Pricing model", "Starter Rs 1,825 / $13.87, Pro Rs 3,649 / $28.47, Business Rs 6,569 / $50.37 a month per restaurant. No per-user fees, no per-order fees.", "One App Free: one app free forever for unlimited users. Standard and Custom: per user per month, in CAD on the page we read, with a first-year discount [1]."],
  ["Who implements it", "You do, in an afternoon, with the setup guide; support helps map your menu file.", "Small companies with Odoo's Success Packs, larger ones with a partner; cost from a project estimator; implementation not included in the plan [1]."],
  ["Support", "24/7 on WhatsApp and email, in English and Urdu.", "Unlimited support included, by email, Monday to Friday, 24/5 [1]."],
  ["Hardware", "Your own Windows, Mac or Linux PC or touch terminal, any ESC/POS printer on USB or the network, tablets.", "Any device with a modern web browser; Epson ePOS printers on the network; the IoT Box for other printers and all label printers [3]."],
  ["Selling offline", "Orders, cash and khata payments, receipts, kitchen tickets and shift close all work with no internet, then sync in order.", "Designed to function seamlessly in offline mode; offline transactions and payments sync on reconnect [2][3]. Which features need the connection: not covered by the sources we could open."],
  ["Kitchen", "Stations with a screen or printer, timers that turn amber then red, bump, changed and cancelled tickets, token screen (Pro and Business).", "Preparation display, multiple kitchen and bar displays, kitchen printers by product category [2][4]."],
  ["Tables and bills", "Floors and tables with QR cards, running bills, split bill, service charge, reservations with deposits (Pro and Business).", "Custom floor plans, table status in real time, split bills and tips; tip after payment only in the United States with an Adyen or Stripe terminal [2][4]."],
  ["Card processing", "Not a processor. Keep your bank's card machine; the till records the card payment.", "Cash, cheques and cards; terminals from Stripe, Worldline, Adyen and others integrate [2][3][4]."],
  ["Recipe inventory", "Recipes and sub-recipes deduct stock as orders complete; food cost % per dish, actual vs theoretical (Pro and Business).", "Inventory is a separate Odoo app, which moves you to a paid plan under the One App Free rule [1]."],
  ["Tax invoices in Pakistan", "Invoices go to the authority your branch is registered with (FBR, PRA, SRB, KPRA or BRA) once your credentials are entered.", "Not covered by the sources we could open; ask Odoo or a partner."],
  ["Contract", "None. Monthly plans cancel any time; yearly is ten months' price.", "Monthly or yearly toggle on the pricing page; hosting on Odoo Online included, Odoo.sh hosting charged separately [1]."],
];

const SOURCES = [
  { href: "https://www.odoo.com/pricing", label: "Odoo: Pricing (One App Free, Standard, Custom, per user per month; FAQ on upgrades, implementation and support)" },
  { href: "https://www.odoo.com/app/point-of-sale-restaurant", label: "Odoo: Point of Sale for restaurants (floor plans, preparation display, split bills and tips, offline payments, free first app)" },
  { href: "https://www.odoo.com/app/point-of-sale-restaurant-hardware", label: "Odoo: Point of Sale hardware (any browser, Epson ePOS, IoT Box, offline mode FAQ, payment terminals)" },
  { href: "https://www.odoo.com/documentation/18.0/applications/sales/point_of_sale/restaurant.html", label: "Odoo documentation 18.0: Restaurant features (floor plans, kitchen printing by category, bill splitting, tips)" },
];

export default function OdooPosAlternativePage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Odoo POS alternative" title="An Odoo POS alternative built only for restaurants, priced per restaurant"
        text="Odoo is a large suite of business apps with a capable point of sale inside it, priced per user and usually implemented with a partner. EasAlpha is a restaurant system and nothing else: one price per restaurant, set up in an afternoon, a till that sells offline. Here is a fair side-by-side, with sources."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.till} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={Users} title="Per restaurant" text="not per user, no implementation" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="The short version" title="An ERP with a POS inside it, against a POS with its own back office" />
        <GuideText className="mx-0 mt-8">
          <p>Odoo describes itself as a suite of open source business apps, and Point of Sale is one of them, with a restaurant mode that adds floor plans, a preparation display, kitchen printing and split bills. Its pricing page gives you one app free forever for unlimited users; install a second app, such as Inventory or Accounting, and you move to the Standard or Custom plan, priced per user per month. Odoo&apos;s FAQ says small companies usually implement it with Success Packs and larger ones with a partner, and that implementation is not part of the subscription.</p>
          <p>EasAlpha is a restaurant system from the till outwards. Stock with recipes, khata, double-entry accounts, payroll, riders and WhatsApp receipts are in the same account from the first day, on the plan you choose, at one monthly price per restaurant whatever the number of cashiers. You set it up yourself with the setup guide, and support on WhatsApp and email runs around the clock. The till is a desktop app that sells with no internet.</p>
          <p>People look for an Odoo POS alternative for three common reasons: the per-user price grows with the staff, the implementation needs a partner or an IT person they do not have, or they want a product built for restaurants rather than a general system configured into one. If you run a business where the POS is one module of a wider ERP, Odoo may be exactly right. Every claim about Odoo below comes from Odoo&apos;s own pages and documentation, listed under Sources at the end, as they read on 22 December 2026.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="Side by side" title="Odoo vs EasAlpha on the points that decide a purchase" text="Numbers in brackets point to the sources at the end of the page. Where a source did not cover a point, we say so rather than guess." />
        <Reveal className="mt-12 overflow-x-auto rounded-[20px] border border-[#E6EBF2] bg-white">
          <table className="w-full min-w-[720px] text-left text-[15px] leading-relaxed">
            <thead className="bg-[#F4F7FB] text-[#0B1F3A]">
              <tr><th scope="col" className="px-5 py-4 font-bold">Criterion</th><th scope="col" className="px-5 py-4 font-bold">EasAlpha</th><th scope="col" className="px-5 py-4 font-bold">Odoo</th></tr>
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
          <h3>Price per user, or price per restaurant</h3>
          <p>Odoo&apos;s paid plans are priced per user per month. A restaurant with six cashiers, two managers and an accountant counts them, and a Light User price exists for staff who only use the POS. EasAlpha&apos;s prices are on the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link>: $13.87, $28.47 or $50.37 a month per restaurant (Rs 1,825, Rs 3,649 or Rs 6,569 in Pakistan), yearly at ten months&apos; price, with a {TRIAL_DAYS}-day free trial and no card. Pro and Business have unlimited staff logins, so a new cashier is a PIN, not a licence.</p>
          <h3>Who sets it up</h3>
          <p>Odoo&apos;s own guidance is Success Packs for small companies and a partner for larger ones, with a project estimator for the cost. That is how a general system becomes a restaurant system. EasAlpha arrives as one: import the menu from Excel, pair the till with a code, add the printer, and the <Link href="/setup-guide" className={GUIDE_LINK}>setup guide</Link> walks through tax, tables, kitchen and khata screen by screen. Support is on WhatsApp and email 24/7, in English and Urdu, rather than by email on weekdays.</p>
          <h3>Hardware and printing</h3>
          <p>Odoo&apos;s POS runs in any modern browser, prints to Epson ePOS printers on the network and uses the IoT Box for other printers and all label printers. EasAlpha&apos;s till installs on Windows, macOS or Linux from the <Link href="/download" className={GUIDE_LINK}>download page</Link> and prints straight to any ESC/POS receipt printer on USB or the network, with a cash drawer, and runs a print server that tablets print through. No extra box.</p>
          <h3>When the internet drops</h3>
          <p>Odoo says its POS is designed to function seamlessly in offline mode and that offline transactions and payments sync when the connection returns; the pages we read do not say which features need the line. EasAlpha&apos;s till treats no internet as normal: orders, cash and khata payments, receipts, kitchen tickets and shift close are saved on the device and sync in order, never twice, and a Needs Attention list shows anything the server could not accept. The full account is in the <Link href="/offline-pos-system" className={GUIDE_LINK}>offline POS guide</Link>.</p>
          <h3>The kitchen and the floor</h3>
          <p>Both systems route orders to the kitchen: Odoo with a preparation display and kitchen printers by product category, EasAlpha with stations that each have a screen or printer, timers that turn amber then red, changed and cancelled tickets and a token screen for guests. Both split bills; Odoo&apos;s tip after payment is limited to the United States with an Adyen or Stripe terminal, while EasAlpha records tips at payment and shares them to staff in payroll. The <Link href="/kitchen-display-system" className={GUIDE_LINK}>kitchen display guide</Link> shows EasAlpha&apos;s side.</p>
          <h3>The back office</h3>
          <p>In Odoo, inventory, accounting and payroll are separate apps, each well developed, each adding to the per-user plan and to the implementation. In EasAlpha they are modules of one restaurant account: recipes that deduct ingredients, food cost per dish, purchase orders and supplier ledgers, double-entry accounts with a trial balance and balance sheet, khata with credit limits, payroll with attendance, and tax invoices for Pakistan&apos;s authorities. Odoo is broader; EasAlpha is already shaped for a restaurant. The <Link href="/features" className={GUIDE_LINK}>features page</Link> lists EasAlpha&apos;s side in full.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="Who should choose which" title="A fair answer for each kind of business" />
        <div className="mt-12 grid gap-5 md:grid-cols-2">
          <Reveal className={`p-7 ${CARD}`}>
            <h3 className="text-lg font-bold text-[#0B1F3A]">Odoo is likely the better fit if</h3>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-slate-600 marker:text-[#FF7A1A]">
              <li>The restaurant is part of a company that wants one ERP for sales, purchasing, manufacturing, HR and accounts.</li>
              <li>You have an IT person or an Odoo partner to implement and maintain it.</li>
              <li>You want the Point of Sale alone, free, with no other app.</li>
              <li>You are comfortable counting users and paying per user.</li>
            </ul>
          </Reveal>
          <Reveal delay={70} className={`p-7 ${CARD}`}>
            <h3 className="text-lg font-bold text-[#0B1F3A]">EasAlpha is likely the better fit if</h3>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-slate-600 marker:text-[#FF7A1A]">
              <li>You run restaurants and want a system that is already shaped for them.</li>
              <li>You want one price per restaurant with unlimited cashiers, and no implementation project.</li>
              <li>You need a till that sells through outages, with recipes, khata, accounts and payroll in the same account.</li>
              <li>You are in Pakistan and need FBR or provincial tax invoices on receipts.</li>
            </ul>
          </Reveal>
        </div>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Switching" title="Moving from Odoo or any other POS" />
        <GuideText className="mx-0 mt-8">
          <p>Export your products from Odoo to a spreadsheet, then import products, categories and prices into EasAlpha from Excel or CSV. Customers, suppliers and employees import from CSV as well. If the export looks nothing like our template, send it to support on WhatsApp or email and we will help map the columns, in English or Urdu, at any hour.</p>
          <p>A sensible order is: import the menu, pair one till with a code, run it beside the old system for a day, then add recipes and opening stock once sales are flowing. Check your current agreement&apos;s end date and any termination terms before you cancel anything.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About switching from Odoo" text="Prices, implementation, offline mode and hardware." />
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
        <p className="mt-6 max-w-3xl text-[15px] leading-relaxed text-slate-600">Odoo&apos;s prices and terms change and vary by country. Confirm them with Odoo before you decide. EasAlpha facts are from our own product as of the same date.</p>
      </Section>

      <CtaBand title="Try an Odoo POS alternative with no implementation project" text={`Install the till, import your menu and sell with the internet off. ${TRIAL_DAYS} days free, no card, no contract.`} secondary={{ href: "/download", label: "Download the till" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
