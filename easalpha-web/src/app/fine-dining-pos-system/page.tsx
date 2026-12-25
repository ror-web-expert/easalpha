import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { CalendarCheck, ChefHat, ConciergeBell, LayoutGrid, Split, Tablet } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "fine-dining-pos-system";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Fine dining POS system for table service", description: "Fine dining POS system for full service restaurants: floor plan, waiters on tablets, service charge, tips, split bills and reservations with deposits.", path: `/${SLUG}` });

const FAQ = [
  { q: "What is a full service restaurant POS?", a: "It is a POS built around tables rather than a queue. Orders belong to a table and a waiter, stay open while the guests eat, can be added to through the meal, and are paid at the end, often split between several people and with a service charge and a tip. EasAlpha handles all of that on its Pro and Business plans." },
  { q: "Can waiters take orders on a tablet at the table?", a: "Yes. A tablet is paired to the branch with a code and signed in by the waiter. The waiter opens the table, adds the order and sends it to the kitchen. A waiter's login does not take payment by default; if your rules allow it, a manager approves with a PIN." },
  { q: "How do reservations and deposits work?", a: "A reservation records the guest, phone number, party size, time and table, and the system refuses a second booking on the same table for an overlapping time. A deposit is recorded on the guest's customer account, a WhatsApp reminder goes out about two hours before, and on arrival the reservation is seated onto the table. No-shows are marked as such." },
  { q: "Can I add a service charge and accept tips?", a: "Yes. A service charge can be added to dine-in orders as a percentage or a fixed amount, and tips are recorded on the payment. Tips can then be shared with staff through payroll, and commission rules can pay waiters on what they sell." },
  { q: "Does it support course firing?", a: "Not yet. EasAlpha does not hold a main course until you fire it. Orders go to the kitchen stations when they are sent, so many full-service restaurants send starters first and add the mains to the same table order when the table is ready, which reaches the kitchen as a new ticket." },
  { q: "Can the bill be split between guests?", a: "Yes. One bill can be paid in several parts, each with its own amount and method, so three guests can pay their shares by cash, card and wallet. Each part is recorded on the order and shows on the receipt. Splitting by item, with each guest's dishes moved to a separate bill, is not available; the cashier works out each share and takes it as a part payment." },
  { q: "Does it work for restaurants outside Pakistan?", a: "Yes. Choose any three-letter currency, set your own VAT or sales tax and service charge, and pay in US dollars from $13.87 a month. FBR and PRA invoicing applies only to branches in Pakistan." },
];

const POINTS = [
  { icon: LayoutGrid, tile: TILE_ORANGE, title: "Floor plan", text: "Floors and sections such as the main hall and the terrace, each table placed where it stands with its seats and status, so the host sees free, seated and billing tables at a glance." },
  { icon: Tablet, tile: TILE_NAVY, title: "Waiters on tablets", text: "Each waiter signs in on a tablet and takes the order at the table. The order belongs to the waiter, which feeds the order-taker report and any commission you pay." },
  { icon: Split, tile: TILE_ORANGE, title: "Running bills and part payments", text: "Each table keeps one running bill through the meal, and at the end it can be paid in several parts, by cash, card or wallet, until nothing is left to pay." },
  { icon: ConciergeBell, tile: TILE_NAVY, title: "Service charge and tips", text: "A service charge on dine-in orders as a percentage or a fixed amount, tips recorded on the payment, and tips shared to staff through payroll." },
  { icon: CalendarCheck, tile: TILE_ORANGE, title: "Reservations with deposits", text: "Bookings per table and time with a clash check, a deposit held on the guest's account, a WhatsApp reminder before the visit and seating straight onto the table." },
  { icon: ChefHat, tile: TILE_NAVY, title: "A calm pass", text: "Starters, grill and pastry each see their own tickets with timers. A change after sending arrives as a CHANGED ticket and a cancellation as CANCELLED, so nothing is cooked twice." },
];

export default function FineDiningPosSystemPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Fine dining POS system" title="A fine dining POS system that keeps the floor and the pass in step"
        text="Table service runs on timing and trust: the right table, the right waiter, the right dish and a bill that is correct the first time. EasAlpha gives you a floor plan, waiters on tablets, reservations with deposits, service charge and tips, part payments and kitchen tickets that show exactly what changed."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.kitchen} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={ConciergeBell} title="Table service" text="from booking to the bill" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="What a full service restaurant needs" title="Long meals, many hands, one bill" />
        <GuideText className="mx-0 mt-8">
          <p>A full-service restaurant does not sell to a queue. A table of six arrives at eight, orders drinks, then starters, then mains, asks for one more bottle of water and finally wants the bill split three ways. Over two hours that one order is touched by a host, two waiters, the kitchen and the cashier. Each hand-over is a chance for a dish to be missed, made twice or left off the bill.</p>
          <p>Guests at this level notice small mistakes. A booking that was not written down, a main that arrives before the starter plates are cleared, a service charge added twice: each of these costs more than the price of the meal, because the guest does not come back. The owner, meanwhile, needs to know which waiters sell well, how many covers each night brings and whether the deposit taken last week was ever used.</p>
          <p>EasAlpha keeps every one of those hand-overs on the same table order. The table, the waiter, the items, the changes, the service charge, the tip and the payments all sit on one record that the floor, the kitchen and the office see at the same time. It is the same product that runs cafes and fast food counters, set up for table service. The full list of what it does is on the <Link href="/features" className={GUIDE_LINK}>features page</Link>.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="On the floor" title="Six things a full service restaurant POS must handle" text="Each is part of the Pro and Business plans today." />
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
          <FeatureRow eyebrow="Tables" title="The floor as it really is" text="Draw each floor with its tables where they stand, give every table a code, a seat count and a location. The status of each table shows on the till, so the host can seat a walk-in without walking the room. Every table also gets a QR card, so guests can call the waiter or ask for the bill from their phone if you switch it on."
            bullets={["Floors, table codes, seats, location and status", "A running bill per table, opened from the till or a tablet", "Call waiter and ask for bill requests from the table's QR card"]}
            shot={SHOTS.till} caption="Till with tables" href="/table-management-system" hrefLabel="How table management works" />
          <FeatureRow flip eyebrow="Kitchen" title="Tickets that say exactly what changed" text="Each dish belongs to a station, so the grill sees the steaks and the pastry section sees the desserts. Every ticket has a timer that turns amber, then red. When a waiter adds a side or removes an item after the order was sent, the station gets a CHANGED ticket with the difference, and a cancelled dish arrives as CANCELLED. If a screen fails, the ticket prints on the station's printer."
            bullets={["Stations with their own screen or printer", "CHANGED and CANCELLED tickets with the difference", "Bump to clear a ticket when it leaves the pass"]}
            shot={SHOTS.kitchen} caption="Kitchen display" href="/kitchen-display-system" hrefLabel="How the kitchen display works" />
          <FeatureRow eyebrow="The bill" title="A bill that is right the first time" text="The service charge is added to dine-in orders by the rule you set, as a percentage or a fixed amount. The bill can be paid in several parts across cash, card, bank transfer and wallets, one share per guest. Discounts beyond a cashier's limit need a manager PIN, and a reprint is marked DUPLICATE. At the end of the night, the Grand Report shows sales, service charge, tax, discounts and payments, and the order-taker report shows what each waiter sold."
            bullets={["Service charge as a percentage or a fixed amount", "Split payment in shares, tips on the payment", "Order-taker report and commission rules for waiters"]}
            shot={SHOTS.grand} caption="Grand Report" />
        </div>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Running it" title="Setting up table service" />
        <GuideText className="mx-0 mt-8">
          <h3>1. Draw the floor</h3>
          <p>Add each floor or section, then each table with its code and number of seats, and place it on the plan. Print the QR cards if you want guests to call the waiter from their phones. The <Link href="/qr-menu-ordering" className={GUIDE_LINK}>QR ordering guide</Link> explains what guests can and cannot do from the card.</p>
          <h3>2. Add the waiters and their tablets</h3>
          <p>Create a login for each waiter with the permissions you want them to have: take orders, but not discounts or payments, for example. Pair each tablet with a 24-hour code. Tablets print through the counter PC, so they need no printer of their own. Set the service charge rule and decide whether tips are shared in payroll.</p>
          <h3>3. Set the stations and the reservation book</h3>
          <p>Give each dish a station and each station a screen or a printer. Open the reservation book and take the first bookings, with a deposit where you ask for one; deposits sit on the customer&apos;s account, so customer accounts need to be switched on.</p>
          <h3>4. Install the till and choose a plan</h3>
          <p>Install the desktop till from the <Link href="/download" className={GUIDE_LINK}>download page</Link> at the cashier&apos;s desk. It keeps working when the internet drops and syncs when the line returns. Tables, the kitchen display and inventory with recipes start on Pro; payroll with shared tips, loyalty and more branches are on Business. See the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link> for both in rupees and dollars, with no per-order fees and {TRIAL_DAYS} days free on every plan.</p>
          <h3>What is not there yet</h3>
          <p>Course firing, where a main course waits on the kitchen screen until the waiter fires it, is not built. Send each course as it is wanted instead: the starters with the first order, the mains added to the same table later.</p>
        </GuideText>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About EasAlpha for fine dining" text="Tables, tablets, reservations and the bill." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Lay out your floor in an afternoon" text={`Add your tables, pair a tablet and send a test order to the kitchen screen before service. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/contact", label: "Book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
