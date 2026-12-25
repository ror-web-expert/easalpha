import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { BellRing, CalendarCheck, FileText, ListChecks, MessageCircle, PenLine, Smartphone } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "whatsapp-receipts";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "WhatsApp receipts for restaurants", description: "WhatsApp receipts for restaurants: receipts, khata balances, monthly bills and owner alerts, sent from a WhatsApp number you link by scanning a QR code.", path: `/${SLUG}` });

const FAQ = [
  { q: "How do WhatsApp receipts work in EasAlpha?", a: "After payment the receipt screen on the till has a Send by WhatsApp box. The cashier types the customer's number, or leaves it as the number already on the customer, and presses Send. The customer gets a thank-you message with the order number and the total, from the restaurant's own WhatsApp number." },
  { q: "Do I need a WhatsApp Business API account?", a: "No. You link an ordinary WhatsApp or WhatsApp Business number by scanning a QR code, the same way WhatsApp Web is linked: on the phone, open Linked devices, then Link a device. No Meta business verification and no template approval are needed." },
  { q: "Is this the official WhatsApp Business API?", a: "No. A linked number sends through WhatsApp's linked-devices feature, not Meta's official Business API. That makes setup a two-minute job, but it suits receipts, balances, bills and alerts to people who know you, not bulk marketing to strangers. WhatsApp can restrict numbers that send unwanted messages at volume." },
  { q: "How many WhatsApp messages are included?", a: "Each plan includes a monthly allowance of messages: 300 on Starter, 1,000 on Pro and 3,000 on Business. The WhatsApp settings page shows how many have been used this month." },
  { q: "What happens if the internet is down?", a: "The till keeps selling offline. Sales and payments on a customer's khata sync when the line returns, and their automatic WhatsApp messages go out then. The Send by WhatsApp button on a receipt needs the connection, so the cashier sends that one once the till is back online." },
  { q: "Can I change the wording or write messages in Urdu?", a: "Yes. Every message comes from a template, and you can edit the wording, or write your own, with placeholders such as the customer's name, the order number and the new balance. You can write them in English, Urdu or any language WhatsApp displays." },
  { q: "Does it work outside Pakistan?", a: "Yes. Enter customer numbers with the country code, such as +44 or +971. The default templates say Rs before amounts, so a restaurant abroad should edit the templates to show its own currency." },
];

const KINDS = [
  { icon: MessageCircle, tile: TILE_ORANGE, title: "Receipts", text: "From the receipt screen on the till: a thank-you with the order number and the total, to the number the cashier types or the customer's saved number." },
  { icon: BellRing, tile: TILE_NAVY, title: "Khata balances", text: "When a customer pays on account they get the amount and the new balance. A sale put on their account can send the items and the new balance too." },
  { icon: FileText, tile: TILE_ORANGE, title: "Bills and statements", text: "Monthly bills with a link to view or download, the PDF attached to the message, plus account statements sent by hand and overdue reminders." },
  { icon: CalendarCheck, tile: TILE_NAVY, title: "Reservations", text: "A confirmation when a table is booked and a reminder on the day, with the time and the party size." },
  { icon: ListChecks, tile: TILE_ORANGE, title: "Owner alerts", text: "Cash short or over when a shift closes, voids above an amount you set with who approved them, and a daily summary, to the owner's phone." },
  { icon: PenLine, tile: TILE_NAVY, title: "Manual and bulk sends", text: "Send any template to one customer, to everyone with a balance, or to customers who opted in. Campaigns only ever go to customers who opted in." },
];

export default function WhatsappReceiptsPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="WhatsApp receipts" title="WhatsApp receipts for restaurants, from your shop's own number"
        text="Receipts, khata balances, monthly bills and owner alerts on WhatsApp. Link the restaurant's WhatsApp number by scanning a QR code, edit the wording to suit you, and see every message in a send log."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.whatsapp} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={Smartphone} title="Scan to link" text="like WhatsApp Web" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="Why WhatsApp" title="Your customers already read WhatsApp" />
        <GuideText className="mx-0 mt-8">
          <p>In Pakistan, and in much of the Gulf, South Asia and Africa, WhatsApp is how people expect a business to reach them. An SMS from a short code gets ignored and an email receipt goes to a folder nobody opens. A WhatsApp message from the restaurant&apos;s own number arrives in the same list as messages from family, and a customer who has a question can simply reply.</p>
          <p>For a restaurant that sells on credit the case is stronger still. A message that says &quot;received Rs 2,000, new balance Rs 3,450&quot; the moment the customer pays settles arguments before they start. A monthly bill that arrives on its own saves someone from phoning twenty regulars at the end of the month.</p>
          <p>EasAlpha sends these messages from inside the POS, so the amounts are the real ones from the till and the ledger, never retyped. This page explains exactly how the messages are sent, which ones exist, and the limits you should know about. The full product is on the <Link href="/features" className={GUIDE_LINK}>features page</Link>.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="What gets sent" title="Six kinds of WhatsApp message" text="Some go out on their own when something happens, others when a person presses Send." />
        <ul className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {KINDS.map((f, i) => (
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
        <SectionHeading align="left" eyebrow="How it is sent" title="A linked phone, not a bulk-message service" />
        <GuideText className="mx-0 mt-8">
          <p>Messages go out from a WhatsApp number the restaurant links to EasAlpha. In Settings, WhatsApp, choose Link a phone by QR and press to start pairing. A QR code appears on the screen. On the restaurant&apos;s phone, open WhatsApp, then Linked devices, then Link a device, and point the camera at the code. A few seconds later the settings page shows the phone as connected, and from then on every message goes out from that number. Customers see the restaurant&apos;s name and number, and their replies come back to that phone like any other chat.</p>
          <p>This is the same linked-devices feature that WhatsApp Web and WhatsApp Desktop use. It is not Meta&apos;s official WhatsApp Business API, and that has three consequences you should know about before you rely on it:</p>
          <ul>
            <li>Keep the linked phone switched on and connected to the internet. If the phone is off for a long time or WhatsApp signs the linked device out, messages fail until you link it again from the same settings page.</li>
            <li>Use it for messages your customers expect: receipts, balances, bills, reservation reminders and alerts. WhatsApp can restrict a number that sends unwanted messages in bulk, so large marketing blasts to people who never asked for them are a risk to your number.</li>
            <li>A number linked to EasAlpha is still your number. Use one the restaurant owns, such as the counter phone, rather than a staff member&apos;s personal phone.</li>
          </ul>
          <p>The system can also send through Meta&apos;s official WhatsApp Cloud API, which needs a Meta business account and pre-approved templates. Restaurant accounts do not use that route today; if your volume needs it, talk to us.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Templates and the send log" title="Your wording, and a record of every message" />
        <GuideText className="mx-0 mt-8">
          <h3>Templates you can edit</h3>
          <p>Each message has a template with placeholders such as the customer&apos;s name, khata number, order number, order total, items, previous balance, new balance and a bill link. EasAlpha ships sensible defaults; edit any of them to sound like your restaurant, or add your own for manual sends. Templates can be written in English, Urdu or any language your customers read.</p>
          <h3>A master switch</h3>
          <p>One setting turns every send button off across the system. Templates can still be edited while it is off, so you can prepare everything before the first message goes out.</p>
          <h3>The send log</h3>
          <p>Every message is recorded with the number, the template, the time and its status: queued, sent or failed with the reason. If no phone is linked, a message is stored as logged rather than claimed as sent, and a person pressing Send is told to link a phone first. When something did not arrive, the log says why.</p>
          <h3>Bills with the PDF</h3>
          <p>Monthly khata bills carry a link to a bill page the customer can open without logging in, and with a linked phone the bill also arrives as a PDF attached to the message. The bill is rebuilt from the ledger when it is opened, so a payment made after the message is reflected. The khata side of this is in the <Link href="/customer-khata-app" className={GUIDE_LINK}>customer khata guide</Link>.</p>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Offline and plans" title="What happens when the line drops, and what each plan includes" />
        <GuideText className="mx-0 mt-8">
          <p>The till sells with no internet, as the <Link href="/offline-pos-system" className={GUIDE_LINK}>offline POS guide</Link> explains. A sale or payment on a customer&apos;s khata taken offline syncs when the connection returns, and its automatic message is queued and sent then. The Send by WhatsApp button on the receipt screen needs the connection, so it waits until the till is back online.</p>
          <p>Every plan includes WhatsApp messages each month: 300 on Starter, 1,000 on Pro and 3,000 on Business, and the settings page shows how many you have used. Starter is Rs 1,825 or $13.87 a month; all prices are on the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link> and every plan starts with a {TRIAL_DAYS}-day free trial with no card. Install the till from the <Link href="/download" className={GUIDE_LINK}>download page</Link>. For the rest of a Pakistani restaurant&apos;s setup, from FBR and PRA invoices to JazzCash and EasyPaisa, read the <Link href="/restaurant-pos-pakistan" className={GUIDE_LINK}>restaurant POS in Pakistan guide</Link>.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About WhatsApp receipts" text="Setup, the API question, limits and outages." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Send your first WhatsApp receipt" text={`Link the counter phone by scanning a QR code, ring up a test order and send the receipt to your own number. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/contact", label: "Book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
