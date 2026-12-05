import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { Ban, Building2, CalendarDays, Fingerprint, HandCoins, Printer, Ticket, Wallet } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "canteen-management-system";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Canteen management system with fingerprint", description: "Canteen system for factories and offices: fingerprint kiosks, one meal per worker per session, company subsidy, tokens and meals deducted from payroll.", path: `/${SLUG}` });

const FAQ = [
  { q: "How does a worker take a meal?", a: "The worker puts a finger on the reader at the kiosk, taps the dish, and gets a token on screen and on a printed slip. At the counter the server sees the waiting tokens, oldest first, and taps one when the meal is handed over. The whole thing takes a few seconds per worker." },
  { q: "What stops a worker from taking two meals?", a: "The rule is one meal per worker per meal session. A second scan in the same session shows a red screen with the time, dish and token of the first meal. It is enforced in the database, so two kiosks scanning the same worker at the same second still produce one meal." },
  { q: "Which fingerprint readers work?", a: "Any reader that behaves like a keyboard, typing the worker's id and Enter, works without a driver, and so does a card reader. The worker's fingerprint id is the same one attendance uses. If the reader fails, a manager can find the worker by name, phone or CNIC, when that setting is on." },
  { q: "How does the company subsidy work?", a: "Each dish on the day's plan has the price the worker pays. If it is lower than the menu price, the difference is recorded as company subsidy, an expense in the accounts. A free meal is simply a price of zero for the worker." },
  { q: "How do meals come off the salary?", a: "With payroll deduction on, the monthly payroll run adds a Canteen meals line with the number of meals and the worker's share for the month. Paying the run clears the worker's canteen account. Daily and weekly wage earners keep a running balance with a statement." },
  { q: "Does the canteen work without internet?", a: "The kiosk does. With no connection it still identifies the worker, applies the one-meal rule against everything it holds, prints the token and queues the meal, which syncs when the line returns; a worker who tries two offline kiosks in that window is caught at sync. The counter screen needs the connection to mark meals as served." },
  { q: "Can the same account run a restaurant too?", a: "Yes. The canteen is a module the owner switches on in Settings. The same account can run a staff canteen and a public restaurant or cafe, with branches for each site." },
];

const POINTS = [
  { icon: Fingerprint, tile: TILE_ORANGE, title: "Fingerprint or card", text: "Workers identify at a kiosk with the same fingerprint id used for attendance, or a card. No cash, no paper coupons, no queue at a cashier." },
  { icon: Ban, tile: TILE_NAVY, title: "One meal per session", text: "A second try in the same breakfast, lunch or dinner session is refused with the time and token of the first meal, so double servings stop on their own." },
  { icon: CalendarDays, tile: TILE_ORANGE, title: "Daily meal plans", text: "Per session, choose the dishes, how many are cooked and what the worker pays. Publish the plan and the kiosks serve it; yesterday's plan can copy itself forward." },
  { icon: Ticket, tile: TILE_NAVY, title: "Tokens at the counter", text: "Each meal has a token on screen and on a slip. The counter screen lists tokens waiting, oldest first, and marks each one served." },
  { icon: HandCoins, tile: TILE_ORANGE, title: "Company subsidy", text: "The worker pays their share and the company pays the rest, each recorded separately so the subsidy is a real number in the accounts." },
  { icon: Wallet, tile: TILE_NAVY, title: "Payroll deduction", text: "The month's meals become one line on the payslip. The record of every meal settles any dispute about who ate what." },
];

export default function CanteenManagementSystemPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Canteen management system" title="A canteen management system for hundreds of workers in a one-hour break"
        text="Factory messes, office cafeterias and hostel canteens serve the same people every day, with a fixed menu and a subsidy. EasAlpha identifies each worker by fingerprint, serves one meal per session, prints a token and takes the month's meals off the payroll."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.attendance} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={Fingerprint} title="One scan" text="one meal, one token" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="The problem" title="Coupons, registers and arguments at month end" />
        <GuideText className="mx-0 mt-8">
          <p>Most staff canteens still run on paper. Workers get coupons that are lost, swapped or sold. A register at the counter records names in a hurry and is unreadable by the end of the shift. At month end the canteen contractor and the HR team argue over how many meals were served, and a worker who says &quot;I never ate that day&quot; has nothing to check against. When three or four hundred workers come for lunch in one hour, nobody has time to check twice.</p>
          <p>A canteen management system replaces all of that with a record per meal. In EasAlpha each meal is an order on the worker&apos;s own account, taken at a kiosk by fingerprint, with a token and a time. The daily plan decides what is served and at what price, the subsidy is calculated, and payroll takes the worker&apos;s share at month end. It was built with factory canteens in Pakistan that run several sites, and it works the same way for an office cafeteria, a school, a hospital or a hostel anywhere. The wider product, from the till to the accounts, is on the <Link href="/features" className={GUIDE_LINK}>features page</Link>.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="How it works" title="From the fingerprint to the payslip" text="Six parts that replace coupons and registers." />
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

      <Section tone="white">
        <SectionHeading align="left" eyebrow="At the kiosk" title="A meal in four steps" />
        <GuideText className="mx-0 mt-8">
          <h3>1. Scan</h3>
          <p>The worker puts a finger on the reader. The kiosk shows the dishes of the session being served now: breakfast, lunch or dinner, each with its own time window per site. A night shift session that runs past midnight counts as one meal on one plan.</p>
          <h3>2. Choose</h3>
          <p>The worker taps a dish. With only one dish on the plan there is nothing to choose, and the meal is taken straight away. When a dish runs out its count reaches zero and it stops being offered.</p>
          <h3>3. Token</h3>
          <p>A green screen shows the token, the worker&apos;s name and the dish, and a slip prints if a printer is connected. A second scan in the same session shows a red screen with the details of the first meal.</p>
          <h3>4. Serve</h3>
          <p>At the counter, the server&apos;s screen lists the tokens waiting. Tapping a token, or typing it, marks the meal as handed over, so the canteen knows how many meals were claimed and how many were actually served.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <div className="space-y-28">
          <FeatureRow eyebrow="Workers" title="The same people as payroll and attendance" text="Canteen workers are the employees already in payroll, with their phone, CNIC and department. Each gets a fingerprint id from the reader, the same one attendance uses, and a meal account that is made on their first meal or for everyone at once."
            bullets={["One employee record for attendance, payroll and meals", "Manual lookup by name, phone or CNIC when the reader fails", "Meal account per worker with a statement"]}
            shot={SHOTS.attendance} caption="Attendance" />
          <FeatureRow flip eyebrow="Accounts" title="Subsidy and deductions in the books" text="Each meal is recorded at its menu price. The worker's share sits on their account until payroll clears it, and the company's share is booked as a staff meals expense. Cancelling a meal with a reason reverses both shares and frees the dish count."
            bullets={["Worker share as a receivable, cleared by payroll", "Company share as a staff meals expense", "Meal reports by day, session, dish and department, with CSV"]}
            shot={SHOTS.finance} caption="Finance" />
        </div>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Running it" title="Hardware and plans for a canteen" />
        <GuideText className="mx-0 mt-8">
          <p>Each kiosk is a PC or tablet with a keyboard-style fingerprint or card reader, set up from the device setup page as a Canteen kiosk; the counter is a second screen set up as a Canteen counter. A thermal printer for token slips is optional. Several kiosks per site are fine, and each site is a branch with its own sessions and plans. The desktop app is on the <Link href="/download" className={GUIDE_LINK}>download page</Link>; the kiosk keeps taking meals with the internet down and syncs them later, much as the till does in the <Link href="/offline-pos-system" className={GUIDE_LINK}>offline guide</Link>.</p>
          <p>The canteen module uses employees from payroll, so it belongs with the Business plan, which also covers attendance and up to 20 branches. Prices in rupees and dollars are on the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link>, and the {TRIAL_DAYS}-day trial runs on Business, so the whole canteen can be tested with real workers before you pay. For a site visit or a demo with your own reader, <Link href="/contact" className={GUIDE_LINK}>message us</Link>.</p>
        </GuideText>
        <ul className="mt-10 grid gap-5 sm:grid-cols-2">
          {[{ icon: Building2, title: "Several sites", text: "Each site is a branch with its own meal sessions, plans and kiosks, and one report across all of them." }, { icon: Printer, title: "Slips optional", text: "The token shows on screen either way; a slip prints when a printer is reachable." }].map((c) => (
            <li key={c.title} className={`flex gap-4 p-6 ${CARD}`}>
              <span className={TILE_ORANGE}><c.icon className="h-6 w-6" /></span>
              <div><h3 className="font-bold text-[#0B1F3A]">{c.title}</h3><p className="mt-2 text-[15px] leading-relaxed text-slate-600">{c.text}</p></div>
            </li>
          ))}
        </ul>
      </Section>

      <Section tone="tint">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About the canteen system" text="Readers, rules, subsidy and payroll." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Serve one lunch with no coupons" text={`Switch on the canteen module, add a few workers and scan the first meal. ${TRIAL_DAYS} days free on Business, no card.`} secondary={{ href: "/contact", label: "Book a site demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
