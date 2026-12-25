import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { BarChart3, Bell, Building2, Boxes, KeyRound, Network, Tags } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "multi-branch-restaurant-pos";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Multi-branch restaurant POS for chains", description: "Multi-branch restaurant POS for up to 20 branches in one account: one menu, staff per branch, stock per branch, reports side by side and phone alerts.", path: `/${SLUG}` });

const FAQ = [
  { q: "How many branches can I run on one account?", a: "Up to 20 on the Business plan, with unlimited tills and staff. Starter covers one branch and Pro two. Each branch has its own tills, tables, stock, business-day window and tax registration, and the owner sees all of them from one login." },
  { q: "Can each branch charge different prices?", a: "Yes. A price can be set per branch, per order type and per size, and the till, the QR menu and online ordering at that branch charge it. The product screen sets order-type prices; branch-specific prices are entered with our help during setup today." },
  { q: "Can I compare branches side by side?", a: "Yes. The branch comparison report puts every branch in one table for a period: orders, revenue, average order, discounts, voids, expenses, cost of goods, gross profit, khata sales and each branch's share of the total. Every other report runs per branch from the branch switcher." },
  { q: "Can a manager see only their own branch?", a: "Yes. Each staff login is for all branches or for the branches you tick. Report access is set separately: all reports, the branch's reports, or only their own shift. Deactivating someone removes their access on every till at once." },
  { q: "Does it support a central kitchen?", a: "There is no central kitchen module that produces for other branches and charges them for it. Each branch can make its own production batches with sub-recipes and costs, and keeps its own stock in sections such as Store, Kitchen and Bar." },
  { q: "What if the internet goes down at one branch?", a: "That branch's tills keep selling, printing and taking cash, and sync in order when the line comes back. The other branches are not affected, and the owner's dashboard fills in once the branch is back online." },
];

const POINTS = [
  { icon: Building2, tile: TILE_ORANGE, title: "Branches with their own settings", text: "Each branch has its own address, time zone, opening hours, business-day window, tax registration, devices and QR settings, under one business and one bill." },
  { icon: Tags, tile: TILE_NAVY, title: "One menu for every branch", text: "The menu is kept once for the whole business, with prices per order type. A new dish is added once and is on sale everywhere." },
  { icon: Boxes, tile: TILE_ORANGE, title: "Stock kept per branch", text: "Every branch has its own stock sections, counts, waste and food cost. Transfers move stock between a branch's sections, with an in-transit step until it is received." },
  { icon: BarChart3, tile: TILE_NAVY, title: "Reports side by side", text: "A branch comparison for any period, every report per branch from the branch switcher, and scheduled reports to WhatsApp or email per branch." },
  { icon: KeyRound, tile: TILE_ORANGE, title: "Staff limited to their branch", text: "Logins for all branches or chosen ones, permissions per person or per role, and a PIN that works only on tills paired to the branch." },
  { icon: Bell, tile: TILE_NAVY, title: "Alerts on your phone", text: "Push notifications to owners and managers for each branch's daily summary, low stock, a cash drawer over or short at shift close, and large voids." },
];

export default function MultiBranchRestaurantPosPage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Multi-branch restaurant POS" title="A multi-branch restaurant POS: every branch in one account"
        text="Opening a second branch is when the notebook stops working. EasAlpha runs up to 20 branches under one login: one menu, stock and tills per branch, staff who see only their own branch, a comparison report across all of them and alerts on your phone when something goes wrong."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.dashboard} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={Network} title="Up to 20" text="branches in one account" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="Running more than one" title="What changes when you open the second branch" />
        <GuideText className="mx-0 mt-8">
          <p>With one branch, the owner is the system. They see the drawer counted, notice the chicken running low and know which cashier gives too many discounts. With two or three branches, the owner can only be in one place, and each branch drifts into its own way of doing things: its own price list on a whiteboard, its own stock register, its own idea of when the day ends.</p>
          <p>A restaurant chain POS has to do two things at once. It has to let each branch run on its own, through power cuts and bad internet, with its own tills, staff and stock. And it has to put every branch in front of the owner in the same shape, so a slow week at one branch shows up beside a good week at another. EasAlpha does both in one account, with the same menu and rules everywhere and the differences kept where they belong. The full product is on the <Link href="/features" className={GUIDE_LINK}>features page</Link>.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="How it fits together" title="Six parts of running a chain from one place" text="All on the Business plan, for up to 20 branches." />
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
          <FeatureRow eyebrow="Owner's view" title="Each branch's day, and all of them together" text="The dashboard shows a branch's day against the same day last week, open orders, revenue, expenses and what needs attention, and the branch switcher in the sidebar moves every screen to another branch. The branch comparison report then lines all branches up for the period you pick, with each branch's share of total revenue and its gross profit after cost of goods."
            bullets={["Dashboard per branch with sales and orders by hour", "Branch comparison: revenue, voids, expenses, cost of goods, gross profit", "27 reports with CSV and PDF export, each per branch"]}
            shot={SHOTS.dashboard} caption="Admin dashboard" />
          <FeatureRow flip eyebrow="Staff and permissions" title="The right people at the right branch" text="A staff login is for every branch or only the ones you tick. Permissions come from a role or are set per person, and report access has three levels: everything, the branch's reports, or only the person's own shift. Cashiers sign in with a PIN on tills paired to their branch, and deactivating someone removes their access on every app at once."
            bullets={["All branches or chosen branches per login", "Role presets or custom permissions per person", "Reports: all, branch only, or own shift"]}
            shot={SHOTS.permissions} caption="Permission editor" />
        </div>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Branch by branch" title="What each branch keeps for itself" />
        <GuideText className="mx-0 mt-8">
          <h3>Its own business day and tax registration</h3>
          <p>A branch has its own time zone and business-day window (06:01 to 02:01 by default), so a late night at one branch closes on the right day. Tax invoices go to the authority that branch is registered with (FBR, PRA, SRB, KPRA or BRA) once its credentials are entered; we set up the connection with you. The <Link href="/fbr-pos-integration" className={GUIDE_LINK}>FBR POS integration guide</Link> explains how.</p>
          <h3>Its own tills, tables and serials</h3>
          <p>Tills, kitchen screens and printers are paired to a branch with a code. Each branch has its own floors and tables, QR cards and order numbers, and each till works offline on its own; the guide to the <Link href="/offline-pos-system" className={GUIDE_LINK}>offline POS system</Link> covers what happens when the internet drops.</p>
          <h3>Its own stock</h3>
          <p>Stock lives in sections that belong to a branch, such as Store, Kitchen and Bar. Recipes deduct from that branch&apos;s stock when an order completes, and counts, waste, purchase orders, goods received, actual against theoretical usage and food cost are all per branch. A transfer moves stock from one section to another and can sit in transit until it is received. Moving stock from one branch to another is not on the transfer screen yet. The stock side is covered in the guide to <Link href="/restaurant-inventory-software" className={GUIDE_LINK}>restaurant inventory software</Link>.</p>
          <h3>Its own payroll run, if you want one</h3>
          <p>Payroll can run per branch or for the whole business, and an employee is paid once a month either way. Holidays can be set per branch.</p>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Kept once" title="What the whole business shares" />
        <GuideText className="mx-0 mt-8">
          <p>The menu is the same list for every branch: categories, items, sizes, modifiers, deals and recipes. A new dish is added once and is on sale everywhere. Prices can differ by order type (dine-in, takeaway, delivery, online), and the till, the QR menu and online ordering at every branch charge the same list. A different price list per branch is not on the product screen yet.</p>
          <p>Customers and their khata balances, suppliers, staff roles and the chart of accounts are also kept once. Each voucher in the books is tagged with its branch, and the trial balance and balance sheet are for the business as a whole; the guide to <Link href="/restaurant-accounting-software" className={GUIDE_LINK}>restaurant accounting software</Link> explains how sales and costs post.</p>
          <p>Alerts reach the owner wherever they are. Owners and managers get push notifications in the browser, even with the tab closed: each branch&apos;s daily summary, low and negative stock, a drawer over or short at shift close, and large voids. The owner also gets a WhatsApp message for a cash shortage and a large void, and scheduled reports go out daily, weekly or monthly to WhatsApp or email per branch.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Getting started" title="Adding branches to an existing account" />
        <GuideText className="mx-0 mt-8">
          <h3>1. Add the branch</h3>
          <p>Add the branch under Store Management with its address, phone, time zone, opening hours and business-day window, and its tax registration if it has one.</p>
          <h3>2. Pair its devices</h3>
          <p>Install the till from the <Link href="/download" className={GUIDE_LINK}>download page</Link> on each counter and pair it to the branch with a code, along with kitchen screens and printers.</p>
          <h3>3. Give staff access</h3>
          <p>Invite the branch manager and cashiers, tick the branches each one may use and choose their report access.</p>
          <h3>4. Set up stock and prices</h3>
          <p>Create the branch&apos;s stock sections and opening quantities, and tell us where its prices differ from the menu. Multi-branch is on the Business plan; the numbers are on the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link>, in rupees and dollars.</p>
        </GuideText>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About running branches on EasAlpha" text="Limits, prices, reports, staff and stock." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Bring every branch into one account" text={`Add your branches, pair their tills and compare them side by side. ${TRIAL_DAYS} days free on Business, no card.`} secondary={{ href: "/contact", label: "Book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
