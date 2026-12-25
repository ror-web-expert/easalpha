import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { BookOpen, HandCoins, MessageCircle, Search, ShieldAlert, Wallet } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "customer-khata-app";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Khata app for restaurants and customer credit", description: "A khata app for restaurants inside the POS: orders on account, credit limits, payments received, aging and an automatic WhatsApp balance message to customers.", path: `/${SLUG}` });

const FAQ = [
  { q: "What is a khata app for a restaurant?", a: "Khata is the register a shop keeps of what regular customers owe, often called udhaar. A khata app replaces the paper register: each sale on credit, each payment and each correction is recorded with a running balance per customer. In EasAlpha the khata is part of the till, so a sale on account is one tap at payment instead of a separate entry later." },
  { q: "Is the khata included in every plan?", a: `Yes. Customers, khata and expenses are on Starter (Rs 1,825 or $13.87 a month) and every plan above it. Switch on Customer accounts in Settings, Modules. Every plan has a ${TRIAL_DAYS}-day free trial with no card.` },
  { q: "Can I set a credit limit for each customer?", a: "Yes. A customer with a credit limit cannot go past it at the till: the sale on account is refused with the limit shown. You can also stop new credit for anyone whose bill is a set number of days overdue." },
  { q: "Does the customer get a message when they pay?", a: "Yes, if WhatsApp is connected. When a payment is received the customer gets a WhatsApp message with the amount and the new balance, and each sale put on their account can send one too. Both are settings you can turn off." },
  { q: "Can I bring over balances from my paper register?", a: "Yes. Enter each customer's opening balance with a reason. It goes into the ledger as an opening entry with who entered it, and a mistake is reversed with a new entry, never edited away." },
  { q: "Does the khata work when the internet is down?", a: "Yes. The till can put a sale on account and take a khata payment offline, and both sync when the line returns. Offline, the till checks the limit against the balance it last knew. If the server finds a breach when the sale syncs, for example because another till sold to the same customer, the sale stands and the breach is written to the audit log for a manager." },
  { q: "Is this only for Pakistan?", a: "No. Outside Pakistan the same feature is customer accounts or tabs: regulars, staff or a nearby office running a balance that is settled weekly or monthly. The amounts are in your business currency." },
];

const POINTS = [
  { icon: Wallet, tile: TILE_ORANGE, title: "Khata as a payment method", text: "At payment the cashier picks Khata, and the order is paid by the customer's account. It can be split with cash or card, so a customer can pay part now and put the rest on credit." },
  { icon: Search, tile: TILE_NAVY, title: "Find the customer fast", text: "Search by name, by phone number typed with or without 0 or +92, or by khata number such as #12. Every customer gets a khata number of their own; the walk-in customer has none." },
  { icon: ShieldAlert, tile: TILE_ORANGE, title: "Limits and holds", text: "A credit limit per customer, and an optional hold that refuses new credit when a bill is a set number of days overdue. The cashier sees the reason on the screen." },
  { icon: HandCoins, tile: TILE_NAVY, title: "Payments in and out", text: "Receive a payment by cash, card, wallet or bank transfer, dated today or back to the day the money came. Pay money back to a customer when they have paid too much." },
  { icon: BookOpen, tile: TILE_ORANGE, title: "A ledger per customer", text: "Every charge, payment, refund and adjustment in date order with a running balance, the items on each order, and a statement for any period." },
  { icon: MessageCircle, tile: TILE_NAVY, title: "Balance on WhatsApp", text: "The customer hears about each payment, and optionally each sale, with the new balance. Monthly bills go out with a link to view or download the bill." },
];

export default function CustomerKhataAppPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Customer khata" title="A khata app for restaurants, inside the till"
        text="Put an order on a customer's account in one tap, keep a credit limit, receive payments, see who owes what and for how long, and let the customer know their balance on WhatsApp. No separate register, no end-of-day copying."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.till} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={Wallet} title="Khata" text="a payment method at the till" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="Udhaar, without the register" title="Why a restaurant needs a digital khata" />
        <GuideText className="mx-0 mt-8">
          <p>Almost every restaurant, dhaba and canteen in Pakistan sells on credit to someone: the office next door that orders lunch every day, the regular who settles at the end of the month, the staff who eat on the house and pay from their salary. The paper khata works until it does not. A page goes missing, two people write in it at once, a customer disputes a figure from six weeks ago, and nobody can say how much is owed in total.</p>
          <p>A digital khata fixes the parts that cause arguments. Each sale on credit is the real order with its items, so the customer can see what they bought. Each payment is dated and tied to who took it. The balance is always the sum of the entries, never a number someone crossed out. And the total the restaurant is owed shows up in the books as money due, not as a feeling.</p>
          <p>Outside Pakistan the same idea goes by customer accounts, house accounts or tabs. EasAlpha calls it khata on the till and Customer accounts in the settings, and it works in any currency. The full product is on the <Link href="/features" className={GUIDE_LINK}>features page</Link>.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="What it does" title="Six parts of the customer khata" text="All of them on the Starter plan and up." />
        <ul className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {POINTS.map((f, i) => (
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

      <Section>
        <div className="space-y-28">
          <FeatureRow eyebrow="Messages" title="The customer always knows their balance" text="When WhatsApp is connected, a payment received sends the customer the amount and the new balance. A sale put on their account can send the order number, the items and the new balance. Monthly bills list the previous balance, purchases, payments and the amount due by a date, with a link to view the bill or download it as a PDF."
            bullets={["Payment and sale messages, each with its own on/off setting", "Monthly bills on a day you choose, skipping small balances", "An overdue reminder a set number of days after the due date"]}
            shot={SHOTS.whatsapp} caption="WhatsApp settings" href="/whatsapp-receipts" hrefLabel="How WhatsApp messages are sent" />
          <FeatureRow flip eyebrow="In the books" title="What you are owed, in the balance sheet" text="Every sale on account goes into the double-entry books as money receivable, and every payment brings it down. The AR aging report splits each customer's balance into 0 to 30, 31 to 60, 61 to 90 and over 90 days, oldest debt settled first, so you can see who to call this week."
            bullets={["Receivables in the balance sheet, fed by the till", "AR aging per customer and in total", "Payments land in the right cash, bank or wallet account"]}
            shot={SHOTS.balance} caption="Balance sheet" href="/restaurant-accounting-software" hrefLabel="How the accounts work" />
        </div>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Day to day" title="How the khata works in practice" />
        <GuideText className="mx-0 mt-8">
          <h3>Selling on account</h3>
          <p>The cashier picks the customer on the order, then chooses Khata at payment. If the sale would take the customer past their credit limit, the till says so and shows the limit. If a bill is overdue past your hold period, the till refuses the credit and says why. Otherwise the order is paid, the receipt prints, and the balance goes up.</p>
          <h3>Charging from the office</h3>
          <p>Some credit never passes the counter: a tray of tea sent to an office, a catering order agreed on the phone. From the customer&apos;s ledger in the admin you can charge products straight to their account. It is a real order with prices from the menu and stock taken off, dated today or an earlier day, and it appears in the ledger like any till sale.</p>
          <h3>Receiving a payment</h3>
          <p>At the till or in the admin, enter the amount and how it was paid. A late bank transfer can be dated back to the day the money arrived, as long as that day is not locked. The cash goes into the shift&apos;s drawer, a transfer into its bank account. When a customer has paid too much, pay the difference back to them and the ledger records it.</p>
          <h3>Corrections that leave a trail</h3>
          <p>Opening balances from the old register and later corrections each need a reason. They are new entries with who entered and who approved them, a journal voucher and an audit record. A mistake is reversed, never edited, so the ledger always adds up and nobody can quietly lower a balance.</p>
          <h3>Bills, reminders and holds</h3>
          <p>Switch on monthly bills and every customer who owes more than a minimum gets last month&apos;s bill on WhatsApp on the day you choose, due a set number of days later. You can also send bills by hand for any period. A reminder can follow a set number of days after the due date, and the credit hold can stop new credit until the customer pays.</p>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Who uses it" title="Canteens, offices and regulars" />
        <GuideText className="mx-0 mt-8">
          <p>A factory or school canteen is mostly khata: staff and students eat on account and settle monthly, sometimes from their salary. The <Link href="/canteen-management-system" className={GUIDE_LINK}>canteen management guide</Link> covers the parts made for that, such as guardian phone numbers and payroll deductions. A restaurant with a few corporate regulars uses the same ledger for the office that orders lunch every day.</p>
          <p>The khata keeps working without the internet, like the rest of the till; the <Link href="/offline-pos-system" className={GUIDE_LINK}>offline POS guide</Link> explains how sales and payments taken offline sync later. The messages themselves are described in the <Link href="/whatsapp-receipts" className={GUIDE_LINK}>WhatsApp receipts guide</Link>.</p>
          <p>What it does not do: there are no separate corporate monthly contracts with their own price lists, no interest or late fees, and no online payment link inside the WhatsApp message; the customer pays at the counter or by transfer. Plans are on the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link> and the till is on the <Link href="/download" className={GUIDE_LINK}>download page</Link>.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About the customer khata" text="Limits, messages, old registers and outages." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Retire the paper register" text={`Switch on Customer accounts, enter your regulars with their opening balances and put a test order on account today. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/contact", label: "Book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
