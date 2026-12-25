import type { Metadata } from "next";
import { pageMetadata } from "@/components/site/seo";
import Link from "next/link";
import { CalendarOff, Clock, Fingerprint, HandCoins, MessageCircle, Percent, Wallet } from "lucide-react";
import { SiteShell } from "@/components/site/shell";
import { BrowserFrame, CARD, CtaBand, FaqList, FeatureRow, HeroChip, PageHero, Section, SectionHeading, SHOTS, TILE_NAVY, TILE_ORANGE } from "@/components/site/sections";
import { Reveal } from "@/components/site/reveal";
import { GUIDE_LINK, GuideSchema, GuideText, RelatedGuides } from "@/components/site/guide-page";
import { guideBySlug } from "@/components/site/guides";
import { TRIAL_DAYS } from "@/components/site/site-helpers";

const SLUG = "restaurant-payroll-software";
const guide = guideBySlug(SLUG)!;

export const metadata: Metadata = pageMetadata({ title: "Restaurant payroll software and staff attendance", description: "Restaurant payroll software with staff attendance: late and absence rules, overtime, advances, tips and commission in one monthly run, posted as expenses.", path: `/${SLUG}` });

const FAQ = [
  { q: "How is staff attendance marked?", a: "Today a manager checks each employee in and out on the Attendance screen in the admin; the first mark checks them in, the next checks them out, and a second mark within a few minutes shows Already Marked instead of closing the day. Every mark lands in the scan log. Each employee can also be enrolled with a fingerprint id, which the canteen kiosk already reads; reading a fingerprint reader directly for attendance is set up with you per device." },
  { q: "Can I use a fingerprint reader?", a: "Not as a ready-made attendance screen yet. The same fingerprint id is used by attendance and the canteen kiosk. A reader that types the id like a keyboard works without a driver, and a standalone terminal that stores fingerprints itself can be mapped onto the employees' ids. Tell us the model during setup and we will confirm how it connects." },
  { q: "How are absences and late arrivals deducted?", a: "You choose how a day's pay is priced: the month's actual calendar days or a fixed divisor such as 26. Late, half day and absent each have their own threshold, a number of free ones per month, and a penalty: a fine, losing the day, both, or nothing. A cap stops fines from running away." },
  { q: "Can I pay some staff daily or weekly?", a: "Yes. Each employee is paid monthly, weekly or daily. Daily and weekly staff are paid through Pay Wages for the days they worked, from the drawer or an account, and can have advances recovered from the wage. Monthly staff are paid in the payroll run." },
  { q: "How are tips shared?", a: "Tips are taken at payment and held as Tips Payable, not as your income. In the monthly run the tips for the month are shared equally among the employees marked as sharing tips, and the share shows on each payslip." },
  { q: "Which plan has payroll?", a: "Attendance and payroll are on the Business plan, Rs 6,569 or $50.37 a month. Every plan starts with a 40-day free trial on Business, with no card, so you can run a month of attendance before you decide." },
  { q: "Does it calculate income tax on salaries?", a: "There is no built-in tax table. If you withhold tax or social security, add it as a deduction component on the employee, as a fixed amount or a percent of the base salary, and it comes off every payslip." },
  { q: "Can staff download a salary slip?", a: "The payslips of a run download as one PDF from Run Payroll, and each employee's statement, with what they earned, what they were paid and their advances, downloads as a PDF from Employee Statement. When a salary, a wage or an advance is paid, the employee gets the amounts on WhatsApp, and the statement can be sent to them on WhatsApp too. There is no separate salary app for staff to install." },
  { q: "Is this a restaurant payroll system or just a salary calculator?", a: "A payroll system: employees with their components and pay frequency, attendance with rules, leave and holidays, advances with recovery, commission and tips, the monthly run with payslips, wages for daily and weekly staff, statements, a payroll ledger and reports, and the postings into the books as salary expenses." },
];

const POINTS = [
  { icon: Fingerprint, tile: TILE_ORANGE, title: "Attendance with a scan log", text: "One mark in, one mark out, with a log of every mark. A missed check-out is closed at the end of the business day and flagged as a missing punch, never guessed." },
  { icon: Clock, tile: TILE_NAVY, title: "Rules you set once", text: "Shift start and end, grace minutes, when late becomes half day and half day becomes absent, working days and the weekly off, for the whole business or per employee." },
  { icon: CalendarOff, tile: TILE_ORANGE, title: "Leave and holidays", text: "Paid, unpaid and sick leave with approval, and holidays per branch, paid or unpaid. A weekly off, a holiday or approved leave is never counted as absent." },
  { icon: HandCoins, tile: TILE_NAVY, title: "Advances in instalments", text: "Staff ask for an advance, a manager approves and pays it, and each payslip recovers the instalment until it is repaid. Nobody keeps a separate notebook." },
  { icon: Percent, tile: TILE_ORANGE, title: "Commission and tips", text: "Commission rules for order takers, cashiers and riders as a percent of sales, per order or per item, and tips shared to the staff who earned them." },
  { icon: MessageCircle, tile: TILE_NAVY, title: "Pay slips on WhatsApp", text: "When salary, a wage or an advance is paid, the employee gets a WhatsApp message with the amounts. Each message has its own switch and staff can opt out." },
];

export default function RestaurantPayrollSoftwarePage() {
  return (
    <SiteShell>
      <GuideSchema guide={guide} faq={FAQ} />
      <PageHero crumb={guide.nav} eyebrow="Restaurant payroll software" title="Restaurant payroll software, from attendance to the payslip"
        text="Restaurant staff work long shifts, arrive late in the rain, take advances before Eid and share the tips. EasAlpha counts the days from attendance, prices them with your rules, adds tips and commission, recovers advances and pays the month as salary expenses, in the same account as your till."
        visual={<div className="relative min-w-0 lg:[perspective:1200px]"><div className="lg:origin-left lg:[transform:rotateY(-6deg)]"><BrowserFrame shot={SHOTS.attendance} sizes="(max-width: 1024px) 100vw, 560px" priority dark /></div><HeroChip icon={Wallet} title="One run" text="attendance to payslip" className="absolute -left-4 -bottom-6 hidden sm:flex" /></div>} />

      <Section className="pt-16 sm:pt-20 lg:pt-24">
        <SectionHeading align="left" eyebrow="The problem" title="Why restaurant payroll goes wrong" />
        <GuideText className="mx-0 mt-8">
          <p>In most restaurants payroll is a register at the door, a notebook of advances in the manager&apos;s drawer and a calculator on the first of the month. The register says who came, not when. The advances notebook goes missing. Tips are shared by whoever counts them. When a cook disputes a deduction, nobody can show how it was worked out.</p>
          <p>Restaurant payroll software fixes this by keeping every step in one place and in order: the attendance mark, the status it earned under your rules, the deduction that status costs, and the payment. In EasAlpha the employees, their attendance and their pay sit in the same account as the till, so tips taken at the till and commission on orders flow into the payslip without a spreadsheet in between. The rest of the product is on the <Link href="/features" className={GUIDE_LINK}>features page</Link>.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading eyebrow="What it covers" title="Six parts of staff pay, all on one screen" text="Under Payroll in the admin panel, on the Business plan." />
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
          <FeatureRow eyebrow="Attendance" title="Attendance counts the days, payroll prices them" text="The attendance screen shows today at a glance: total marks, who is in now, who has checked out, who has not come, and who is late, on half day or absent. Sessions list each check-in and check-out with the minutes worked and overtime, the scan log shows every mark with its result, and the ledger shows each employee's month day by day."
            bullets={["Today, Sessions, Scan Log, Ledger and Enrolled tabs", "Enrol or revoke a fingerprint id per employee"]}
            shot={SHOTS.attendance} caption="Attendance" />
        </div>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Attendance rules" title="Your rules, applied the same way to everyone" />
        <GuideText className="mx-0 mt-8">
          <p>Attendance rules decide what a mark means. The status is judged on the first mark of the day against the shift start: inside the grace minutes it is present, after your late threshold it is late, after the half-day threshold it is a half day, and after the absent threshold it is absent. A day with no mark at all counts as absent if you want it to. Working days are set per rule, so the weekly off is never absent.</p>
          <p>Each of late, half day and absent has a number of free ones a month and a penalty of your choice: a fine in rupees or your currency, losing the day, both, or nothing. A fine cap keeps a bad month from wiping out a salary. Overtime is counted only on a real check-out and paid at an hourly rate when you switch it on. Rules are set for the business and overridden per employee, so a night baker can have a different shift from the waiters.</p>
          <p>Changing a rule never rewrites days already saved, and each payroll run keeps a copy of the rules and divisor it used, so a later change never moves a month that has been paid.</p>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="The monthly run" title="What goes into a payslip" />
        <GuideText className="mx-0 mt-8">
          <h3>Base pay, pro-rated</h3>
          <p>Each employee has a base salary, a department and designation, a phone and CNIC, and the branch they work at. Someone who joined or left mid-month is paid for the days they were on the books.</p>
          <h3>Components</h3>
          <p>Salary components are earnings or deductions, as a fixed amount or a percent of base: a fuel allowance, a mess deduction, a bonus. They are attached to each employee with their own amount.</p>
          <h3>Absence, fines and overtime</h3>
          <p>Lost days and unpaid leave are deducted at the day rate your divisor gives. Late fines come from the attendance rules. Overtime minutes are paid at the hourly rate.</p>
          <h3>Commission and tips</h3>
          <p>Commission comes from the rules for order takers, cashiers and riders, worked out from the orders they took, completed or delivered in the month. Tips taken at the till are shared equally among the employees marked as sharing tips, and only once, even when one branch and the whole business both run payroll for the month.</p>
          <h3>Advances</h3>
          <p>Outstanding advances are recovered by their instalment, never more than the payslip can bear. A payslip on a run that is not yet paid holds its recovery, so two runs cannot take the same advance.</p>
          <h3>Pay</h3>
          <p>Generate the month, check each payslip, then pay it from the cash drawer or an account. Each payslip becomes a Salaries expense, the advances are marked repaid, and each employee gets a WhatsApp message with gross, deductions, advance recovered and net. One employee is paid once a month, whichever branch runs it. In the books, salaries post as expenses and the tip share comes out of Tips Payable; the guide to <Link href="/restaurant-accounting-software" className={GUIDE_LINK}>restaurant accounting software</Link> explains the postings.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Beyond the run" title="Wages, statements and reports" />
        <GuideText className="mx-0 mt-8">
          <p>Not everyone is on a monthly salary. Daily staff are paid for the day and weekly staff once for the week, Monday to Sunday, through Pay Wages. When the employee keeps attendance, the days worked come from it (a half day counts half); otherwise every day of the period counts, and the manager can change the days and the amount before paying.</p>
          <p>Each employee has a statement: what they earned, what they were paid and the advances they took, with the balance owed to them or by them, which can also go to them on WhatsApp. The payroll ledger lists payslips across runs, one row per employee per month, and payroll reports show what staff cost by month and by department.</p>
          <p>For factories and offices that feed their staff, the same employee records drive the canteen: meals taken at a fingerprint kiosk come off the salary in the monthly run. That is covered in the guide to the <Link href="/canteen-management-system" className={GUIDE_LINK}>canteen management system</Link>.</p>
        </GuideText>
      </Section>

      <Section>
        <SectionHeading align="left" eyebrow="Getting started" title="From a staff list to the first paid month" />
        <GuideText className="mx-0 mt-8">
          <h3>1. Add employees</h3>
          <p>Add each employee with department, designation, CNIC, phone, base salary, pay frequency and whether they share tips. Link a staff login if they also use the till, so their commission follows their orders.</p>
          <h3>2. Set the rules</h3>
          <p>Set shift times, grace, thresholds and penalties for the business, then override them for anyone on a different shift. Choose calendar days or a fixed divisor for absence deductions, and add your holidays.</p>
          <h3>3. Mark attendance</h3>
          <p>Check staff in and out on the Attendance screen as they arrive and leave. If you also run a staff canteen, enter the id the fingerprint reader gives each finger on the Enrolled tab; one id belongs to one employee, the canteen kiosk reads it, and revoking it stops that finger at once while past records stay.</p>
          <h3>4. Run the first month</h3>
          <p>At month end, generate the run, check the payslips and pay. Payroll is on the Business plan; see the <Link href="/pricing" className={GUIDE_LINK}>pricing page</Link> for every plan in rupees and dollars, and install the till from the <Link href="/download" className={GUIDE_LINK}>download page</Link>.</p>
        </GuideText>
      </Section>

      <Section tone="tint">
        <SectionHeading align="left" eyebrow="Salary slips" title="Payslips, statements and the salary slip download" />
        <GuideText className="mx-0 mt-8">
          <p>Payroll software for restaurants is judged on the first of the month, when a cook asks why the net is what it is. In EasAlpha every payslip opens into its breakdown: the divisor and daily rate, days lost to absence or unpaid leave, overtime minutes, each earning and deduction component, late and half-day fines with the rule that caused them, the tip share, commission and the advance instalment recovered. The manager and the employee look at the same numbers.</p>
          <h3>Salary slip download</h3>
          <p>From Run Payroll, the month&apos;s payslips download as one PDF with gross, deductions, advance recovered and net per employee, for the file or the accountant. Each employee&apos;s page has a Payslips tab with every month they have been paid.</p>
          <h3>The employee statement</h3>
          <p>Employee Statement shows one person&apos;s account: what they earned, what they were actually paid, the advances they took and the balance owed to them or by them. It downloads as a PDF and can be sent to the employee on WhatsApp from the same screen.</p>
          <h3>Pay on WhatsApp, no separate salary app</h3>
          <p>When a salary, a wage or an advance is paid, the employee gets a WhatsApp message with the amounts from the restaurant&apos;s own number. Staff do not install anything: a restaurant salary app they would have to learn is one more thing on a waiter&apos;s phone, and WhatsApp is already there. Each message type has its own switch, and an employee can opt out. The <Link href="/whatsapp-receipts" className={GUIDE_LINK}>WhatsApp guide</Link> explains how the number is linked.</p>
          <h3>Where the restaurant payroll system fits</h3>
          <p>Payroll is one module of the same account as the till, so the pieces that usually live in three places are in one: attendance marks under Payroll, orders on the till that earn commission, tips taken at payment and held as Tips Payable, and the salary expense posted into the books when the run is paid. Reports show staff cost by month and by department beside sales, so a rota decision can be made with both numbers on the screen.</p>
        </GuideText>
      </Section>

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <SectionHeading align="left" eyebrow="Questions" title="About payroll and attendance" text="Attendance, deductions, wages, tips and plans." />
          <FaqList items={FAQ} />
        </div>
      </Section>

      <CtaBand title="Run one month of attendance free" text={`Add your staff, mark a week of attendance and let the run price the month. ${TRIAL_DAYS} days free on Business, no card.`} secondary={{ href: "/contact", label: "Book a demo" }} />
      <RelatedGuides slug={SLUG} />
    </SiteShell>
  );
}
