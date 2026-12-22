import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { Bell, ChefHat, Megaphone, Printer, Split, Ticket, Timer } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { PLANS, TRIAL_DAYS, formatMoney } from "@/components/site/site-helpers";

const SLUG = "kitchen-order-ticket-system";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "KOT: kitchen order ticket system for restaurants", description: "Kitchen order ticket system: one KOT per station the moment an order is placed, printed or on a screen, with changed and cancelled tickets, timers and tokens.", path: `/${SLUG}` });

const pro = formatMoney(PLANS[1].pricePkrMinor, "PKR");

const FAQ = [
  { q: "What is a kitchen order ticket, or KOT?", a: "A kitchen order ticket is the slip the kitchen works from: the order's number, its type, the table or token, the waiter, and each item with its quantity, size, add-ons and any note. In EasAlpha a KOT is written the moment an order is placed, one per station, and the same ticket is what the kitchen screen shows and the kitchen printer prints." },
  { q: "Can one order produce several tickets?", a: "Yes, and it usually should. Every product belongs to a station, such as Grill, Tandoor, Fryer or Drinks. An order with a karahi, four naans and a lassi becomes three tickets on three screens or printers, each showing only its own lines, with the same order number on all three so the pass can bring them together." },
  { q: "Do printed KOTs work when the internet is down?", a: "Yes. The till prints kitchen tickets straight to an ESC/POS printer on USB or the network, and that works with no internet. The kitchen display needs the connection to the server, so during an outage stations work from the printed ticket and the till keeps selling throughout." },
  { q: "What happens when a table changes an order that is already in the kitchen?", a: "The station gets a CHANGED ticket that shows what is different, and a cancelled order produces a CANCELLED ticket. The original lines stay visible, so a plate already on the grill is not made twice and nothing is quietly replaced." },
  { q: "Does the ticket show modifiers and deal items?", a: "Yes. Each line carries its quantity, the size or variant, the add-ons chosen and any kitchen note the cashier or waiter typed. A deal is broken into its items, so the kitchen sees two burgers and a fries rather than the name of a meal." },
  { q: "Where do the orders come from?", a: "The till, the order-taker tablet on the floor, QR table orders, your own ordering website and, on Business, Foodpanda all reach the same stations the same way. The kitchen does not need to know where an order came from, only what to make and for which table or token." },
  { q: "Which plan includes the kitchen screen and token screen?", a: `Pro (${pro} a month) and Business. Printed kitchen tickets from the till's printer are on every plan. Kitchen displays, token screens and order-taker tablets do not count as tills, so adding screens does not move you up a plan.` },
];

const PARTS = [
  { icon: Split, tile: TILE_ORANGE, title: "One ticket per station", text: "Every product belongs to a station. When an order is placed it splits at once into one KOT per station, each with the order number, type, table or token, the waiter's name and only that station's lines." },
  { icon: Ticket, tile: TILE_NAVY, title: "Everything the cook needs on the slip", text: "Quantity, size or variant, the add-ons chosen and the note typed at the till. Deals are broken into their items. Nothing has to be read back from the cashier." },
  { icon: Printer, tile: TILE_ORANGE, title: "Printed or on a screen, or both", text: "A station can have a kitchen printer, a tablet or TV screen, or a printer as the fallback behind a screen. Printing from the till works with no internet; the screen needs the connection." },
  { icon: Bell, tile: TILE_NAVY, title: "Changed and cancelled tickets", text: "Edit an order that is already in the kitchen and the station gets a CHANGED ticket. Cancel it and the station gets a CANCELLED ticket. The old lines stay in view, so nothing is made twice." },
  { icon: Timer, tile: TILE_ORANGE, title: "Timers that turn amber, then red", text: "Each ticket on the screen shows how long it has waited against a target you set, amber at half of it and red when it passes, so the pass sees trouble before a server has to ask." },
  { icon: Megaphone, tile: TILE_NAVY, title: "Bump, and the token follows", text: "Bump clears the ticket from the station. When every station has bumped an order it is ready, and the token screen in the dining room moves its number to Ready with a sound." },
];

export default function KitchenOrderTicketSystemPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Kitchen order ticket system" title="A kitchen order ticket system that sends each station only its own work"
        text="A KOT system should take the order from the till, the tablet, the table QR or the website and put the right lines in front of the right cook, on paper or on a screen, the moment the order is placed. EasAlpha does that, flags every change, times every ticket and tells the guest when it is ready."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.kitchen} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={ChefHat} title="Per station" text="one ticket each, at once" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="What a KOT is for" title="The ticket is the contract between the counter and the kitchen" />
        <GuideText className="mx-0 mt-8">
          <p>In a restaurant that runs on shouted orders and handwritten slips, the kitchen is always one question behind: was that two naans or three, which table wanted the extra raita, did the cashier say no onions. A kitchen order ticket system removes the question. The order the cashier or waiter took is the order the kitchen sees, line by line, with the table or token number on it, and the time it arrived.</p>
          <p>The second thing a restaurant ticket system has to do is split the work. A busy kitchen is several stations, and a grill cook does not need to read about drinks. EasAlpha writes one ticket per station the moment an order is placed, so the grill, the tandoor and the drinks counter each see only their part, all under the same order number. The ticket is the same object whether it goes to a kitchen printer or a kitchen screen, which is why a station can have either, or a printer behind a screen for the night the internet drops. The <Link href="/kitchen-display-system" className={GUIDE_LINK}>kitchen display guide</Link> covers the screens themselves; this page is about the tickets that feed them, and the full product is on the <Link href="/features" className={GUIDE_LINK}>features page</Link>.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="How it works" title="Six things a restaurant order ticket system should get right" text="Each one is on the product today." />
        <ul className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {PARTS.map((f, i) => (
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
          <FeatureRow eyebrow="From the till" title="Placed at the counter, in the kitchen a second later" text="The cashier takes the order on the till, with sizes, add-ons and a note for the kitchen if the guest asks. The moment it is placed, each station's ticket is written and sent: to the station's screen over a connection that stays open, and to its printer if it has one. A deal is broken into its items on the ticket, so the fryer sees fries and the grill sees the burger."
            bullets={["One KOT per station, with order number, type, table or token and waiter", "Lines with quantity, variant, add-ons and note", "Printed tickets from the till's own printer with no internet"]}
            shot={SHOTS.till} caption="Till" href="/offline-pos-system" hrefLabel="What works offline" />
          <FeatureRow flip eyebrow="At the pass" title="Timers, changes and the bump" text="On the kitchen screen each ticket carries a timer that turns amber at half your target time and red when it passes. If the cashier edits an order already sent, the station gets a CHANGED ticket with the old lines still visible; a cancelled order sends a CANCELLED ticket. The cook bumps a ticket when it is done, and when every station has bumped, the order is ready and the token screen in the dining room says so."
            bullets={["Timers with amber and red thresholds", "CHANGED and CANCELLED tickets instead of silent edits", "Token screen moves the number to Ready with a sound"]}
            shot={SHOTS.kitchen} caption="Kitchen display" href="/kitchen-display-system" hrefLabel="How the kitchen display works" />
        </div>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Where orders come from" title="Every channel feeds the same tickets" />
        <GuideText className="mx-0 mt-8">
          <p>A KOT system is only useful if every order goes through it. In EasAlpha the till, the order-taker tablet a waiter carries on the floor, a guest ordering from the QR card on the table, your own ordering website and, on the Business plan, Foodpanda all create orders in the same place, and every one of them is split into station tickets the same way. The kitchen sees a dine-in order for table 7, a takeaway with a token number or a delivery for a rider, and treats them alike.</p>
          <h3>Dine-in</h3>
          <p>The ticket carries the table code and the waiter&apos;s name, so when the food is up the pass knows whom to call. Course firing, where a main waits until the waiter fires it, is not built: send each course when it is wanted and it becomes its own ticket. The <Link href="/table-management-system" className={GUIDE_LINK}>table management guide</Link> covers floors, tables and running bills.</p>
          <h3>Takeaway and counter orders</h3>
          <p>The ticket carries the token number that is printed on the guest&apos;s receipt. When the order is bumped at every station, the token screen moves that number to Ready, so the counter does not have to shout.</p>
          <h3>Delivery and online</h3>
          <p>Website, QR and Foodpanda orders are accepted at the till and go to the kitchen like any other. The <Link href="/restaurant-delivery-software" className={GUIDE_LINK}>delivery guide</Link> covers riders and zones, and the <Link href="/qr-menu-ordering" className={GUIDE_LINK}>QR ordering guide</Link> covers the table card.</p>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Setting it up" title="From one long list to a ticket per station" />
        <GuideText className="mx-0 mt-8">
          <h3>1. Name the stations</h3>
          <p>Add the stations for the branch: Grill, Tandoor, Fryer, Drinks, Dessert, or whatever your kitchen is. Give each a screen, a printer, or both.</p>
          <h3>2. Put every product on a station</h3>
          <p>Each product belongs to one station. Import the menu from Excel or CSV with the station in a column, or set it on the product. An add-on that is made somewhere else can still be read on the ticket of the item it belongs to.</p>
          <h3>3. Pair the screens and connect the printers</h3>
          <p>A tablet, a PC or a TV browser becomes a kitchen screen with a 24-hour pairing code from the admin panel; nothing is installed. The desktop till from the <Link href="/download" className={GUIDE_LINK}>download page</Link> prints to USB and network ESC/POS printers and runs a print server that tablets print through.</p>
          <h3>4. Set the target time</h3>
          <p>Enter the minutes a ticket should take. Timers turn amber at half of it and red when it passes, and the Needs Attention list and the owner&apos;s alerts pick up the rest.</p>
          <p>Printed kitchen tickets are on every plan. Kitchen screens and the token screen are on Pro and Business; the plans are side by side on the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link>, and every one starts with {TRIAL_DAYS} days free.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About kitchen order tickets" text="Stations, printers, changes and plans." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Send your first ticket to the kitchen tonight" text={`Add two stations, put the menu on them and place a test order from the till. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/kitchen-display-system", label: "See the kitchen display" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
