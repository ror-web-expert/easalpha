import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { BellRing, CalendarClock, LayoutGrid, QrCode, Receipt, Tablet, Users } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "table-management-system";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Restaurant table management system and bookings", description: "Restaurant table management system with a floor plan, table status, QR ordering, service charge, split payments and reservations with deposits and reminders.", path: `/${SLUG}` });

const FAQ = [
  { q: "What does a restaurant table management system do?", a: "It keeps track of every table: where it is, how many it seats, whether it is free, occupied, reserved or waiting for the bill, and which open order belongs to it. In EasAlpha the table status follows the orders, so the floor is always up to date without anyone changing it by hand." },
  { q: "Can guests book a table in advance?", a: "Yes. Staff take a reservation with the guest's name, phone, party size, time and table. The table list shows only tables free for that time, a table cannot be booked twice for overlapping times, and the guest gets a WhatsApp confirmation and a reminder two hours before." },
  { q: "Can I take a deposit for a booking?", a: "Yes, when customer accounts are switched on. The deposit is received by cash, card or wallet and held on the customer's account, and it is applied when the bill is paid. The reservations screen shows the deposits currently held." },
  { q: "Can waiters take orders on a tablet?", a: "Yes. An order taker signs in to the till app on a tablet with a PIN, picks the table and sends the order to the kitchen. If their role cannot take payments, a manager's PIN settles the bill. The order taker report shows each person's orders, and commission rules can pay them per order, per item or as a percent of sales." },
  { q: "Can guests split the bill?", a: "Yes. The payment screen takes a part payment and keeps the rest due, so each guest can pay their share by cash, card or wallet, and the order closes when the last share is paid." },
  { q: "Can I move a party to another table or merge two tables?", a: "Moving an open order to a free table, merging two tables into one bill and assigning a waiter to a table are built into the server but are not yet buttons on the till. If your floor depends on them, tell us before you start." },
];

const POINTS = [
  { icon: LayoutGrid, tile: TILE_ORANGE, title: "Floors and a floor plan", text: "Ground floor, roof, family hall: each floor with its own tables. Drag tables into place on the plan, resize them, and set code, seats and location for each." },
  { icon: Users, tile: TILE_NAVY, title: "Status that follows the orders", text: "Available, occupied, reserved, bill requested and maintenance. Occupied and available follow the open orders; reserved and maintenance can be set by hand." },
  { icon: Receipt, tile: TILE_ORANGE, title: "A running bill per table", text: "Tap an occupied table on the till and its running order opens. Add a second round, send it to the kitchen, and pay when the guests are ready." },
  { icon: QrCode, tile: TILE_NAVY, title: "QR card on every table", text: "Guests scan, order, call the waiter or ask for the bill. The cashier accepts the order, the kitchen sees it, and the table's bill keeps running." },
  { icon: Tablet, tile: TILE_ORANGE, title: "Order takers on tablets", text: "Waiters take orders at the table on a tablet with their own PIN, and every order records who took it for the order taker report and commission." },
  { icon: CalendarClock, tile: TILE_NAVY, title: "Reservations with deposits", text: "Bookings with party size, table, deposit, WhatsApp confirmation and a reminder two hours before. Seating the party opens the table's order." },
];

export default function TableManagementSystemPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Restaurant table management system" title="A restaurant table management system for the floor, the till and the bookings"
        text="A full dining room needs to know which tables are free, which are waiting for food and which are waiting for the bill. EasAlpha keeps a floor plan whose status follows the orders, opens a table's running bill in one tap, takes QR orders and waiter orders from tablets, and books tables ahead with deposits and WhatsApp reminders."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.till} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={BellRing} title="Bill requested" text="table 7, from the QR card" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="Why tables need a system" title="The floor changes every few minutes" />
        <GuideText className="mx-0 mt-8">
          <p>On a busy evening a dining room is a moving puzzle. A family of eight walks in without a booking, table 4 has asked for the bill twice, table 9 ordered a second round that never reached the kitchen, and the couple who booked for nine o&apos;clock are at the door while their table is still eating dessert. A paper chart and a waiter&apos;s memory hold this together until the night it does not.</p>
          <p>A restaurant table management system keeps the whole floor in one place: the tables and their seats, the order on each one, the bill, the requests from guests and the bookings still to come. In EasAlpha these are part of the same till that rings up takeaway and delivery, so a dine-in order is an order like any other, with the kitchen display, the receipt, the tax invoice and the stock deduction that go with it. Everything else the till does is on the <Link href="/features" className={GUIDE_LINK}>features page</Link>.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="On the floor" title="Six things table service needs from a POS" text="Tables and dine-in are on the Pro and Business plans." />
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
          <FeatureRow eyebrow="At the till" title="Pick a table, open its bill" text="For a dine-in order the cashier picks a table. The table picker shows every table with its seats and status; a free table starts a new order, and an occupied one opens the running order on it. Add items, send them to the kitchen and come back for the next round. Service charge is added automatically, as a percent or a fixed amount, to the order types you choose."
            bullets={["Tables with code, seats and live status on the till", "Service charge per order type, shown on the bill", "Tips added at payment and shared to staff in payroll"]}
            shot={SHOTS.till} caption="Till" />
          <FeatureRow flip eyebrow="Orders" title="Every table's order, from every source" text="Dine-in orders from the till, from waiters' tablets and from QR cards land in the same order list, with their table, status and payment. Filter by type and status to see what is still open at the end of the night, and close the day only when every table has paid."
            bullets={["Orders list with status, type and payment filters", "QR orders wait for a cashier to accept them", "Day close checks that no order is left open"]}
            shot={SHOTS.orders} caption="Orders list" />
        </div>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Guests and bills" title="QR requests, split bills and the service charge" />
        <GuideText className="mx-0 mt-8">
          <h3>QR ordering at the table</h3>
          <p>Every table has a QR card printed from the admin panel. A guest scans it, sees the menu and orders; the order waits for a cashier to accept it, then goes to the kitchen like one the cashier punched. Guests can also tap Call waiter or Ask for bill, and the till shows the request with the table number. The guide to <Link href="/qr-menu-ordering" className={GUIDE_LINK}>QR menu ordering</Link> goes through it step by step.</p>
          <h3>Splitting the bill</h3>
          <p>When a table pays separately, the payment screen takes a part payment and leaves the rest due, and each share can be paid by its own method: cash, card, bank transfer, and in Pakistan JazzCash, EasyPaisa or Raast. The order stays open until the last share is paid. One payment can also be split across methods for a guest who pays half in cash and half by card.</p>
          <h3>Service charge and tips</h3>
          <p>The service charge is a setting under Charges and Tax: a percent or a fixed amount, applied to the order types you choose, usually dine-in only. It shows as its own line on the bill and posts to its own income account. Tips are added at payment, held for the staff and shared in the monthly payroll run.</p>
          <h3>The kitchen side</h3>
          <p>Each dish goes to its station, with the table number on the ticket and a timer that turns amber, then red. A change after the order was sent prints or shows as CHANGED, so the kitchen does not cook the old version. The <Link href="/kitchen-display-system" className={GUIDE_LINK}>kitchen display system guide</Link> has the details.</p>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Reservations" title="A table reservation system with deposits and reminders" />
        <GuideText className="mx-0 mt-8">
          <p>Reservations live in the admin panel under Customers, which runs in a browser on the front-desk PC or a tablet. A booking has the guest&apos;s name or a saved customer, a phone number, the party size, the start time and how long they will stay (90 minutes unless you change it), a table, notes such as a birthday cake or a high chair, and an optional deposit.</p>
          <p>The table list shows only tables free for that time, and a table cannot be booked twice for overlapping times. When the booking is saved the guest gets a WhatsApp confirmation with the day, time and party size, and a reminder goes out two hours before. The day&apos;s view shows bookings, who is seated now, the covers expected and the deposits held.</p>
          <p>A deposit is received by cash, card or wallet and held on the customer&apos;s account, so it is not counted as a sale until the bill is paid. When the party arrives, Seat opens a dine-in order on the table, ready for the waiter. A booking moves from booked to confirmed, seated and completed, or ends as a no-show or a cancellation, and each change is logged. There is no waitlist for walk-ins yet.</p>
          <p>Deposits use the customer account, the same one that holds khata balances; the guide to <Link href="/customer-khata-app" className={GUIDE_LINK}>customer khata</Link> explains how those accounts work.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Getting started" title="From an empty floor to the first seated table" />
        <GuideText className="mx-0 mt-8">
          <h3>1. Draw the floor</h3>
          <p>Add your floors, then your tables with code, seats and location. Drag them into place on the floor plan so they match the room, and print a QR card for each one.</p>
          <h3>2. Set charges and tax</h3>
          <p>Set the service charge and the order types it applies to, your tax rates, and the payment methods you take.</p>
          <h3>3. Pair the till and tablets</h3>
          <p>Install the till from the <Link href="/download" className={GUIDE_LINK}>download page</Link> on the counter, pair tablets for the waiters, and give each order taker a PIN.</p>
          <h3>4. Choose a plan</h3>
          <p>Tables, QR ordering and the kitchen display are on Pro and Business; see the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link> for both in rupees and dollars, with no per-order fees.</p>
        </GuideText>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About tables and reservations" text="Bookings, deposits, tablets, split bills and moving tables." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Set up your floor tonight" text={`Add your tables, print the QR cards and seat a test table on the till. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/contact", label: "Book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
