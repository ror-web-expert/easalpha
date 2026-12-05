import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { Banknote, Bike, CloudOff, MapPin, Navigation, UserPlus } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, PhoneFrame, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "restaurant-delivery-software";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Restaurant delivery management software", description: "Restaurant delivery management software: delivery zones and charges, a rider app with status steps, cash on delivery per rider and the float settled per shift.", path: `/${SLUG}` });

const FAQ = [
  { q: "What does restaurant delivery management software do?", a: "It takes a delivery order from the till or your website to the customer's door and back to the cash drawer. In EasAlpha that means a delivery zone and charge from the address, a rider assigned at the till, the rider's status steps on their phone, the cash they collect, and a settlement when they hand it in." },
  { q: "Is there a rider app?", a: "Yes. Riders install it from a link on their phone, with no app store. The owner gives each phone a pairing code once, and the rider signs in with a PIN. It lists the rider's deliveries with Navigate and Call buttons and the next status to tap." },
  { q: "Can I see where my riders are on a live map?", a: "No, there is no live map. When the rider allows location, the phone records where they were each time they tap a status, and the admin shows when each rider was last seen. The delivery board shows every delivery of the day with its rider and status." },
  { q: "How is cash on delivery handled?", a: "When a rider taps Delivered on an unpaid order they enter the cash collected, with one-tap Exact and Nothing buttons. At settlement the Rider Vault adds up the cash still owed on their delivered orders plus any float they hold, the cashier counts what they hand in, and any shortfall is recorded and shows in the admin notifications." },
  { q: "Does the rider app work without signal?", a: "Yes. Every status tap is saved on the phone first with the time it happened and sent when signal returns, in order. A rider who delivers in a basement with no signal does not lose the Delivered tap or the cash figure." },
  { q: "Can I use part-time or one-off riders?", a: "Yes. A temporary rider can be added for one order, a set number of orders, the rest of today or a set number of hours, and expires by itself. You choose whether a temporary rider may collect cash." },
  { q: "Which plan has delivery and riders?", a: `Riders, zones and the rider app are on Pro (Rs 4,999 or $39 a month) and Business (Rs 8,999 or $69). Foodpanda orders by webhook are on Business. Every plan has a ${TRIAL_DAYS}-day free trial, no card.` },
];

const POINTS = [
  { icon: MapPin, tile: TILE_ORANGE, title: "Zones by area name", text: "Each zone lists the areas it covers, with a delivery charge, a minimum order and an estimated time. The till matches the customer's area and city and fills in the charge before the order is placed." },
  { icon: UserPlus, tile: TILE_NAVY, title: "Assign at the till", text: "The cashier picks a rider for the delivery order. The rider turns busy, their phone gets a push alert if they switched alerts on, and they become available again once their last open delivery is done." },
  { icon: Bike, tile: TILE_ORANGE, title: "Status steps on the phone", text: "Picked up, On the way, Arrived, Delivered or Failed. Failed always asks for a reason. Picked up marks the order dispatched; the cashier still closes it at the till." },
  { icon: Navigation, tile: TILE_NAVY, title: "Navigate and call", text: "Navigate opens Google Maps directions to the saved pin or the typed address. Call rings the customer, for riders you allow to see phone numbers." },
  { icon: Banknote, tile: TILE_ORANGE, title: "Cash per rider", text: "The rider app shows the cash to hand in and the float held. Each rider is settled at shift end in the Rider Vault, and any over or short is posted to the cash account." },
  { icon: CloudOff, tile: TILE_NAVY, title: "Works without signal", text: "Status taps queue on the phone with their real time and go to the server in order when signal returns. A tap the shop already changed is reported, not applied twice." },
];

export default function RestaurantDeliverySoftwarePage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Restaurant delivery software" title="Restaurant delivery management software, from address to cash in the drawer"
        text="Delivery zones with charges, riders assigned at the till, a rider app for status steps and cash collected, and a settlement at shift end that shows who owes what. No commission on your own deliveries."
        visual={<div className="relative min-w-0"><PhoneFrame shot={SHOTS.rider} sizes="250px" priority /><HeroChip icon={Bike} title="Rider app" text="install from a link" className="absolute -left-2 bottom-10 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="The problem" title="Delivery is where cash goes missing" />
        <GuideText className="mx-0 mt-8">
          <p>A restaurant that delivers with its own riders runs a small logistics business beside the kitchen. Orders come in by phone, from the website and from aggregators. Each one needs an address, a delivery charge, a rider, and on most orders in Pakistan, cash collected at the door. At the end of the night every rider comes back with a pocket of notes, and someone has to work out whether it is the right amount.</p>
          <p>Without software that work happens on a notepad. The charge depends on who took the call, nobody knows which rider has which order, and the settlement is an argument. Delivery management software fixes the parts that cost money: the right charge every time, a record of who took what and when, and a cash figure per rider that the till already knows before the rider walks in.</p>
          <p>EasAlpha does this inside the same POS that runs the counter and the kitchen, so a delivery order is an ordinary order with a delivery record attached. This page covers what it does and what it does not. The rest of the product is on the <Link href="/features" className={GUIDE_LINK}>features page</Link>.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="How it works" title="Six parts of delivery management" text="From the address on the order to the cash at the end of the shift." />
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
          <FeatureRow eyebrow="Delivery board" title="Every delivery of the day on one screen" text="The delivery board lists each delivery order of the business day with its rider, zone, charge and status, filtered by status or rider. Orders can also be filtered by rider in the orders list. A delivery's history keeps every step with its time and who made it, so a late order can be traced."
            bullets={["Assign or unassign a rider while the order is open", "Changes to the address or charge follow the delivery", "Voiding the order marks its delivery failed"]}
            shot={SHOTS.orders} caption="Orders, filtered by rider" />
        </div>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="The rider's phone" title="What the rider sees and taps" />
        <GuideText className="mx-0 mt-8">
          <h3>Install and sign in</h3>
          <p>The rider opens a link on their phone and adds the app to the home screen; it is a web app, so no app store is involved. The owner pairs the phone once with a code from the admin, then the rider signs in with their PIN. They can turn on a push alert so the phone buzzes when a delivery is assigned.</p>
          <h3>The list of deliveries</h3>
          <p>Deliveries are grouped by status. Each card shows the order number, the customer, the address, whether it is cash on delivery or already paid, and the delivery charge. Buttons for Navigate and Call sit under the address, and the next status steps sit at the bottom.</p>
          <h3>Delivered and Failed</h3>
          <p>Delivered on a cash order asks how much was collected, with Exact and Nothing buttons for the usual cases. Failed asks for a reason such as &quot;customer not home&quot;. Both reach the till and the admin as soon as the phone has signal.</p>
          <h3>Location, honestly</h3>
          <p>If the rider allows location, the phone records where it was at each status tap. That is a point per step, not live tracking, and there is no map view of riders today. The admin shows when each rider was last seen in the app. Customers who ordered from your website see the order move to On the way when the rider leaves.</p>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Cash and float" title="Settle each rider in a minute" />
        <GuideText className="mx-0 mt-8">
          <p>Some restaurants give riders a float for change or fuel. The Rider Vault records each movement: issue, return, spend (which becomes an expense with a category) and adjust, with a statement and running balance per rider.</p>
          <p>At the end of the shift a manager or cashier with the permission opens Settle in the Rider Vault. It shows the delivered orders not yet settled, the cash still owed on them, and the float held, so the amount to hand in is already worked out. They enter what was handed in. Cash for orders still unpaid is taken as their payment then, and an order the cashier already paid at the till when the rider handed its cash over is not counted again, and any difference is posted as over or short, and a shortfall shows in the admin notifications with the rider&apos;s name.</p>
          <p>Rider commission rules sit in payroll, next to waiters and cashiers, and rider reports export to PDF.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Plain answers" title="What delivery management does not include" />
        <GuideText className="mx-0 mt-8">
          <p>There is no live GPS map of riders, no automatic route planning across several orders, and no automatic assignment: a person picks the rider. Zones match by area names in the address rather than by drawing shapes on a map, which suits cities where customers write their area and block. Delivered never closes the order by itself, on purpose: the cashier closes it once the money is in.</p>
          <p>Orders from your own ordering website arrive at the till without commission, and on Business, Foodpanda orders arrive by webhook with their commission percentage recorded, so all delivery orders share one board. Fast food and pizza shops do most of their delivery trade this way; the <Link href="/fast-food-pos-system" className={GUIDE_LINK}>fast food POS guide</Link> and the <Link href="/pizza-pos-system" className={GUIDE_LINK}>pizza POS guide</Link> show the rest of their day, and a delivery-only kitchen should read the <Link href="/cloud-kitchen-pos" className={GUIDE_LINK}>cloud kitchen guide</Link>.</p>
          <p>Delivery, riders and zones are on the Pro and Business plans; see the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link>. Install the till from the <Link href="/download" className={GUIDE_LINK}>download page</Link>; the rider app needs no download at all.</p>
        </GuideText>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About delivery and riders" text="The rider app, tracking, cash and plans." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Pair your first rider today" text={`Add a delivery zone, pair a rider's phone with a code and send a test delivery from the till to the door. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/contact", label: "Book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
