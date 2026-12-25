import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { ListChecks } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, HeroChip, PageHero, Section, SectionHeading, SHOTS } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "how-to-choose-a-restaurant-pos";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "How to choose a restaurant POS: 25 questions", description: "How to choose a restaurant POS: a checklist of 25 questions to ask any vendor before you sign, from offline selling to the kitchen, tax, stock and contracts.", path: `/${SLUG}` });

const FAQ = [
  { q: "What is the most important feature in a restaurant POS?", a: "That the till keeps selling when something fails: the internet, the server or the power. After that it depends on your restaurant. A busy takeaway cares most about speed at the counter, a dine-in restaurant about tables and the kitchen, a growing group about stock and reports." },
  { q: "Should I choose a cloud POS or one installed on a PC?", a: "Ask how the till behaves offline rather than how it is described. A good system keeps the sale, the payment and the receipt on the device and syncs later, while reports and the back office live online where you can see them from anywhere." },
  { q: "How much should a restaurant POS cost?", a: "Compare the total over two or three years: the monthly fee, setup, hardware, per-order or per-payment fees, add-ons for the kitchen or stock, and what it costs to leave. A cheap monthly fee with a percentage on every sale can cost more than a higher flat fee." },
  { q: "Do I need a POS with inventory?", a: "If food cost matters to you, yes. A POS that deducts ingredients through recipes as orders complete gives you food cost per dish and shows where stock goes missing. Without it, stock is a monthly spreadsheet that is usually out of date." },
  { q: "How do I test a POS before buying?", a: "Use a free trial with your own menu. Take orders at the speed of your rush, pull the network cable mid-order, print a kitchen ticket, close a shift, export a report and ask support a question at 11 pm. Each takes minutes and tells you more than a demo." },
  { q: "What should I check in a POS contract?", a: "The term, whether it renews automatically, the cancellation notice and fee, whether you must use their card processing, whether they can change prices during the term, and how you get your data out when you leave." },
];

const GROUPS: { title: string; items: { q: string; a: string }[] }[] = [
  { title: "At the counter", items: [
    { q: "What happens when the internet goes down?", a: "Outages happen at the worst time. A good answer: orders, payments, receipts and the shift close keep working on the device, and everything syncs in order later without duplicates." },
    { q: "How many taps does a typical order take?", a: "A slow till makes the queue. Ask them to ring up your most common order with its add-ons; a good system uses favourites, search, keyboard shortcuts and required options so nothing is forgotten." },
    { q: "Does it handle every way you sell?", a: "Dine-in, takeaway, delivery, online and aggregator orders should all land in one list. Listen for separate prices per order type and per branch if you need them." },
    { q: "Can staff split bills, hold orders and give discounts safely?", a: "These happen every hour. Discounts, voids and refunds should need a manager PIN above a limit you set, and every one should be logged with who did it." },
    { q: "What hardware does it need?", a: "Proprietary terminals tie you to one vendor. The better answer is that it runs on PCs or tablets you can buy anywhere and prints to standard receipt printers." },
  ] },
  { title: "In the kitchen", items: [
    { q: "How do orders reach each station?", a: "The grill should not see the drinks. Look for routing by station to screens or printers, with tickets that show changes and cancellations clearly." },
    { q: "Is there a kitchen display, and what if it fails?", a: "Screens with timers and a bump button speed up service, but ask what happens when the screen or network fails. A printer fallback is the answer you want." },
    { q: "Can guests or waiters order from the table?", a: "Order-taker tablets and QR table ordering cut walking and mistakes. Check that a table order still needs staff approval if you want control." },
  ] },
  { title: "Money and tax", items: [
    { q: "Which payment methods can the till record?", a: "Cash, card, wallets, bank transfer, customer credit and split payments should all reconcile to the right account at the end of the day." },
    { q: "Do you have to use their card processing?", a: "Some systems require their own processor and set the rate. Know whether you can keep your bank and its rate, and what the processing costs if you cannot." },
    { q: "How does it handle tax invoices where you trade?", a: "Ask which authority the invoices go to, who sets up the connection, and what happens to invoices issued while the internet is down. They should queue and submit later." },
    { q: "How does the cash drawer get checked?", a: "Shifts with opening cash, cash in and out, a blind close and an over or short figure per cashier stop small losses from becoming normal." },
    { q: "Can customers buy on credit?", a: "If you run khata or tabs, it belongs in the POS: credit limits, a ledger per customer, statements and a record of every payment, not a paper register." },
  ] },
  { title: "Stock and food cost", items: [
    { q: "Does stock deduct through recipes?", a: "Recipes that deduct ingredients as dishes sell are the only way to see food cost per dish. Ask about sub-recipes, add-ons that use stock, and units of measure." },
    { q: "Can it show actual against theoretical use?", a: "This is where waste and over-portioning show up. A good answer compares what recipes say you used with what your counts say, item by item." },
    { q: "How are purchases and suppliers handled?", a: "Purchase orders, goods received at the real price and a supplier ledger keep costs current and show what you owe." },
  ] },
  { title: "People", items: [
    { q: "Can you control what each role can do?", a: "Cashiers, waiters, kitchen staff and managers need different access. Look for roles and permissions you can change yourself." },
    { q: "Does it track attendance and payroll?", a: "Wages are a large cost. A system that links attendance, advances and tips to payroll saves a monthly argument; if not, check it exports cleanly to your payroll tool." },
    { q: "Will the owner know what happens when they are away?", a: "Alerts for cancellations, low stock, the day close and a till going offline let you manage from a phone." },
  ] },
  { title: "Data and contracts", items: [
    { q: "What is the full price over three years?", a: "Add the monthly fee, setup, hardware, per-order fees, add-ons and support. A flat price per plan, published on the website, is easier to plan around." },
    { q: "How long is the contract and how do you leave?", a: "Ask for the term, auto-renewal, notice period and any early termination fee in writing. Monthly plans you can cancel are the low-risk answer." },
    { q: "Can you export your data?", a: "Sales, customers, products and reports should export to CSV or PDF at any time, including after you stop paying." },
    { q: "Does it work in your country and currency?", a: "Some systems are sold only in a few countries. Check the currency, tax rates, language on receipts and the local payment methods." },
  ] },
  { title: "Support", items: [
    { q: "When and how can you reach support?", a: "Restaurants are busiest at night and at weekends. Ask for the hours, the channel (phone, WhatsApp, email) and the language, then test it during your trial." },
    { q: "Who helps you set up and move your menu?", a: "A good vendor imports your menu from a spreadsheet and helps map the file from your old system, so you are selling on day one." },
  ] },
];

/** Number of the first question in each group, counted across groups. */
const START = GROUPS.map((_, i) => GROUPS.slice(0, i).reduce((sum, g) => sum + g.items.length, 1));

export default function HowToChooseRestaurantPosPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Buying checklist" title="How to choose a restaurant POS: 25 questions to ask before you sign"
        text="A neutral checklist for comparing any restaurant POS. Each question says why it matters and what a good answer sounds like, grouped from the counter to the contract. Take it to every demo."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.dashboard} sizes="(max-width: 1024px) 100vw, 560px" priority /></div><HeroChip icon={ListChecks} title="25 questions" text="for any POS vendor" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="Before the demo" title="Start with how you serve, not with the feature list" />
        <GuideText className="mx-0 mt-8">
          <p>Every POS demo looks good. The menu is tidy, the internet is fast and nobody is shouting an order across the counter. The differences show up on a Friday night, at month end and on the day you want to leave. The questions below are built to find those differences early.</p>
          <p>Before you talk to any vendor, write down how you serve: counter, tables or delivery; how many tills and kitchen stations; whether customers buy on credit; which tax authority you report to; and who will run the back office. Then ask each vendor the same questions and write down the answers. The best answer is one you can test in a free trial with your own menu, not a promise in a sales call.</p>
        </GuideText>
      </Section>

      {GROUPS.map((g, gi) => (
        <Section key={g.title} tone={gi % 2 === 0 ? "tint" : "white"}>
          <SectionHeading align="left" eyebrow={`Questions ${START[gi]} to ${START[gi] + g.items.length - 1}`} title={g.title} />
          <ol className="mt-10 grid gap-5 md:grid-cols-2">
            {g.items.map((it, i) => (
              <Reveal as="li" key={it.q} delay={(i % 2) * 70} className={`flex gap-4 p-6 ${CARD}`}>
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#FFF1E8] font-bold text-[#E0640C]">{START[gi] + i}</span>
                <div>
                  <h3 className="font-bold text-[#0B1F3A]">{it.q}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-slate-600">{it.a}</p>
                </div>
              </Reveal>
            ))}
          </ol>
        </Section>
      ))}

      <Section>
        <SectionHeading align="left" eyebrow="Using the list" title="Turn the answers into a decision" />
        <GuideText className="mx-0 mt-8">
          <p>Mark each question as must-have, nice to have or not needed for your restaurant, before you hear any answers. A food cart does not need table plans; a 20-table restaurant does. Then score each vendor only on your must-haves, and test the top two in a trial during a real service. Ask for the contract and price list in writing, and read the cancellation clause before the feature list.</p>
          <p>If two systems tie, choose the one that keeps selling when the internet drops and lets you take your data with you. Those two answers matter most on your worst day. For worked examples of the list applied to one vendor at a time, see our comparisons with <Link href="/foodics-alternative" className={GUIDE_LINK}>Foodics</Link>, <Link href="/odoo-pos-alternative" className={GUIDE_LINK}>Odoo POS</Link> and <Link href="/petpooja-alternative" className={GUIDE_LINK}>Petpooja</Link>, each with sources.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="EasAlpha's answers" title="How EasAlpha answers the main questions" />
        <GuideText className="mx-0 mt-8">
          <p>Since you are on our site, here are our answers in brief, with links to the detail. Check them in the trial rather than taking our word for it.</p>
          <ul>
            <li><strong>Offline:</strong> orders, cash and khata payments, receipts and shift close work with no internet and sync in order. See the <Link href="/offline-pos-system" className={GUIDE_LINK}>offline POS guide</Link>.</li>
            <li><strong>Kitchen:</strong> stations, timers and bump on Pro and Business, with printed tickets as the fallback. See the <Link href="/kitchen-display-system" className={GUIDE_LINK}>kitchen display guide</Link>.</li>
            <li><strong>Tax:</strong> invoices go to the authority your branch is registered with (FBR, PRA, SRB, KPRA or BRA) once your credentials are entered. See the <Link href="/fbr-pos-integration" className={GUIDE_LINK}>FBR POS integration guide</Link>.</li>
            <li><strong>Stock:</strong> recipes and sub-recipes, food cost per dish, actual against theoretical. See the <Link href="/restaurant-inventory-software" className={GUIDE_LINK}>inventory guide</Link> and the <Link href="/restaurant-food-cost-formula" className={GUIDE_LINK}>food cost formula</Link>.</li>
            <li><strong>Hardware and payments:</strong> Windows, Mac or Linux PCs and standard ESC/POS printers from the <Link href="/download" className={GUIDE_LINK}>download page</Link>; your own bank&apos;s card machine.</li>
            <li><strong>Price and contract:</strong> flat monthly plans from Rs 1,825 or $13.87, no per-order fees, no contract, {TRIAL_DAYS} days free with no card. See the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link> and the full <Link href="/features" className={GUIDE_LINK}>features page</Link>.</li>
            <li><strong>Data and support:</strong> reports export to CSV and PDF; support is 24/7 on WhatsApp and email in English and Urdu, and helps import your menu from Excel or CSV.</li>
          </ul>
        </GuideText>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About choosing a POS" text="Features, price, trials and contracts." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Put EasAlpha through the checklist" text={`Import your menu, pull the network cable and ring up your rush-hour order. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/download", label: "Download the till" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
