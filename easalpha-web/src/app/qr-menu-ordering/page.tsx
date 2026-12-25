import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { Bell, CheckCircle2, EyeOff, QrCode, ReceiptText, Smartphone } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, PhoneFrame, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "qr-menu-ordering";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "QR code menu ordering for restaurants", description: "QR code menu ordering for restaurants: guests scan a table card, order, call a waiter and ask for the bill, and a cashier accepts each order for the kitchen.", path: `/${SLUG}` });

const FAQ = [
  { q: "How does QR code menu ordering work?", a: "Each table has a printed card with its own QR code. A guest scans it with the phone camera and the restaurant's live menu opens in the browser, with no app to install. They pick dishes, sizes and add-ons, type their name and place the order. It reaches the till, and once a cashier accepts it, it goes to the kitchen like any other dine-in order." },
  { q: "Do guests need to download an app?", a: "No. The QR code opens a web page on the guest's phone. There is no sign-up and no login; the code on the card tells EasAlpha which table and which restaurant the guest is at." },
  { q: "Can guests pay from their phone?", a: "Not today. The guest sees the table's running bill on the phone and can press Ask for the bill, but payment is taken at the counter or by the waiter, by cash, card, wallet or any method the till takes." },
  { q: "What stops a prank order from reaching the kitchen?", a: "By default a cashier accepts each QR order before it is sent. The till shows the order with the table and the guest's name, and the cashier can accept it or turn it away with a reason. A restaurant that trusts its tables can switch acceptance off so orders go straight to the kitchen." },
  { q: "What is a QR menu versus a table ordering system?", a: "A QR menu only shows the menu, usually a PDF. A table ordering system lets the guest order from that menu and sends the order to the till and kitchen. EasAlpha's QR cards do the second: the menu is live from your catalogue, with today's prices and only the items you have switched on." },
  { q: "Which plan includes QR table ordering?", a: `QR ordering is part of tables and online ordering, on the Pro and Business plans. Pro is Rs 3,649 or $28.47 a month. The ${TRIAL_DAYS}-day free trial runs on Business, with no card, so you can try QR ordering before you choose.` },
  { q: "Does QR ordering work when the internet is down?", a: "No. The guest's phone has to reach EasAlpha's server, and so does the till to receive the order. The till itself keeps selling offline, so waiters take orders at the counter until the line returns." },
];

const POINTS = [
  { icon: QrCode, tile: TILE_ORANGE, title: "One card per table", text: "Every table gets its own code. The code names the table, so an order arrives already marked Table 7, dine-in, at the right branch, priced at that branch's dine-in prices." },
  { icon: Smartphone, tile: TILE_NAVY, title: "The real menu, not a PDF", text: "Guests see your categories, photos, sizes, modifier groups and deals. Required choices must be picked before an item goes in the cart, and each dish can carry a note for the kitchen." },
  { icon: CheckCircle2, tile: TILE_ORANGE, title: "The cashier accepts first", text: "A new QR order waits on the till's QR screen until a cashier accepts it. Turning one away needs a reason, and only that round is removed when the table already has food on the bill." },
  { icon: Bell, tile: TILE_NAVY, title: "Call waiter, ask for the bill", text: "Two buttons on the guest's screen. Each request pops up on the till with the table code and guest name, and a second tap while one is still open does not create a duplicate." },
  { icon: ReceiptText, tile: TILE_ORANGE, title: "A running bill on the phone", text: "Guests can open the table's bill at any time: every item, the subtotal, discount, service charge, tax and total, and what is still to pay after a part payment." },
  { icon: EyeOff, tile: TILE_NAVY, title: "Switch items off in one place", text: "Menus, categories and single items each have an online switch. Turn off a dish that has run out and it disappears from the QR menu and the website, while staff can still ring it up." },
];

export default function QrMenuOrderingPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="QR menu ordering" title="QR code menu ordering with the cashier still in charge"
        text="A QR card on every table. Guests scan it, order from your live menu, call the waiter or ask for the bill. The order lands on the till for a cashier to accept, then goes to the kitchen, and the table's bill stays open until they pay."
        visual={<div className="relative min-w-0"><PhoneFrame shot={SHOTS.storefrontPhone} sizes="250px" priority /><HeroChip icon={QrCode} title="Scan" text="no app, no sign-up" className="absolute -left-2 bottom-10 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="Why QR ordering" title="Fewer trips to the table, fewer lost orders" />
        <GuideText className="mx-0 mt-8">
          <p>On a busy evening the slowest part of dine-in service is often the wait for someone to take the order. Guests wave, the waiter is at another table, and a second round of drinks never gets ordered. A QR code on the table lets the guest order when they are ready, without waiting, and without the waiter writing anything down.</p>
          <p>Many QR menus stop at showing a PDF of the menu. That helps a little, but the guest still has to call someone over to order. EasAlpha&apos;s QR cards open a live menu that takes the order and sends it to the till, using the same catalogue, prices and kitchen stations as the rest of the system. Nothing is typed twice, and the order is on the same bill as anything the waiter adds.</p>
          <p>It is built for restaurants that still want a person at the counter to see each order. That is why, by default, a cashier accepts every QR order before the kitchen sees it. The rest of the product is on the <Link href="/features" className={GUIDE_LINK}>features page</Link>, and QR cards work with the floor plan described in the <Link href="/table-management-system" className={GUIDE_LINK}>table management guide</Link>.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="What it does" title="Six parts of QR table ordering" text="Each one is switched on per branch in Settings, QR ordering." />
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
        <SectionHeading align="left" eyebrow="The guest's side" title="What happens after the scan" />
        <GuideText className="mx-0 mt-8">
          <h3>1. The menu opens</h3>
          <p>The camera reads the code and the phone opens a page with your logo, the restaurant&apos;s name, the table code and your welcome text. Only the menus and categories you show online appear, and a menu with set hours (a breakfast menu, say) only appears in those hours. Prices are the dine-in prices for that branch.</p>
          <h3>2. The guest builds an order</h3>
          <p>They tap a dish, pick its size and add-ons, and add a note such as &quot;less spicy&quot;. Required modifier groups must be filled before the dish can go in the cart. Deals appear too. The cart shows the subtotal, with a line that says tax and any service charge are added on the bill.</p>
          <h3>3. The order is sent</h3>
          <p>If the branch asks for a name, the guest types one, then places the order. The phone shows its progress and checks every ten seconds: Sent, Accepted, In the kitchen, then On its way. Tapping Place order twice, or a weak signal that resends it, never creates a second order.</p>
          <h3>4. A second round goes on the same bill</h3>
          <p>When the table already has an open order, whether a guest started it or a waiter did at the till, the next round is added to that order rather than starting a new bill. A guest can never push a waiter&apos;s unfinished order to the kitchen: the new round waits for the till.</p>
          <h3>5. Call the waiter, ask for the bill, pay</h3>
          <p>The two request buttons stay at the top of the menu. The table bill shows every item, the totals and what is still to pay. Payment happens at the counter or with the waiter, as before.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <div className="space-y-28">
          <FeatureRow eyebrow="The cashier's side" title="Accept, turn away, or let it through" text="QR orders arrive on the till's QR screen and in the admin panel with the table, the guest's name and every line. The cashier accepts, and the order is sent to its stations; on an order the kitchen already has, the new items go as a CHANGED ticket. Turning an order away asks for a reason, and on a running bill it removes only that round."
            bullets={["Cashier acceptance on by default, switchable per branch", "Waiter calls and bill requests pop up on the till", "Accepted orders go to the kitchen display or ticket printer"]}
            shot={SHOTS.orders} caption="Orders, with QR as a source" href="/kitchen-display-system" hrefLabel="How orders reach the kitchen" />
        </div>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Setting it up" title="From settings to printed cards" />
        <GuideText className="mx-0 mt-8">
          <p>Open Settings, QR ordering and switch it on for the branch. Choose whether the cashier accepts each order first, whether guests give a name, whether they can see the running bill, call a waiter or ask for the bill, and write the welcome line they see at the top of the menu.</p>
          <p>The same screen lists every table with its code. Print all cards at once on A4, three to a row, then cut them out and put them in table stands. If a card is lost or copied, regenerate that table&apos;s code: the old printed card stops working and you print a new one.</p>
          <p>To hide a dish that has run out, switch it off online in the catalogue. It vanishes from the QR menu and your ordering website at the same moment, and the till can still sell it if a waiter needs to. The same switch works for a whole category or menu.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Plain answers" title="What QR ordering does not do yet" />
        <GuideText className="mx-0 mt-8">
          <p>Guests cannot pay on their phone; the bill is settled at the counter or with the waiter. There is no self-order kiosk for walk-in customers. QR ordering needs the internet on both the guest&apos;s phone and the till, so during an outage the till keeps selling offline and staff take orders as usual. Guests order in the language and currency of your menu, which you write yourself.</p>
          <p>QR ordering is on the Pro and Business plans with tables, the kitchen display and the restaurant&apos;s ordering website. Prices in rupees and dollars are on the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link>, and the till to install at the counter is on the <Link href="/download" className={GUIDE_LINK}>download page</Link>. If your guests are mostly regulars at a coffee bar, the <Link href="/cafe-pos-system" className={GUIDE_LINK}>cafe POS guide</Link> shows how QR ordering fits a small counter.</p>
        </GuideText>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About QR menu ordering" text="Apps, payment, pranks and plans." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Print your first QR card today" text={`Switch on QR ordering, print the cards, scan one with your own phone and accept the test order at the till. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/contact", label: "Book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
