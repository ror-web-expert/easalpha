import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { CloudOff } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, HeroChip, PageHero, Section, SectionHeading, SHOTS } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "petpooja-alternative";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Petpooja alternative: EasAlpha vs Petpooja", description: "A Petpooja alternative: EasAlpha and Petpooja compared on countries, offline selling, hardware, published prices, integrations and back office, with sources.", path: `/${SLUG}` });

const FAQ = [
  { q: "Is Petpooja available in Pakistan?", a: "Petpooja is made by Prayosha Food Services Pvt. Ltd. of Ahmedabad, India. Its website's location selector offers India, the United Arab Emirates, Singapore, Malaysia, Thailand, South Africa, the United States and Canada as of 22 December 2026. Pakistan is not on that list. EasAlpha is built in Lahore, sold in Pakistan and in any other country, priced in rupees or US dollars." },
  { q: "What does Petpooja cost?", a: "Petpooja's pricing pages name Core, Growth and Scale plans with an annual billing toggle, but the text we could read showed no rupee amount and says local pricing varies by region and currency, so contact them for a rate. Its on-premise Offline POS is priced on request. EasAlpha's prices are published: Rs 1,825, Rs 3,649 and Rs 6,569 a month in Pakistan, or $13.87, $28.47 and $50.37 elsewhere, with no setup fee." },
  { q: "Does Petpooja work without internet?", a: "Petpooja sells a separate on-premise product called Offline POS, which stores data on a computer at your premises and, in its own words, keeps billing for up to 5 days if your internet goes down, then syncs when you reconnect; its team installs a Bridge Server on your PC. What the cloud product does with no connection was not stated on the pages we read. EasAlpha's till works offline on every plan with no day limit and no separate product: orders, cash and khata payments, receipts and shift closes save on the device and sync in order." },
  { q: "Does Petpooja connect to Foodpanda?", a: "Petpooja's pages say it manages 150 or more third-party integrations and name Zomato, Swiggy and Talabat. Foodpanda was not named on the pages we read. EasAlpha's Business plan takes Foodpanda orders into the till with the commission carried into reports; it does not integrate with Zomato or Swiggy, which do not operate in Pakistan." },
  { q: "What hardware does each run on?", a: "Petpooja's FAQ says its POS works on iOS, Windows and Android laptops, computers, tablets and phones, and supports a long list of printers. EasAlpha's till is a desktop app for Windows, macOS and Linux that prints to any ESC/POS printer on USB or the network, with tablets for the kitchen, floor and riders as web apps." },
  { q: "When is Petpooja the better choice?", a: "For a restaurant in India, where its aggregator integrations with Zomato and Swiggy, GST billing, on-ground support in Indian languages and a large installed base all count. Petpooja is built around that market; EasAlpha is built around Pakistan and restaurants anywhere that want a published price and a till that sells offline on their own PC." },
];

const ROWS: [string, string, string][] = [
  ["Where it is sold", "Any country. Any three-letter currency and your own VAT or sales tax rates; billing in rupees or US dollars. Built in Lahore.", "Prayosha Food Services Pvt. Ltd., Ahmedabad, India; site versions for India, the UAE, Singapore, Malaysia, Thailand, South Africa, the US and Canada [1][2]."],
  ["Published price", "Starter Rs 1,825 / $13.87, Pro Rs 3,649 / $28.47, Business Rs 6,569 / $50.37 a month. No per-order fees, no setup fee.", "Plans named Core, Growth and Scale with annual billing; no amounts in the page text, local pricing varies by region, contact for a rate [3]. Offline POS: customised pricing [4]."],
  ["Selling offline", "On every plan, with no day limit: orders, cash and khata payments, receipts, kitchen tickets and shift close work with no internet, then sync in order.", "A separate on-premise Offline POS keeps billing for up to 5 days without internet and syncs on reconnect, installed as a Bridge Server on your PC [4]. The cloud product's offline behaviour: not covered by the sources we could open."],
  ["Hardware", "Your own Windows, Mac or Linux PC or touch terminal, any ESC/POS printer on USB or the network, tablets as web apps.", "iOS, Windows and Android laptops, computers, tablets and phones; many printer types [3]. Offline POS needs a customer-supplied server PC [4]."],
  ["Aggregators", "Foodpanda orders into the till with commission in reports (Business). No Zomato or Swiggy.", "150 or more third-party integrations; Zomato, Swiggy and Talabat named [2]."],
  ["Kitchen", "Stations with a screen or printer, timers, bump, changed and cancelled tickets, token screen (Pro and Business).", "Kitchen display system and token management listed as features or add-ons; prices not shown [2][3]."],
  ["Recipe inventory", "Recipes and sub-recipes deduct stock as orders complete; food cost % per dish, actual vs theoretical (Pro and Business).", "Inventory module and central kitchen module listed; which plan includes them is not shown [3]."],
  ["Card processing", "Not a processor. Keep your bank's card machine; the till records the card payment.", "Not covered by the sources we could open; ask Petpooja."],
  ["Tax invoices in Pakistan", "Invoices go to the authority your branch is registered with (FBR, PRA, SRB, KPRA or BRA) once your credentials are entered.", "Not sold in Pakistan on the pages we read [1][2]."],
  ["Accounts and payroll", "Double-entry books, trial balance, profit and loss, balance sheet; attendance and payroll (Business).", "A separate payroll product with biometric hardware is mentioned on the home page; accounts: not covered by the sources we could open [1]."],
  ["Khata (customer tabs)", "Orders on account, credit limits, ledger, aging, WhatsApp balance message on payment.", "Not covered by the sources we could open; ask Petpooja."],
  ["Support", "24/7 on WhatsApp and email, in English and Urdu.", "24/7 online support, on-ground assistance and training, in 18 or more Indian languages [5]."],
  ["Contract", "None. Monthly plans cancel any time; yearly is ten months' price.", "Annual billing toggle [3]; contract length, setup fees and cancellation terms are not covered by the sources we could open."],
];

const SOURCES = [
  { href: "https://www.petpooja.com/", label: "Petpooja: home page (company name and address in the footer, country selector, payroll product mention)" },
  { href: "https://www.petpooja.com/poss", label: "Petpooja: POS product page (integrations, aggregators named, add-on list, country selector)" },
  { href: "https://www.petpooja.com/pricing", label: "Petpooja: Pricing (Core, Growth and Scale, annual toggle, local pricing note, hardware FAQ)" },
  { href: "https://www.petpooja.com/offline-pos", label: "Petpooja: Offline POS (on-premise product, billing for up to 5 days without internet, Bridge Server, customised pricing)" },
  { href: "https://www.petpooja.com/poss/support", label: "Petpooja: Support (24/7 online support, on-ground assistance, languages)" },
];

export default function PetpoojaAlternativePage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Petpooja alternative" title="A Petpooja alternative for Pakistan, with offline selling on every plan"
        text="Petpooja is one of India's best-known restaurant POS systems, with deep Zomato and Swiggy integrations and a separate on-premise product for selling offline. EasAlpha is built in Lahore for Pakistan and for restaurants anywhere: published prices, Foodpanda in the till, and a desktop till that sells with no internet as standard. Here is a fair side-by-side, with sources."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.till} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={CloudOff} title="Offline" text="every plan, no day limit" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="The short version" title="Two systems built for two different countries" />
        <GuideText className="mx-0 mt-8">
          <p>Petpooja is made by Prayosha Food Services of Ahmedabad and is built around the Indian restaurant trade: its pages count integrations in the hundreds, name Zomato, Swiggy and Talabat, and promise support in eighteen or more Indian languages, on the ground as well as online. Its website offers versions for India, the UAE, Singapore, Malaysia, Thailand, South Africa, the United States and Canada. Prices are quoted on request, and selling without internet is a separate on-premise product called Offline POS, installed on a server PC at your premises and good for up to five days.</p>
          <p>EasAlpha is built in Lahore around the Pakistani restaurant trade: FBR and provincial tax invoices, JazzCash, EasyPaisa and Raast, Urdu receipts, khata for regulars, Foodpanda in the till, and a desktop till that treats no internet as normal on every plan. Prices are published, there is no setup fee, and the back office with recipes, accounts and payroll is in the same account. Outside Pakistan it runs in any currency and bills in US dollars.</p>
          <p>People look for a Petpooja alternative for three common reasons: they are in Pakistan or another country its site does not serve, they want a price they can see before a call, or they want offline selling built into the ordinary product rather than bought separately. If you run a restaurant in India, Petpooja may well be the right choice. Every claim about Petpooja below comes from Petpooja&apos;s own pages, listed under Sources at the end, as they read on 22 December 2026.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="Side by side" title="Petpooja vs EasAlpha on the points that decide a purchase" text="Numbers in brackets point to the sources at the end of the page. Where a source did not cover a point, we say so rather than guess." />
        <Reveal className="mt-12 overflow-x-auto rounded-[20px] border border-[#E6EBF2] bg-white">
          <table className="w-full min-w-[720px] text-left text-[15px] leading-relaxed">
            <thead className="bg-[#F4F7FB] text-[#0B1F3A]">
              <tr><th scope="col" className="px-5 py-4 font-bold">Criterion</th><th scope="col" className="px-5 py-4 font-bold">EasAlpha</th><th scope="col" className="px-5 py-4 font-bold">Petpooja</th></tr>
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
          <p>Petpooja&apos;s site serves India first and seven other countries through its location selector; Pakistan is not among them. EasAlpha takes any three-letter currency, your own tax rates set as inclusive or exclusive, and bills in US dollars outside Pakistan. Inside Pakistan it adds rupee pricing, JazzCash, EasyPaisa and Raast QR as payment methods, Urdu names on receipts, and tax invoices to FBR or the provincial authority. The details are in the <Link href="/restaurant-pos-pakistan" className={GUIDE_LINK}>restaurant POS for Pakistan</Link> guide.</p>
          <h3>Offline selling as a product, or as the normal state</h3>
          <p>Petpooja&apos;s answer to a dead connection is Offline POS: a separate on-premise product, installed as a Bridge Server on a computer you supply, that keeps billing for up to five days and syncs menu changes and online orders when the line returns, priced on request. EasAlpha&apos;s till is built the other way round on every plan including Starter: it saves orders, cash and khata payments, receipts, kitchen tickets and shift closes on the device first, with no day limit, and syncs in order, never twice, when it has a connection. The full account is in the <Link href="/offline-pos-system" className={GUIDE_LINK}>offline POS guide</Link>.</p>
          <h3>Price you can see</h3>
          <p>Petpooja names its plans but, on the pages we could read, not their prices; it says local pricing varies by region and asks you to get in touch. EasAlpha&apos;s prices are on the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link>: $13.87, $28.47 or $50.37 a month (Rs 1,825, Rs 3,649 or Rs 6,569 in Pakistan), yearly at ten months&apos; price, every plan with a {TRIAL_DAYS}-day free trial and no card. There is no setup fee and no per-order fee.</p>
          <h3>Aggregators and delivery</h3>
          <p>Petpooja&apos;s strength here is India: Zomato, Swiggy and Talabat orders into one screen, among 150 or more integrations. In Pakistan the aggregator is Foodpanda, and EasAlpha&apos;s Business plan brings those orders into the till and the kitchen with the commission carried into reports, beside your own ordering website with no commission, delivery zones and a rider app with cash settled per rider. The <Link href="/restaurant-delivery-software" className={GUIDE_LINK}>delivery guide</Link> covers that side.</p>
          <h3>Hardware</h3>
          <p>Petpooja runs on iOS, Windows and Android devices and supports many printer types. EasAlpha&apos;s till installs on Windows, macOS or Linux from the <Link href="/download" className={GUIDE_LINK}>download page</Link>, prints to any ESC/POS printer on USB or the network with a cash drawer, and pairs tablets as kitchen, token, order-taker and rider screens without an app store. An existing counter PC is enough to start.</p>
          <h3>The back office</h3>
          <p>Petpooja lists an inventory module, a central kitchen module, a kitchen display and token management, with a separate payroll product that comes with biometric hardware. EasAlpha keeps stock, accounts and people in the same account as the till: recipes that deduct ingredients, food cost per dish, purchase orders and supplier ledgers, double-entry accounts with a trial balance and balance sheet, khata with credit limits, and payroll with attendance. We could not confirm Petpooja&apos;s accounting, customer-credit or card-processing position from the pages we opened, so we leave them out rather than guess. The <Link href="/features" className={GUIDE_LINK}>features page</Link> lists EasAlpha&apos;s side in full.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="Who should choose which" title="A fair answer for each kind of restaurant" />
        <div className="mt-12 grid gap-5 md:grid-cols-2">
          <Reveal className={`p-7 ${CARD}`}>
            <h3 className="text-lg font-bold text-[#0B1F3A]">Petpooja is likely the better fit if</h3>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-slate-600 marker:text-[#FF7A1A]">
              <li>You are in India, or in one of the other countries its site serves.</li>
              <li>Zomato and Swiggy orders are a large part of your trade.</li>
              <li>You want on-ground support and training in an Indian language.</li>
              <li>A quoted price and a separate on-premise product for offline selling suit you.</li>
            </ul>
          </Reveal>
          <Reveal delay={70} className={`p-7 ${CARD}`}>
            <h3 className="text-lg font-bold text-[#0B1F3A]">EasAlpha is likely the better fit if</h3>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-slate-600 marker:text-[#FF7A1A]">
              <li>You are in Pakistan and need FBR or provincial tax invoices, Foodpanda and local wallets.</li>
              <li>You want offline selling built into every plan, with no day limit and nothing extra to install.</li>
              <li>You want a published monthly price with no setup fee, no contract and no per-order fees.</li>
              <li>You need recipes, khata, accounts and payroll in the same account as the till.</li>
            </ul>
          </Reveal>
        </div>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Switching" title="Moving from Petpooja or any other POS" />
        <GuideText className="mx-0 mt-8">
          <p>Put your menu into a spreadsheet, then import products, categories and prices into EasAlpha from Excel or CSV. Customers, suppliers and employees import from CSV as well. If the export looks nothing like our template, send it to support on WhatsApp or email and we will help map the columns, in English or Urdu, at any hour.</p>
          <p>A sensible order is: import the menu, pair one till with a code, run it beside the old system for a day, then add recipes and opening stock once sales are flowing. Check your current agreement&apos;s end date and any termination terms before you cancel anything.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About switching from Petpooja" text="Countries, prices, offline selling, aggregators and hardware." />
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
        <p className="mt-6 max-w-3xl text-[15px] leading-relaxed text-slate-600">Petpooja&apos;s prices and terms change and are quoted by region. Confirm them with Petpooja before you decide. EasAlpha facts are from our own product as of the same date.</p>
      </Section>

      <CtaBand title="Try a Petpooja alternative built for Pakistan" text={`Install the till, import your menu and sell with the internet off. ${TRIAL_DAYS} days free, no card, no contract.`} secondary={{ href: "/download", label: "Download the till" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
