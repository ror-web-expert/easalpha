import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { ClipboardCheck, CloudOff, FileCheck2, Headphones, MonitorSmartphone, Scale } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { PLANS, TRIAL_DAYS, formatMoney } from "@/components/site/site-helpers";

const SLUG = "best-restaurant-pos-pakistan";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Best restaurant POS in Pakistan: compared", description: "Best restaurant POS in Pakistan: seven systems compared on offline selling, FBR and PRA invoices, kitchen display and published price, from their own websites.", path: `/${SLUG}` });

const price = (i: number) => formatMoney(PLANS[i].pricePkrMinor, "PKR");
const NS = "Not stated on their site";

const FAQ = [
  { q: "Which is the best restaurant POS in Pakistan?", a: "There is no single best one: it depends on how you sell. A delivery-heavy kitchen needs riders and online orders, a dine-in restaurant needs tables and a kitchen screen, and a canteen needs something else again. Shortlist two or three systems that cover your must-haves, then run each on your own menu for a week." },
  { q: "Which POS systems in Pakistan work offline?", a: "Every system in the table above says on its own website that it keeps selling without the internet, though how varies. Some need a desktop app for offline use, and some only cover part of the work offline. Ask the vendor to pull the network cable during the demo and ring up an order." },
  { q: "Do all of them file FBR and PRA invoices?", a: "Not in the same way. Some include tax integration in the plan, some sell it as a paid add-on, and some name one authority but not another on the pages we checked. Ask which authority your branch files to, whether it costs extra, and who enters the registration details." },
  { q: "Are restaurant POS prices published?", a: "Some vendors publish them and some quote on request. Of the systems on this page, Granet Pro, CORN POS, MezbanPOS and Foodnerd show prices on their sites, while Oscar and Candela did not on the pages we checked. EasAlpha's prices are on its pricing page." },
  { q: "Is EasAlpha the right choice for every restaurant?", a: "No. If you want to pay once rather than monthly, a system with a lifetime or yearly desktop licence may suit you better. If you want a vendor to do the whole setup on site, ask for that before you sign. EasAlpha is a monthly subscription with a free trial, set up by you with our help over WhatsApp." },
  { q: "How should I test a POS before buying?", a: "Use a free trial or demo with your real menu. Ring up a deal with choices, split a bill, void an item with a manager PIN, close a shift and read the Z report, then disconnect the internet and do it all again. Ask for a sample tax invoice and an export of the data." },
];

const ROWS = [
  { name: "EasAlpha", offline: "Yes. The desktop till sells, takes cash and prints with no internet, and syncs in order later.", tax: "Pro and Business: invoices go to the authority the branch is registered with (FBR, PRA, SRB, KPRA or BRA) once credentials are entered.", kds: "Yes, on Pro and Business, with stations and timers.", price: `Yes: ${price(0)}, ${price(1)} and ${price(2)} a month.` },
  { name: "Foodnerd", offline: "Yes: says it keeps taking orders when the internet is down and syncs on reconnect.", tax: "FBR: pricing page lists submitting invoices to FBR's digital invoicing service. PRA: not stated on their site.", kds: "Yes: sends orders to kitchen display screens or printers.", price: "Yes: cloud plans and offline desktop licences in PKR on their pricing page." },
  { name: "Granet Pro", offline: "Yes: describes itself as offline-first on every plan.", tax: "PRA and FBR as an optional add-on at PKR 2,000 a month; an SRB page is linked.", kds: "On the Pro plan; kitchen printing on Growth.", price: "Yes: PKR 2,999, 5,999 and 9,999 a month per branch, plus a setup fee." },
  { name: "CORN POS", offline: "Yes: lists a reliable offline mode.", tax: "Lists FBR, SRB and PRA among its integrations.", kds: "Yes: lists a kitchen display terminal.", price: "Partly: Starter $50 and Pro $130 per branch a month; Elite on request." },
  { name: "Oscar POS", offline: "Yes: says it keeps taking orders during internet downtime.", tax: "Says it is FBR, SRB and PRA ready.", kds: "Yes: lists a kitchen display system.", price: "No prices shown; offers a free start and a free demo." },
  { name: "MezbanPOS", offline: "Yes, with the desktop app on Pro or Lifetime; the web trial is web-only.", tax: "Describes live PRA integration; FBR is a paid add-on.", kds: "Yes, on every plan.", price: "Yes: Pro Rs 5,000 a month per location, or a one-time Lifetime licence." },
  { name: "Candela", offline: "Yes: Candela Food is installed on your own machine and says it works offline.", tax: "Says Candela is integrated with PRA. FBR: not stated on their site.", kds: NS + "; routes orders to kitchen stations by category.", price: "No prices shown; contact them. Free trial download." },
];

const FITS = [
  { name: "Foodnerd", text: "A restaurant that wants the choice between a monthly cloud plan and an offline desktop licence, with kitchen screens and FBR invoicing on the plans that include it." },
  { name: "Granet Pro", text: "An owner who wants published per-branch prices and a vendor that sets the system up from your data, and who may not need tax integration from day one." },
  { name: "CORN POS", text: "A chain that is happy with dollar pricing per branch and wants one system that lists FBR, SRB and PRA, with a sales team for the larger plan." },
  { name: "Oscar POS", text: "An owner who wants to start free and grow into a paid setup, with FBR, SRB and PRA listed as ready." },
  { name: "MezbanPOS", text: "A Punjab restaurant that prefers to pay once rather than every month, on a Windows or Mac counter." },
  { name: "Candela", text: "A business that wants software installed on its own machines, branch by branch, or already uses LumenSoft's Candela for retail." },
  { name: "EasAlpha", text: "A restaurant that wants the till, kitchen display, stock with recipes, khata, riders, accounts and payroll in one monthly plan, with a till that sells offline and invoices for any province." },
];

const SOURCES = [
  { label: "Foodnerd: home page", href: "https://www.foodnerdpos.com" },
  { label: "Foodnerd: pricing", href: "https://www.foodnerdpos.com/pricing" },
  { label: "Granet Pro: pricing", href: "https://www.granetpro.com/pricing.html" },
  { label: "Granet Pro: restaurant POS software", href: "https://www.granetpro.com/restaurant-pos-software-pakistan.html" },
  { label: "CORN POS: restaurant POS", href: "https://www.cornpos.com/restaurant-pos" },
  { label: "CORN POS: pricing", href: "https://www.cornpos.com/pricing" },
  { label: "Oscar POS: home page", href: "https://oscar.pk/" },
  { label: "Oscar POS: restaurant solutions", href: "https://oscar.pk/solutions/restaurant-solutions" },
  { label: "MezbanPOS: home page and pricing", href: "https://mezbanpos.com/" },
  { label: "Candela Food: restaurant software", href: "https://candelafood.com/" },
  { label: "Candela RMS: home page (PRA statement)", href: "https://www.candelarms.com/" },
];

const CRITERIA = [
  { icon: CloudOff, tile: TILE_ORANGE, title: "Selling through outages", text: "Load-shedding and patchy internet are normal. The till must take orders, cash and print receipts with no connection, then sync without losing or doubling anything." },
  { icon: FileCheck2, tile: TILE_NAVY, title: "Tax invoices for your province", text: "FBR, PRA, SRB, KPRA or BRA, depending on where each branch is registered. Ask whether it is included, and whether card and cash rates can both be charged." },
  { icon: MonitorSmartphone, tile: TILE_ORANGE, title: "Kitchen and floor", text: "A kitchen display or printer per station, tables and waiters for dine-in, riders and online orders for delivery. Buy for the way you serve, not the longest feature list." },
  { icon: Scale, tile: TILE_NAVY, title: "Price you can see", text: "Published prices, no per-order fees and a clear answer on setup, branches and contract length make it easy to compare and budget." },
  { icon: ClipboardCheck, tile: TILE_ORANGE, title: "Stock and money", text: "Recipes that deduct ingredients, shift close with over or short, khata for regulars and reports you can export. This is where a POS pays for itself." },
  { icon: Headphones, tile: TILE_NAVY, title: "Support when you are open", text: "Restaurants trade late. Ask what hours support runs, in which language, and how you reach a person at eleven at night on a Friday." },
];

const TH = "px-4 py-3 text-left text-sm font-bold text-[#0B1F3A]";
const TD = "border-t border-slate-200 px-4 py-3 align-top text-[15px] text-slate-700";

export default function BestRestaurantPosPakistanPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Best restaurant POS in Pakistan" title="The best restaurant POS in Pakistan for the way you serve"
        text="Seven systems sold in Pakistan, compared on what owners ask about most: selling through outages, FBR and PRA invoices, the kitchen screen and whether the price is published. Every fact about another product comes from that product's own website."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.dashboard} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={Scale} title="Seven systems" text="checked on 6 Dec 2026" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="Read this first" title="We make one of these systems" />
        <GuideText className="mx-0 mt-8">
          <p>EasAlpha is a restaurant POS built in Lahore, so we are not neutral. To keep this page fair, every statement about another system comes from that system&apos;s own website as it read on 6 December 2026, with the links at the end. Where we could not find something on their site, the table says so rather than guessing. That does not mean the feature is missing, only that the vendor does not state it on the pages we checked, so ask them.</p>
          <p>We have also left out ratings, customer counts and claims about anyone&apos;s reliability. Those are hard to check from outside and easy to argue about. What is left is what an owner can verify in a demo: does it sell offline, does it file tax invoices for your province, does the kitchen get a screen, and what will it cost. Our own answers are on the <Link href="/features" className={GUIDE_LINK}>features page</Link> and the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link>. Systems from neighbouring markets that owners also ask about, India&apos;s <Link href="/petpooja-alternative" className={GUIDE_LINK}>Petpooja</Link> and the Gulf&apos;s <Link href="/foodics-alternative" className={GUIDE_LINK}>Foodics</Link>, have their own comparison pages, because neither sells in Pakistan on the pages we checked.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Side by side" title="Seven restaurant POS systems compared" text="From each vendor's own website, checked 6 Dec 2026. Plans, prices and features change, so confirm with the vendor." />
        <Reveal className="mt-10 overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-[0_10px_30px_-20px_rgba(11,31,58,0.4)]">
          <table className="w-full min-w-[960px] border-collapse">
            <caption className="sr-only">Restaurant POS systems in Pakistan compared on offline selling, tax invoices, kitchen display and published price</caption>
            <thead className="bg-[#F4F7FB]">
              <tr><th scope="col" className={TH}>System</th><th scope="col" className={TH}>Offline selling</th><th scope="col" className={TH}>FBR and PRA</th><th scope="col" className={TH}>Kitchen display</th><th scope="col" className={TH}>Price on their site</th></tr>
            </thead>
            <tbody>
              {ROWS.map((r) => (
                <tr key={r.name}>
                  <th scope="row" className={`${TD} font-bold text-[#0B1F3A]`}>{r.name}</th>
                  <td className={TD}>{r.offline}</td>
                  <td className={TD}>{r.tax}</td>
                  <td className={TD}>{r.kds}</td>
                  <td className={TD}>{r.price}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Reveal>
        <GuideText className="mx-0 mt-8">
          <p>A few things stand out. Every system says it works offline, but the details differ: one needs its desktop app for offline use, and another is installed on your own machine. Tax integration is where the pricing differs most: some include it in a plan, some charge a monthly add-on, and on some pages only one authority is named. And not every vendor publishes a price, which is not a problem in itself but makes a like-for-like comparison harder before you call.</p>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading eyebrow="What to judge on" title="Six criteria that decide a restaurant POS in Pakistan" text="The table covers four. These are the six we would check in any demo." />
        <ul className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {CRITERIA.map((f, i) => (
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
        <SectionHeading align="left" eyebrow="Who each one suits" title="Which restaurant fits which system" text="Based on what each vendor says about itself. Your demo is the real test." />
        <GuideText className="mx-0 mt-8">
          <ul>
            {FITS.map((f) => (
              <li key={f.name}><strong>{f.name}:</strong> {f.text}</li>
            ))}
          </ul>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="EasAlpha, honestly" title="Where we are strong and where another system may suit you better" />
        <GuideText className="mx-0 mt-8">
          <h3>Where EasAlpha is strong</h3>
          <p>The till keeps selling, taking cash and printing with no internet, and syncs in order when the line returns. Tax invoices are part of the Pro and Business plans rather than an add-on, and one account can have branches registered with different authorities. The same plan covers the kitchen display, inventory with recipe deduction, khata, riders and the double-entry books; Business adds payroll, loyalty and up to 20 branches. There are no per-order fees and no setup fee, support runs 24/7 on WhatsApp and email in English and Urdu, and every plan starts with a {TRIAL_DAYS}-day free trial. The <Link href="/offline-pos-system" className={GUIDE_LINK}>offline guide</Link> and the <Link href="/fbr-pos-integration" className={GUIDE_LINK}>e-invoicing guide</Link> go into detail.</p>
          <h3>Where another system may suit you better</h3>
          <ul>
            <li>You want to pay once, not monthly. EasAlpha is subscription only; MezbanPOS and Foodnerd list one-time or yearly desktop licences.</li>
            <li>You want a free plan to stay on. EasAlpha has a free trial, not a free plan; Oscar offers a free start.</li>
            <li>You only need a till, with no tax invoices. Our Starter plan covers that, but tax invoices need Pro.</li>
            <li>Your kitchen must keep its screens through a long outage. Our kitchen display and waiters&apos; tablets need the connection; stations fall back to printed kitchen tickets from the till until it returns.</li>
            <li>You want receipts printed in Urdu. Menu items take an Urdu name that staff can search and the ordering site shows, but thermal receipts print the English name today.</li>
          </ul>
          <p>If price is the deciding factor, our <Link href="/pos-software-price-pakistan" className={GUIDE_LINK}>POS price guide</Link> lists the fees worth asking every vendor about, and the broader <Link href="/restaurant-pos-pakistan" className={GUIDE_LINK}>Pakistan guide</Link> covers wallets, khata and load-shedding.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Sources" title="Sources, checked 6 Dec 2026" text="Each vendor's own pages as they read on that date." />
        <ol className="mt-8 max-w-3xl list-decimal space-y-2 pl-5 text-[15px] text-slate-700 marker:text-[#FF7A1A]">
          {SOURCES.map((s) => (
            <li key={s.href}><a href={s.href} target="_blank" rel="noopener" className={GUIDE_LINK}>{s.label}</a></li>
          ))}
        </ol>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About choosing a restaurant POS in Pakistan" text="Offline, tax, prices and testing." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Put EasAlpha on your shortlist" text={`Run it beside the others on your own menu: ring up orders, pull the cable, close a shift. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/contact", label: "Book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
