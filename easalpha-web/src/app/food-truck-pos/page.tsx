import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { CloudOff, Hash, Layers, MapPin, Printer, Truck, Wallet } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "food-truck-pos";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Food truck POS that works offline all day", description: "Food truck POS on a laptop: sells with no internet all day, prints on a USB printer, numbers tokens at the window and syncs when the truck is back online.", path: `/${SLUG}` });

const FAQ = [
  { q: "Does the food truck POS work with no internet at all?", a: "Yes. The desktop till keeps the menu, prices, staff PINs and open orders on the laptop. It takes orders and cash, prints receipts and kitchen tickets and closes the shift with no connection, then syncs everything in order when the truck is back on Wi-Fi or a phone hotspot. Offline selling is on every plan, including Starter." },
  { q: "What hardware fits in a truck?", a: "A Windows, Linux or Mac laptop or a small touch screen for the till, a USB ESC/POS receipt printer and, if you take a lot of cash, a drawer, all run from the truck's inverter or a UPS. A tablet can be paired as a kitchen screen for the cook or as an order-taker at the window; it needs a connection to the server, so the printed ticket is the fallback." },
  { q: "Is there a phone app for the till?", a: "No. The till is a desktop app for Windows, Linux and Mac, which is what makes it work with no internet. A tablet can take orders on the floor or show the kitchen tickets when there is a connection, and the admin panel runs in any browser on your phone." },
  { q: "How do customers know their order is ready?", a: "Each order gets a token number on the receipt. If you have a second screen at the window it shows tokens being made and tokens ready, with a sound. Without one, the token on the slip and a shout from the hatch do the same job." },
  { q: "How do I take card and wallet payments at a pitch?", a: "Card payments go through the card machine from your own bank and the cashier records them on the till, split with cash if needed. In Pakistan JazzCash, EasyPaisa and Raast QR are payment methods of their own, each with its own balance in the reports. Online wallet collection needs the line; recording a payment taken on a machine does not." },
  { q: "I run two trucks. Can I see them separately?", a: "Yes. On the Business plan each truck is a branch with its own stock, staff and reports, up to 20 branches in one account, and the owner's alerts and the daily summary cover all of them. On Starter or Pro a single branch with stock counts at the end of each day does the job for one truck." },
  { q: "Can people order before the truck arrives?", a: "On Pro and Business your own ordering website takes orders with no commission, and a WhatsApp receipt goes to the customer when they pay. The website needs the truck to be online to receive orders, so a hotspot at the pitch is enough; the till itself never waits for it." },
];

const POINTS = [
  { icon: CloudOff, tile: TILE_ORANGE, title: "Sells with no signal", text: "Menu, prices and PINs live on the laptop. Orders, cash payments, receipts and the shift close are saved on the device first and synced in order later, never twice, with a list of anything the server could not accept." },
  { icon: Printer, tile: TILE_NAVY, title: "Prints from the truck", text: "A USB ESC/POS printer on the inverter prints receipts and the cook's ticket with no network at all. 58 or 80 mm paper, a cash drawer on the printer's kick port if you want one." },
  { icon: Hash, tile: TILE_ORANGE, title: "Tokens at the window", text: "Every order carries a token number on the receipt, and a spare screen at the hatch shows what is being made and what is ready, with a chime, so nobody crowds the window." },
  { icon: Layers, tile: TILE_NAVY, title: "Deals and a short menu", text: "A combo with a choice of drink is one deal with fixed items and choice groups. Favourites sit at the top of the grid, and a product can carry a different price for a pre-order than at the window." },
  { icon: Wallet, tile: TILE_ORANGE, title: "Cash, card and wallets", text: "Cash with rounding, card on the bank's machine recorded on the till, and in Pakistan JazzCash, EasyPaisa and Raast QR as methods of their own, each with its own balance at the close." },
  { icon: MapPin, tile: TILE_NAVY, title: "Know which pitch pays", text: "Sales by hour and the sales calendar show which days and which hours earned, and a day close locks each trading day. Each truck can be its own branch on Business." },
];

export default function FoodTruckPosPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Food truck POS" title="A food truck POS that sells all day with no internet and syncs when you are home"
        text="A truck parks where the people are, not where the signal is. EasAlpha's till runs on a laptop in the truck, takes orders and cash and prints receipts with no connection, numbers the tokens at the window, and syncs everything in order when the truck is back on Wi-Fi."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.till} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={Truck} title="Offline" text="all day, then sync" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="The problem" title="A food truck needs offline mode more than any restaurant" />
        <GuideText className="mx-0 mt-8">
          <p>A restaurant loses its internet now and then. A food truck may never have a reliable connection at all: a pitch outside a stadium where the mobile network is saturated, a food street with no Wi-Fi, a wedding ground with no signal, a market where the hotspot lasts until the phone battery does. A cloud till that caches a few sales and then waits for the server before it will take a payment or print a receipt is not an offline mode in a truck; it is a reason to go back to a notebook.</p>
          <p>EasAlpha&apos;s till is built the other way round. It is a desktop app that works with no internet as its normal condition, and treats the connection as something it uses when it has one. Everything a cashier does is saved on the laptop first and reaches the server when it can, in the order it happened, exactly once. That is what the rest of this page is about: what the till does in the truck all day, what it does when the truck is back online, and what you need to fit inside. The <Link href="/offline-pos-system" className={GUIDE_LINK}>offline POS guide</Link> has the full account of how the queue and the sync work, and the <Link href="/features" className={GUIDE_LINK}>features page</Link> has everything else.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="In the truck" title="Six things a food truck POS has to do at the pitch" text="Each one is on the till today, on the plans shown on the pricing page." />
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
          <FeatureRow eyebrow="Food truck POS offline mode" title="What happens at the window when there is no signal" text="The cashier logs in with a PIN, takes a combo with its choice of drink in a few taps, takes cash with rounding or records the card payment made on the bank's machine, and the USB printer prints the receipt with its token number and the cook's ticket. Discounts and voids work behind a manager PIN. The till's top bar says Offline with the number of records waiting, and it keeps counting all day."
            bullets={["Orders, cash, receipts, kitchen tickets and the shift close with no connection", "Two tills in one truck number their own orders and never collide", "Every record carries an id made on the device, so a retry can never duplicate a sale"]}
            shot={SHOTS.till} caption="Till" href="/offline-pos-system" hrefLabel="What works offline, in detail" />
          <FeatureRow flip eyebrow="Back on Wi-Fi" title="The day drains to the server in order, once" text="When the truck reaches a hotspot or the garage Wi-Fi, the top bar turns to Syncing and the queue goes up in batches, in the order things happened. Anything the server cannot accept, such as a product archived while the truck was out, lands in a Needs Attention list with the reason rather than vanishing. Stock comes off recipes as the synced orders complete, and the owner's phone gets the shift close, any cash short and the daily summary."
            bullets={["Sync in order with the count shown on the till", "Needs Attention list for anything rejected", "Owner alerts and the daily summary once the queue has synced"]}
            shot={SHOTS.orders} caption="Orders" />
          <FeatureRow eyebrow="Pitches and days" title="Know which pitch, and which hour, paid for the diesel" text="Each cashier closes the shift with a drawer count and a Z report of cash, card and wallets with any over or short, and the day close locks the trading day. Sales by hour show when the queue really forms at each pitch, the sales calendar compares every day of the month, and on Business each truck is its own branch with its own stock and reports side by side."
            bullets={["Shift Z report with over or short, day close", "Sales by hour, by day and by item", "A branch per truck on Business, up to 20"]}
            shot={SHOTS.calendar} caption="Sales calendar" href="/multi-branch-restaurant-pos" hrefLabel="How branches work" />
        </div>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Fitting it in" title="What goes in the truck" />
        <GuideText className="mx-0 mt-8">
          <p>The till is a desktop app, installed from the <Link href="/download" className={GUIDE_LINK}>download page</Link> on a Windows, Linux or Mac laptop or a small touch screen; it fits a 1024 by 768 display and has a kiosk mode. A USB ESC/POS receipt printer runs from the truck&apos;s inverter or a UPS; a 58 mm printer draws less and fits a narrow shelf. A cash drawer plugs into the printer if you take much cash. A tablet can be paired as the cook&apos;s kitchen screen or as an order-taker at the window, and both need a connection to the server, so when the signal goes the cook works from the printed ticket. The kitchen screen and order-taker do not count as tills on any plan.</p>
          <p>There is no phone app for the till itself, on purpose: the offline design depends on the local database the desktop app keeps. The admin panel, with the day&apos;s sales, stock and reports, runs in any browser on your phone once the truck has synced.</p>
          <h3>Power</h3>
          <p>A laptop runs on its own battery when the inverter dips, and every action is written to the local database as it happens, so a dead battery in the middle of an order reopens that order where it was when the laptop starts again. Put the printer on the UPS too.</p>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Getting started" title="From a short menu to the first pitch" />
        <GuideText className="mx-0 mt-8">
          <h3>1. A short menu, with deals</h3>
          <p>Type the menu in or import it from a spreadsheet. Build the combos as deals with a choice of drink, put the favourites at the top of the grid, and give a product a different price for a pre-order if you want one. The <Link href="/fast-food-pos-system" className={GUIDE_LINK}>fast food guide</Link> covers deals and tokens in detail.</p>
          <h3>2. Install the till and the printer</h3>
          <p>Install the desktop app on the laptop, pair it with a code while you are online, connect the USB printer and print a test receipt. Then switch the Wi-Fi off and ring up an order to see it work.</p>
          <h3>3. Stock, if you want it</h3>
          <p>On Pro, give the best sellers a recipe so buns, patties and oil come off stock as orders sync, and record waste at the end of the day. A stock count before the next pitch shows what the truck really used. The <Link href="/restaurant-inventory-software" className={GUIDE_LINK}>inventory guide</Link> shows how.</p>
          <h3>4. Choose a plan</h3>
          <p>Starter covers two tills and riders with offline selling, receipts, customers and expenses, which is enough for one truck. Pro adds inventory with recipes, the kitchen and token screens, online ordering for pre-orders and tax invoices in Pakistan. Business adds a branch per truck, loyalty and payroll. Every plan is on the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link> in rupees and dollars, with no per-order fees and {TRIAL_DAYS} days free.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About EasAlpha in a food truck" text="Signal, hardware, payments, tokens and more than one truck." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Switch the Wi-Fi off and sell anyway" text={`Install the till on the laptop, add your menu and take an order with no signal. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/download", label: "Download the till" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
