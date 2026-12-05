import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { BookOpen, Building, CalendarCheck, FileCheck2, Landmark, Scale, Undo2 } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "restaurant-accounting-software";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Restaurant accounting software with double entry", description: "Restaurant accounting software fed by the till: sales, payments, expenses, purchases and payroll post double entry to a trial balance and a balance sheet.", path: `/${SLUG}` });

const FAQ = [
  { q: "Is this real double-entry accounting or just a sales report?", a: "Real double entry. Every posting is a numbered journal voucher (JV-000001 and on) whose debits equal its credits, against a chart of accounts with assets, liabilities, equity, income and expenses. The trial balance and the balance sheet are built from those vouchers, so they tie out with the cash, supplier and customer ledgers." },
  { q: "Do I have to enter sales into the books by hand?", a: "No. A paid order posts itself: the money goes to the account it was paid into, and the sale is split into net sales, tax collected, service charge, delivery charge, tips owed to staff and rounding. Expenses, goods received, supplier payments, customer payments, drawer movements and salaries post themselves too." },
  { q: "Can I correct a wrong entry?", a: "Posted vouchers are never edited. You reverse one, which posts a new voucher with every debit and credit swapped, and then post the right entry. The original and the reversal both stay in the books, so the audit trail is complete." },
  { q: "Does it replace my accountant?", a: "It gives your accountant clean books instead of a box of receipts: a trial balance, balance sheet, profit and loss, a combined ledger of every voucher and each account's own ledger, with PDF export. Tax returns and statutory filings stay with your accountant." },
  { q: "Does the accounting work outside Pakistan?", a: "Yes. The business currency is any three-letter code and the tax collected goes to Tax Payable whatever you call it: sales tax, VAT or GST. The chart of accounts is in plain English and you can add your own accounts under any header." },
  { q: "Which plan includes the accounts?", a: "The finance screens, expenses and payment accounts come with every plan. Stock and purchase postings need inventory, which is on Pro and Business, and salaries post from payroll on Business. Every plan starts with a 40-day free trial on Business, with no card." },
];

const POINTS = [
  { icon: BookOpen, tile: TILE_ORANGE, title: "A chart of accounts ready on day one", text: "Pre-numbered accounts from 1010 Cash in Hand to 5900 Depreciation Expense, each with a type, normal side and opening balance. Add your own under any header; the system rows stay protected." },
  { icon: FileCheck2, tile: TILE_NAVY, title: "Postings you never type", text: "Sales, refunds, khata, expenses, goods received, supplier payments, stock usage and salaries each post a balanced voucher at the moment they happen, tagged with the branch and business day." },
  { icon: Undo2, tile: TILE_ORANGE, title: "Nothing is edited, only reversed", text: "A manual journal voucher cannot post until debits equal credits. A mistake is reversed with a new voucher, so the books show what happened and what was corrected." },
  { icon: Scale, tile: TILE_NAVY, title: "Trial balance and balance sheet", text: "Opening, period and closing balances for every account, and assets against liabilities and equity as of any day, with the profit so far carried into equity." },
  { icon: Building, tile: TILE_ORANGE, title: "Fixed assets with depreciation", text: "Register an oven, a generator or a delivery bike, paid in cash, owed to a supplier or put in by the owner. Straight-line depreciation posts month by month and disposal books the gain or loss." },
  { icon: CalendarCheck, tile: TILE_NAVY, title: "Day close that locks the books", text: "Lock a business day once every shift is closed and no order is open. A locked day rejects new sales and stock postings until a manager reopens it with a reason." },
];

export default function RestaurantAccountingSoftwarePage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Restaurant accounting software" title="Restaurant accounting software that the till keeps up to date"
        text="Most restaurants keep their sales in the POS and their books in a spreadsheet, and someone re-types one into the other every month. In EasAlpha the till, the stock, the suppliers and the payroll all post double-entry vouchers as they happen, so the trial balance and the balance sheet are ready whenever you open them."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.balance} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={Landmark} title="Balanced" text="debits equal credits, always" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="Why it matters" title="Books that come from the till, not from memory" />
        <GuideText className="mx-0 mt-8">
          <p>A restaurant takes money in many ways in one day: cash in the drawer, card, JazzCash and EasyPaisa in Pakistan, bank transfers, and orders on a customer&apos;s account to be paid later. It spends money in as many ways: suppliers, rent, gas, salaries, a plumber paid from the drawer. When the POS only knows about sales, the rest lives in notebooks, and the month-end profit is a guess that arrives three weeks late.</p>
          <p>EasAlpha keeps the books underneath every money movement. Each cash drawer, bank account and wallet is a payment account with its own ledger account, and every payment, expense and transfer through it posts a balanced voucher. Stock is valued at weighted average cost and posts when it is used. The result is restaurant accounting software that needs almost no data entry: you review, you do not re-type. The rest of the product, from the till to the kitchen screen, is on the <Link href="/features" className={GUIDE_LINK}>features page</Link>.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="The finance screens" title="Six parts of the books, all in one account" text="Each one is in the admin panel today, under Finance." />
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
        <SectionHeading align="left" eyebrow="Automatic postings" title="What posts where, without anyone typing it" />
        <GuideText className="mx-0 mt-8">
          <h3>A sale paid at the till</h3>
          <p>The money side goes to the payment account that took it: the drawer under Cash in Hand, a card or bank account under Cash at Bank, a wallet under Mobile Wallets. The sale side is split into its parts: net sales to Sales Revenue, tax to Tax Payable, the service charge and delivery charge to their own income accounts, tips to Tips Payable (they belong to the staff, not to you) and cash rounding to Rounding Differences. A bill split across cash and card adds up to the order exactly, and a refund takes back exactly what the sale posted.</p>
          <h3>A sale on khata</h3>
          <p>An order on a customer&apos;s account posts to Accounts Receivable instead of a cash account. When the customer pays, the receivable goes down and the drawer or bank goes up.</p>
          <h3>Food cost</h3>
          <p>When an order completes and its recipes deduct stock, the stock taken is valued at weighted average cost and posts to Cost of Goods Sold against Inventory. Packaging per order type goes the same way. Waste with a reason and the differences found at a stock count post to Waste and Spoilage, so lost stock is an expense you can see, not a hole in the margin. How the recipes work is in the guide to <Link href="/restaurant-inventory-software" className={GUIDE_LINK}>restaurant inventory software</Link>.</p>
          <h3>Purchases and suppliers</h3>
          <p>A goods receipt raises Inventory and Accounts Payable for the supplier. Paying the supplier lowers the payable and the account you paid from. A purchase return takes the stock out at the cost it is carried at, and any gap with the supplier&apos;s credit goes to cost of goods.</p>
          <h3>Expenses and the drawer</h3>
          <p>An expense posts to the account its category maps to: Salaries, Rent, Utilities, Marketing, Transport and Fuel, Repairs, or Other Expenses for the rest, with the receipt photo kept on the expense. Cash taken out of the drawer for the owner is Owner&apos;s Drawings, not an expense. What a cashier is over or short at shift close goes to Cash Over and Short.</p>
          <h3>Payroll</h3>
          <p>Paying a payroll run records each payslip as a Salaries expense from the cash drawer or account you choose. The tip share on a payslip is paid out of Tips Payable, so tips never count as your income or as an extra salary cost. The payroll side is covered in the guide to <Link href="/restaurant-payroll-software" className={GUIDE_LINK}>restaurant payroll software</Link>.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <div className="space-y-28">
          <FeatureRow eyebrow="Finance dashboard" title="Every account's balance, today's money in and out" text="The finance dashboard shows the total across your payment accounts, what came in and went out today, and the recent movements from orders, expenses, supplier payments and transfers, each with the balance after it."
            bullets={["Payment accounts for cash drawers, banks, wallets and the safe", "Transfers between accounts with a note", "Opening balances per account"]}
            shot={SHOTS.finance} caption="Finance dashboard" />
          <FeatureRow flip eyebrow="Statements" title="Trial balance and balance sheet on any day" text="The trial balance lists the opening, period and closing balance of every account with activity, and the period debits must equal the period credits. The balance sheet puts assets on one side and liabilities and equity on the other, with this period's profit carried into equity."
            bullets={["Trial balance for any date range, with PDF export", "Balance sheet, liabilities and equity as of a day", "Each account's own ledger one click away"]}
            shot={SHOTS.balance} caption="Balance sheet" />
          <FeatureRow eyebrow="Reports" title="Profit and loss next to the sales figures" text="The profit and loss uses the same revenue rule as the sales reports, split the way the journal splits it: net sales, service charge, delivery charge and rounding are income, while tax and tips are not. Cost of goods and waste come from the stock ledger, and expenses by category. The Grand Report shows the period's sales, discounts, taxes and payments on one page."
            bullets={["Profit and loss from the books' own figures", "Grand Report with sales, discounts, taxes and payments", "27 reports with CSV and PDF export"]}
            shot={SHOTS.grand} caption="Grand Report" />
        </div>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Checks and controls" title="Close the day, reconcile, then trust the numbers" />
        <GuideText className="mx-0 mt-8">
          <p>Accounting is only as good as the day it starts from. EasAlpha closes a business day in a fixed order: every shift closed with its cash counted, every open or held order resolved, then the day is locked.</p>
          <p>The combined ledger shows every voucher in one register: automatic ones from orders, expenses, purchases and payments, manual vouchers and reversals, filtered by date, kind, account or text. Beside it, a reconciliation compares the day&apos;s paid orders against what the money ledgers recorded, by payment method, and an integrity check looks for orders not fully paid, payments not posted once, and drawers that went below zero. Tax invoices sent to the authority your branch is registered with have their own list under Finance; that side is explained in the guide to <Link href="/fbr-pos-integration" className={GUIDE_LINK}>FBR POS integration</Link>.</p>
          <p>For the accountant, a manual journal voucher covers what the till does not, such as a loan or capital put in, and the trial balance and combined ledger export to PDF.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Getting started" title="From opening balances to the first month-end" />
        <GuideText className="mx-0 mt-8">
          <h3>1. Set up payment accounts</h3>
          <p>Add each cash drawer, bank account and wallet you use and give it an opening balance. Each one gets its own ledger account under Cash in Hand, Cash at Bank or Mobile Wallets automatically.</p>
          <h3>2. Enter what you own and owe</h3>
          <p>Register equipment and vehicles as fixed assets, add suppliers with the balance you owe them, and give customers on khata their opening balances. A manual voucher covers any loan or capital the chart does not already hold.</p>
          <h3>3. Sell, buy and pay as normal</h3>
          <p>Install the till from the <Link href="/download" className={GUIDE_LINK}>download page</Link>, record expenses and purchases as you already do, and close each day. The vouchers build up behind the work.</p>
          <h3>4. Choose a plan</h3>
          <p>The books, expenses and payment accounts are on every plan. Pro adds inventory, so stock and purchases post too; Business adds payroll and up to 20 branches. Prices are on the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link> in rupees and dollars, with no per-order fees.</p>
        </GuideText>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About accounting in EasAlpha" text="Double entry, corrections, accountants and plans." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Open the books on your first sale" text={`Add your payment accounts, ring up a test order and watch the voucher post itself. ${TRIAL_DAYS} days free, no card.`} secondary={{ href: "/contact", label: "Book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
