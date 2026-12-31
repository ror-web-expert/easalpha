# EasAlpha: plan and status

Last updated: 29 Dec 2026. This file is the one place that says what is built, what is open and what comes next.
It replaces the old plan, build log, review and decision files. Dates come from the git history.

Sizes used below: **small** is up to a day, **medium** is two to four days, **large** is a week or more.

---

## 1. Where the product stands today

- EasAlpha is live at easalpha.com. Production has run on the office server (behind a Cloudflare Tunnel, reached over
  Tailscale) since 26 Nov 2026, on a fresh database.
- A push to `main` runs the tests, builds the images and deploys. Nothing deploys before the tests pass.
- `main` and `origin/main` are equal on 24 Dec 2026. There are no local commits waiting to be pushed. The three SEO
  commits of 22 Dec 2026 (ca83ca1, 3cc0395, 2e7a2f6) are on `origin/main`.
- Every feature in the original functional spec (the seven phases) is built. The admin panel was rebuilt on 23 and 24 Dec 2026 to the
  ARFAPOS admin spec. The EasAlpha extras are kept.
- Four parts: Rails API (`easalpha-api`), Next.js web app (`easalpha-web`: admin, till, kitchen, tablet, rider,
  storefront, public site), Electron desktop app (`easalpha-desktop`, version 0.6.2) and the WhatsApp gateway
  (`easalpha-whatsapp`).
- The Demo Cafe on production is the account used for client demos. The simple till (`pos.simple_mode`) is switched on
  there.
- Main things not finished: about a dozen admin screens that show the spec layout but have no data behind them yet
  (section 3.1), a desktop release for the new look, the follow-ups that the 29 Dec 2026 review left behind
  (section 3.5), and the owner decisions in section 4.

---

## 2. What is built

| Area | What it covers | Shipped |
|---|---|---|
| Core API | Tenancy with row-level security, login, roles, devices, menus, orders, kitchen, customers, tables, payments, shifts, tax queue, offline sync, reports, billing | Oct 2026 |
| Stock and purchasing | Units, sections, items, nine document types, recipes, sub-recipes, suppliers, purchase orders, price history, expenses | Oct 2026 |
| SPEC phase 1, Foundation | 58 permission codes, presets, per-user grants, staff types, sessions, business day, settings store, audit of every change | 10 Oct 2026 |
| SPEC phase 2, Catalog | Product images, discounts, PCT codes, Arrange, Quick Add, consumables per order type | 10 Oct 2026 |
| SPEC phase 3, Orders and POS | Six statuses, order story, reopen flow, Pending Orders, Direct Unpaid, part payment, dashboard | 10 Oct 2026 |
| SPEC phase 4, Inventory | Stock deducts once at completion, safety-net job, Deduction Health, Demand, Reset Stock | 10 Oct 2026 |
| SPEC phase 5, Purchasing and money | Supplier ledger, PO payments, double entry (chart of accounts, vouchers, trial balance, balance sheet), fixed assets | 10 Oct 2026 |
| SPEC phase 6, People and time | Attendance rules engine, payroll with snapshot, riders and temporary riders, Cashier Till, Day-End Settlement | 11 Oct 2026 |
| SPEC phase 7, Reports, customers, AI | Report screens with CSV and PDF, regular discounts, vouchers, loyalty, reviews, WhatsApp, Website Config, AI reports (rules engine) | 11 Oct 2026 |
| Platform extras | Web Push, WhatsApp by QR, Help and Support box, Super panel, Branding page, Set up this device, desktop self-update | 11 Oct 2026 |
| Customer accounts (khata) | Opening balances, corrections, bills as PDF and link, guardian phone, barcodes, daily and weekly wages, module switches | 12 Oct 2026 |
| Storefront and guest QR page | Branded store at `/store/<slug>` with a cart, guest menu at `/q/<token>` | 13 Oct 2026 |
| Public site, first audit | Scroll, contrast, tap targets, JSON-LD, self-hosted analytics, security headers, six guides | 15 Oct 2026 |
| Rider and customer apps | Installable rider app (stays signed in, location, offline queue) and per-restaurant customer app | 17 Oct 2026 |
| Plans and trial | Pro 10 tills, Business unlimited tills, 24/7 support, trial 40 days on Business | 17 and 18 Oct 2026 |
| Offline khata | Khata sale offline, customer search offline, uniform till tiles | 18 Oct 2026 |
| Canteen module | Meal sessions, plans, one claim per worker per session, kiosk, token, payroll deduction | 29 Oct 2026 |
| Admin review 1 | 143 pages reviewed, shared fixes for headers, tables, badges and titles | 30 Oct 2026 |
| First client report | Staff meal shown correctly, receipts cut and never half printed, new receipt with barcode | 6 Nov 2026 |
| Whole-app review and fixes | 15 critical and high items, round 2 (R1 to R32), final round (P1 to P11), leftovers (L1 to L3): signed sync, one revenue rule, day lock everywhere, khata refunds in the journal | 6 and 7 Nov 2026 |
| Server move | Office server, Cloudflare Tunnel on HTTP/2, own deploy workflow, fresh database, demo reseeded | 26 Nov 2026 |
| WhatsApp codes | Invitation and login codes go through the business's linked phone when the Meta API is not set up. Withdrawn on 29 Dec 2026: it let a business read another person's login code | 2 Dec 2026 |
| Payment screen, tax switch, units | Wider payment screen with folded rows, `tax.enabled`, unit fixes, report figures agree, PDF letterhead, Charge products to khata | 5 Dec 2026 |
| Desktop 0.6.0 | Raw ESC/POS to System printers, receipts always cut | 5 Dec 2026 |
| SEO plan, phases 1 to 5 | Restaurant type, city, feature and comparison pages, one Urdu guide | 5 and 6 Dec 2026 |
| Waiter on every order | Required per order type, F6 picker, Order Takers report by waiter | 8 Dec 2026 |
| Split bill on several khata accounts | One order paid in parts by several account holders | 8 Dec 2026 |
| Receipt switches, khata wording | Email and cashier name optional on the receipt, Charge is now Debit | 8 and 9 Dec 2026 |
| Client setup guide | `/setup-guide` with a picture per step and a PDF | 21 Dec 2026 |
| Simple till | Till rebuilt as full pages to the screen designs, Home with state tiles, Waiters page, 10 second errors | 21 and 22 Dec 2026 |
| Desktop 0.6.1 and 0.6.2 | Printer errors in plain words, Reload stays on the open page | 22 Dec 2026 |
| Admin review 2 | Tinted chips, stat tile icons, business-day dates, review fixes | 22 Dec 2026 |
| SEO work order | `/downloads` redirect, demo store noindex, deeper pages, fourteen new landing pages | 22 Dec 2026 |
| Canteen speed work | Orders panel in New order, Quick Pay, seven-button order detail, speed keys | 22 and 23 Dec 2026 |
| Admin to the ARFAPOS spec | Sidebar in 16 groups, Dashboard and Business Overview, 20 reports, Orders with three views and a drawer, detail drawers and popups, remaining groups, Store Settings and Website Config. New pages: Areas, Purchasers, Membership Cards, Membership Card Report, Customer Feedback, Prep Batches | 23 and 24 Dec 2026 |
| One colour scheme | Navy-to-teal band across admin, till, staff screens, public site, logo, icons and the desktop app's two local screens | 24 Dec 2026 |
| Public site redesign | Section backgrounds, screen slider, feature ticker, six page banner looks | 24 Dec 2026 |
| Report PDFs | Every report PDF redrawn through `easalpha-web/src/lib/pdf.ts`, PDF added to five inventory reports and the canteen report, Cashier Reports crash fixed | 24 Dec 2026 |
| WhatsApp review and fixes | The sender can read its queue (production had never sent a message), codes only through EasAlpha's own phone linked in the super panel, pairing that stops when its codes run out, one connection per session, reconnecting phones keep their messages waiting, paced bulk sends, delivered and read from a linked phone, STOP on a linked phone, templates offered only where they can be filled, an end-to-end check that runs as the live server does (`scripts/whatsapp-e2e.sh`). From the independent review before the push: a phone WhatsApp has stopped is not counted as able to send, a retried send is not delivered twice (one message for one key), a message WhatsApp refuses after taking it reads failed, a STOP written while the link was offline is applied, and reports wait about 13 minutes for an API that is restarting | 29 Dec 2026 |
| Live updates on the live server | The cable database gets its table (a migration for the running server, the schema file for a new one), so order, kitchen and token screens update at once instead of on their timers; `ReportScheduleJob` finds its schedule under Row-Level Security | 29 Dec 2026 |
| Whole-app review of 29 Dec 2026 | 19 reviewers went through the whole application and found 186 defects; this first part fixed 13 of the 17 groups of findings, each checked by a second engineer. Customer ledger: aging for a past day, reversed entries, split-bill refunds, the overdue check, payment totals and search. Salaries: who keeps attendance, unpaid holidays, late check-out, a payslip never below zero, joiners and leavers inside a month, an employee's own component figures, advances and their expenses. Recipes and product analysis: price before tax, batch cost, unit conversions. Inventory and purchasing: who may post which stock document, branch walls, levels per branch, opening stock, recosting, returns against a receipt, closing an order, Paid and Partial. Orders and payments: extras, the discount limit on all manual discounts together, the tax choice, first-paid steps, refunds, the product's discount kept on the line. Security: a Manager can no longer raise himself or change an owner, PIN guessing, the business switcher and invitation emails under Row-Level Security, read-only by default, money alerts only for those who may see them. Reports: the Unpaid card, branch comparison and scheduled reports by branch, export files. Cash: rider float in the books, accounts and expenses by branch, the Z report, cash flow. Offline till: the order of the queue, removed lines, when the till's price is kept. Billing and canteen: invoices carry their own plan, Paddle periods, the billing lifecycle made safe (still not scheduled), meal plans, kiosk ids. The other four groups are in the next row | 29 Dec 2026 |
| Whole-app review of 29 Dec 2026, second part | The four groups the first part left are fixed, so the review is now fixed in all seventeen groups. This part covers 45 findings; each fix was checked by a second engineer and what the checks found was repaired. ARFAPOS-style reports: Product & Deal costs a sale from the stock it really took and works profit on income before tax, the Financial report's daily trend, net margin and per-order rows do the same, the Sales Calendar day popup puts khata sales under On Account and takes the day's refunds off each line, Order Taker Reports follow the one revenue rule, show open orders apart and list online and QR orders in a row of their own, Discount Rate is discounts as a share of gross sales, the Cancelled & Modified filters find every matching edit, the Operations report counts posted goods receipts only, AI Pricing sets one serving's cost against the price before tax. Books and day close: the ledger checks leave out the canteen's internal methods as they leave out khata, the Trial Balance reads Balanced only when opening, period and closing totals agree, a day that has not started cannot be locked, a shift left open from an earlier day holds up the lock and a forced lock closes it, a reopened day shows live figures, fixed-asset entries keep to the day lock and depreciation counts whole months from the purchase date, finance screens offer the business day. Online ordering and guests: the public store page shows no private feedback and shows the price of the order type, a guest can order only what the guest menus show and must pick a size where a dish has sizes, a kitchen-only login no longer opens the queue of online and QR orders, the kitchen display leaves out a guest round until the cashier accepts it, a table merge sends the moved unsent lines to the kitchen, a round's note reaches the kitchen, a reservation deposit is recorded with the booking or refused, switched-off delivery zones, discount tiers and redemption options stay listed as Inactive. Campaigns, jobs and screens: a campaign is never marked Sent while WhatsApp cannot send, is sent whole or not at all and reaches the real top spenders, Save draft saves a draft, a paid pre-order is announced, the birthday coupon code carries the year, notifications open pages that exist, the Orders export follows the screen's filters, the tax rate form saves Authority None, the Print Server token can be read and cleared | 29 Dec 2026 |

---

## 3. Open work

### 3.1 Needs new data or endpoints

Items 1 to 12 come from the admin rebuild of 23 and 24 Dec 2026. The screen exists in the spec layout. The data behind
it does not.

| # | Item | What it needs | Size |
|---|---|---|---|
| 1 | Inventory Settings: wastage as expense, count display unit, pieces per dozen | Three stored values (`wastage_as_expense`, `count_display`, `pieces_per_dozen`), read by the waste posting and the count screens | Medium |
| 2 | Supplier payment reversal | `supplier_payments.reversed_at`, `reversed_by_membership_id`, `reversal_reason`; `POST /supplier_payments/:id/reverse`; a reversing voucher and supplier ledger line | Medium |
| 3 | Liabilities tables | `liabilities` and `liability_payments` tables, CRUD endpoints, journal posting | Medium |
| 4 | Payroll CSV import | `POST /employees/import` with preview, all or nothing like the other importers | Small |
| 5 | Salary advances: Reset All, Record Repayment, Delete | Three endpoints and `repaid_at` on advances; an Advance Recovery field in Payroll Settings | Medium |
| 6 | Customer Feedback "Resolved" tab | Feedback is stored as a Review with source `qr`. Needs `resolved_at` and `resolved_by` (or a `customer_feedbacks` table) and a resolve endpoint | Small |
| 7 | Notifications "Expiry" tab | No expiry date exists on stock. Needs `expires_on` on received batches and a daily job | Medium |
| 8 | Store Settings switches that are stored but not used by the till | Wire each key in the `STORED_ONLY` list in `settings-screen.tsx`: language, store address, auto-print per type, token receipt per type, toasts, KDS history, add-ons, estimates, PRA, stock alert flags, PIN on expenses and reports, order update PIN, WhatsApp auto-send by order type (the delays are used since 29 Dec 2026) | Large (split by group) |
| 9 | Expense and Report PIN "Current" field | An endpoint that verifies the current PIN before a change | Small |
| 10 | Delete All customers | An endpoint behind owner permission and a PIN. Customers with ledger entries must be archived, not deleted | Small |
| 11 | Staff phone and email edit | The API refuses the change. Needs the identity rules (proven phone or email, else an invitation) applied to an edit | Small |
| 12 | Customer Insights, Customer AR Aging, Customer Reports to the spec | The spec pages never loaded, so there is nothing to match. Needs new captures from the owner | Blocked |
| 13 | Spend and loyalty per payer on a split bill | `update_customer_stats!` and `Loyalty.earn!` take each payment's `customer_id` and amount; the refunder lowers the right person's spend. Waits for decision D1 | Small |
| 14 | Payroll deductions as a liability (EOBI and similar) | Today salary expense is net pay plus the canteen deduction. Needs a payable account per deduction and voucher lines | Medium |
| 15 | Table move, merge and assign waiter on the till | The API exists. No till screen | Medium |
| 16 | Branch prices | The API exists. No screen. Check that saving a product in the admin does not drop branch prices (the form did not send `branch_id` on 6 Dec 2026) | Small |
| 17 | Receipt link page `/r/<order>` | The WhatsApp receipt message links to it. No page answers | Small |
| 18 | WhatsApp allowances and plan rule | Monthly message allowances are counted but not enforced. "Own number" is listed as Business only but works on every plan. Waits for decision D8 | Small |
| 19 | Till limit rules | Non-till devices can pair at `/pos/pair` and sell without counting; the guard ignores extra paid tills; tablets count as tills while the pricing FAQ says they do not; the Paddle webhook resets the till count to 1. Waits for decision D7 | Medium |
| 20 | Split one bill by item | Split by amount exists. By item does not | Medium |
| 21 | Customer display screen | Only the `customer_display` device kind exists | Medium |
| 22 | Alert for a till that stays offline | No push exists. The claim was removed from the site | Small |
| 23 | Real LLM behind the AI reports | A rules engine fills `ai_insights` today. The payload is ready for a model | Medium |
| 24 | Waiter follow-ups | Cash hand-over record per waiter, tip split, floor sections that default a waiter, targets and a leaderboard | Large |

### 3.2 Desktop and hardware

| # | Item | What it needs | Size |
|---|---|---|---|
| 25 | Desktop release for the new look | Installed apps still show the old icon and the old printer and offline screens. Cut a release by tag (see lesson 6) | Small |
| 26 | Start with Windows, and a tray icon | `app.setLoginItemSettings`, an installer option, a tray icon that keeps the print server alive when the window closes. Not in 0.6.2 | Small |
| 27 | Print job log on disk | The queue is in memory. Keep the last 20 jobs with their result; after a crash, reprint or list under Attention | Small |
| 28 | Code signing | Windows and Mac installers are unsigned. Needs certificates bought (decision D10) | Small |
| 29 | Fingerprint SDK bridge | The canteen kiosk and attendance accept keyboard-wedge readers and manual taps. A vendor SDK bridge in the desktop app needs the reader brand (decision D5) | Medium to large |
| 30 | LAN hub for canteen kiosks | Each kiosk works offline alone; the server catches a second claim only at sync. A hub on the local network would catch it at once | Large |
| 31 | Windows "v4" printer drivers | They refuse RAW and fall back to the driver page. Document the maker's driver as the recommended install | Small |
| 32 | Web shell inside the installer | Only if a client needs a till that opens with no internet on day one. Not planned | Medium |

Plan for 25 to 27: one release, 0.7.0.

### 3.3 Site and SEO

| # | Item | What it needs | Size |
|---|---|---|---|
| 33 | Google Search Console | `GOOGLE_SITE_VERIFICATION` in `easalpha-web/src/app/layout.tsx` still says `REPLACE_ME`. The owner pastes the value | Small |
| 34 | Cloudflare "Always use HTTPS" | A switch in the Cloudflare dashboard. The app already redirects | Small |
| 35 | Confirm-first pages | SRB page, attendance page, token system page, three country pages (Saudi Arabia, UAE, South Africa). Not built. Decision D3 | Medium |
| 36 | Visible "Updated" date on guides | The date is in the schema only | Small |
| 37 | Urdu pages and a blog | One Urdu guide is live. More needs a native reader to check the copy | Medium |
| 38 | Listings and outreach | Bing Webmaster, Google Business Profile, Capterra, G2, GetApp, Software Advice, the Pakistani "best POS" list authors, customer reviews | Ongoing |
| 39 | Quarterly re-check | Competitor facts on the comparison pages and provincial tax rates | Small, every quarter |
| 40 | Gulf markets | Not targeted until ZATCA or UAE e-invoicing exists | Large |

### 3.4 Quality and cleanup

| # | Item | What it needs | Size |
|---|---|---|---|
| 41 | Stale test orders on the live Demo Cafe | About 11 unpaid test orders from 21 Dec 2026, plus paid ones still on the kitchen. Void the unpaid, close the paid. Some may be the owner's own. Decision D4 | Small |
| 42 | Rotate two secrets | The Cloudflare tunnel token and the Tailscale secret were once pasted in a chat. Make new ones, update the server `.env` and the GitHub secrets | Small |
| 43 | Solid Cache | Off. The cache store is still the file store. See lesson 2 for the safe way. Decision D6 | Small |
| 44 | Remove the old sync paths | Unsigned till records were accepted until 1 Dec 2026 (`Sync::Signature::SUNSET`). That date has passed. Check the logs for `[sync.unsigned]` and `[approval.legacy]`, then delete both paths | Small |
| 45 | PIN uniqueness in the database | Checked in code only. The index on `memberships (business_id, pin_lookup)` is not unique, so two saves at the same moment can both pass | Small |
| 46 | Offline PIN on a copied device | A copy of a till's offline data can be tried against all 4-digit PINs. Only the wait at the till protects it. The server's lockouts of 29 Dec 2026 (section 9.1 of `FLOWS.md`) count wrong PINs sent to the server, not tries against a copy. Longer PINs or a device-bound key would fix it | Medium |
| 47 | Manager reads salary figures | In expenses and in the audit log's before and after values. Since 29 Dec 2026 a member without payroll access can no longer void the expense of a salary advance, and nobody can void the salary of a paid payslip; reading the amounts is unchanged. Depends on decision D2 | Small |
| 48 | Canteen worker list on devices | Till, tablet and token devices can read names and hashed reader ids; short ids can be recovered from the hash | Small |
| 49 | Order placing speed | Placing an order reads each line's product and modifiers one at a time. Since 29 Dec 2026 it also reads, for each line with extras, the extras that line's product offers | Small |
| 50 | Two shifts open on one till | Still allowed | Small |
| 51 | Flaky test | `pos-root.test.tsx` fails about one run in three under the full parallel suite | Small |
| 52 | Untracked files in the repo | 58 `scripts/tmp-*.mjs` files, `scripts/tmp-pdf-out/`, `easalpha-simple-mode/` and a root `node_modules/`. Delete or ignore | Small |
| 53 | Admin review of 30 Oct 2026, leftovers | Most were replaced by the rebuild. Re-check on the new pages: line charts with one point, columns that are "-" on every row, one default period for all reports, plural words ("1 accounts"), empty states with no next step | Small |
| 54 | Parity and audit checks | Run again: every screen against the spec, and every endpoint that writes money or stock called twice and cut off halfway | Medium |
| 55 | Direct Unpaid in the journal | A sale in the reports at once, in the journal only when paid. Kept by choice; the profit and loss shows a timing line | None unless the owner asks |
| 56 | Demo Cafe tax | PRA 16% was still active on the demo's products on 5 Dec 2026. The owner wanted tax off there. Flip Charges and Tax, Charge tax | Small |
| 57 | Plan features are not enforced | The till, staff and branch limits of a plan are enforced by the API (`plan.limit`, 403). The features of a plan (kitchen display, tables, inventory, tax, online ordering, payroll, loyalty, aggregators, own WhatsApp number, custom domain) are only shown on the pricing and plan pages: a Starter business can use all of them. The monthly WhatsApp allowance is counted, not blocked. Left open by the owner's choice on 25 Dec 2026 | Large if enforced |
| 58 | WhatsApp with a real phone | The fixes of 29 Dec 2026 were tested with a stand-in for WhatsApp (`scripts/whatsapp-e2e.sh` runs the whole chain that way, as the live server's database role) and against WhatsApp up to the code. With a phone, check: scan to connected, a receipt arrives, Send Logs moves to delivered and read, STOP opts the customer out, a restart of the gateway reconnects without a scan | Small |
| 59 | Baileys upgraded, real phone still to check | The gateway runs `7.3.1` since 30 Dec 2026 (it was `7.0.0-rc14`, which could not pair a newer WhatsApp app). It runs on the image's Node 20: no package it installs asks for more. Checked without a phone: the gateway's tests, the image build, and a real pairing up to the code. Run item 58 with a phone | Small |
| 60 | Linked phones are stored unencrypted | The files in the `wasessions` volume and in the nightly backup let whoever holds them send as that number and read its new chats. Encrypt the backup archive, or the volume | Medium |
| 61 | Meta Cloud API details | Template language is always `en`. Credentials are one set for the whole server (the per-business fields under WhatsApp API are stored only). Check both before a business is moved to the Cloud API | Small |
| 62 | Demo Cafe and WhatsApp | The demo's customers and staff have made-up mobile numbers. With a phone linked there, a demo payment or payslip would message whoever owns those numbers. Keep the demo unlinked, or switch Sending off there, or give the demo customers numbers EasAlpha owns | Small |

### 3.5 From the whole-app review of 29 Dec 2026

Items 63 to 66 were the four groups of findings that the first part left open (the ARFAPOS-style reports, the
second part of cash, online ordering and guests, other screens). The second part fixed them (section 2), so they are
no longer listed and their numbers are not used again. Items 67 to 82 are what the groups of the first part left
behind, and items 83 to 87 what the groups of the second part left behind: work that needs a new column, a new
screen step or a look at live data.

| # | Item | What it needs | Size |
|---|---|---|---|
| 67 | Rider float spends and adjustments made before 29 Dec 2026 | They have no voucher, so Petty Cash (1030) is overstated by them. Run `finance:backfill_rider_float` on the live server (`OPERATIONS.md` 8.4) | Small |
| 68 | Units whose stored conversion differs from their Factor to base | The screens and the server now both follow the stored conversion, so quantities agree. The Units table still shows the old factor until the conversion is saved again. A one-time data correction would tidy it | Small |
| 69 | Advances and payslips whose expense was voided before the fix | They stay inconsistent: the advance still reads paid, so the next payslip recovers money that was given back. Find them with the checks in `OPERATIONS.md` 8.4 and close each by hand | Small |
| 70 | A "Closed" status for purchase orders | An order closed short reads Received. A status of its own needs a new allowed value in the database | Small |
| 71 | Cancel for a purchase return | A return cannot be cancelled; a wrong one is corrected only with a supplier ledger adjustment. A return whose stock document was voided by hand before the fix has no repair | Medium |
| 72 | Kitchen card of a refused offline cancel | An order cancelled on an offline till, whose cancel the server refuses (it holds a payment, or needs a manager's PIN), is placed without a kitchen ticket. Its card still shows on the kitchen display, lines ticked as done, until it is voided | Small |
| 73 | Finance screens for a member limited to some branches | Payment Accounts, Expenses, the Combined Ledger and Branch comparison follow the member's branches. Journal vouchers, equity, cash flow, the trial balance, the balance sheet and liabilities still show the whole business | Medium |
| 74 | Sales by shift in Finance, Shifts | It counts only orders rung up in the shift, so it disagrees with the Z report for waiter, QR, website and Foodpanda orders | Small |
| 75 | Stock leftovers | Purchasing's reorder suggestions and forecast and the items export still add up every branch (D25). A branch that already has two default sections keeps both until one of them is saved. Opening stock that older imports booked as an Adjustment is rebooked to Owner's Capital by `finance:rebook_import_openings` (built 30 Dec 2026; to be run on the live server). An item archived before the in-use rule cannot be restored. A sale made with nothing on hand and never refunded leaves the stock worth less than the Inventory account | Medium |
| 76 | Payroll leftovers | A shift that starts between midnight and the day end is filed under the next day when the arrival is scanned after the day end. Pay Wages still pays a day of approved unpaid leave to staff who keep no attendance. The attendance auto-close job stops at one business's error. Paying a run does not check that an advance changed after the run was generated. The canteen deduction is capped by the whole account balance, which can include khata that is not meals | Medium |
| 77 | Orders leftovers | The refund pickers do not offer store credit for a cash-paying host while another person's khata share is still on the order (a cash refund works). A later payment on a reopened order is not added to the customer's spend. Orders completed before the fix keep their missing customer count, points and tax invoice | Small |
| 78 | Offline till leftovers | A shift close made while sales are still queued is queued behind them and shows no Z report at once. Outside the queue the till still reads a gateway's 502 or 503 as the server's answer, so Pay during a deploy shows an error instead of going the offline way. The till taxes a deal at the default rate while the server uses the deal's own. A charge setting changed while the till was offline still changes the stored total | Small |
| 79 | Billing leftovers | The pricing FAQ promises proration, downgrade at renewal and email reminders that the code does not do (D28, D29). Through the Meta Cloud API the "Trial ended" notice reuses the reminder template and reads "ends in 0 days". Reporting a payment does not lock the invoice | Small |
| 80 | Exports with no fixed order | The menu, customers, staff, purchases and audit log files are still written in id order. One line each once the order is chosen | Small |
| 81 | Live data to look at once | Drawers of settled shifts that still hold a balance from an expense voided before the fix (clear each with an adjustment on Payment Accounts). Delivery orders completed unpaid, or unassigned after delivery, while the rider held their cash. Average costs pulled down by an earlier refund of a sale made with nothing on hand | Small |
| 82 | Security leftovers | The limit on login codes is on requests per phone in 10 minutes; there is no cap per phone per hour. Check the rider PIN path against the member guard. The scheduled report form still offers every branch to a member limited to some (a wrong pick is refused on save) | Small |
| 83 | What a kitchen login reads on orders | `GET /orders` and `GET /orders/:id` still answer with the customer's name and phone to a login that holds only `kitchen.view`. The queue of online and QR orders is closed to such a login since 29 Dec 2026, and the kitchen display's own cards never carried the two fields. Leave them out of the order answers for such a session | Small |
| 84 | Online and QR leftovers | The accept-or-reject queue lists a waiting round's lines by name and quantity, without the line notes (the kitchen card and ticket carry them). After a cashier rejects a round on a waiter's order, the guest's tracking view reads "Your order is with the kitchen" with the round's lines gone. The answer to a round that goes straight to the kitchen lists its lines as pending (the stored order is right) | Small |
| 85 | Reservation deposits | A booking saved before the fix with a deposit and no recorded payment keeps its figure: every change of the deposit is refused, also to nothing. A cancelled or no-show booking keeps its deposit as credit on the customer's account: nothing gives it back by itself, and money returned is recorded by hand under Customers, Customer Payments | Small |
| 86 | Day close and fixed asset leftovers | Between the day end and the day start the new date is already the business day, so an empty day can still be locked by mistake; the Lock button asks no confirmation. A shift of an earlier day that a forced lock closes is listed under the day it was opened, not in the locked day's summary. Depreciation and disposal test "after today" against the business day of the branch in the request, not of the asset's own branch | Small |
| 87 | Report leftovers | The waiter list behind the till's Waiters today card and the dashboard (`GET /reports/order_takers`) still leaves out orders with no order taker. The Daily Report tab's Staff Active card counts the "No order taker" row as one. Product & Deal does not charge a packaging rule that applies to the whole order to any product. The AI Pricing page shows the price with tax beside a margin worked on the price before tax | Small |
| 88 | Client list of 30 Dec 2026, leftovers | Built: deal options with a picker, the refund stock rule, the day number, refunds per payment method, one profit figure, the till of a cash refund, and two repair tasks (`OPERATIONS.md` 8.4). Left: an order the old till stamp put on the business day before its real time is listed by `orders:repair_order_times` and not moved (moving it would change closed days, day numbers and the books). The till's order screen and Orders list, the admin Orders list and drawer, the receipt and the orders export show the day number; the reports still show `#6` with their date column, and the WhatsApp receipt message says `#6` with a link to the receipt that carries the number. A guest on the QR page cannot add the same deal a second time with another option (the menu row reads "1 in order", as a dish with sizes does). Loyalty and spend on a refunded order are unchanged by the new stock rule. The storefront does not sell deals | Small |
| 89 | Khata audit, kitchen timer and compact till of 31 Dec 2026, leftovers | Built: the audit's khata fixes, the kitchen timer, the compact Simple mode (`FLOWS.md` 2 and 3.1), desktop 0.7.0. Run on the live server on 31 Dec 2026, after a backup: `customers:share_split_orders`, `finance:rebook_late_sales` and `orders:repair_offline_times`. Left: desktop 0.7.0 is released on 31 Dec 2026, after the owner checked it on a Windows PC with a printer; a discount on one line from the cart row is in the design and not built, a note is | Small |
| 90 | Audit before the first clients, 31 Dec 2026 | Built: both orders of one table opened on two offline tills are taken, refused records and records to send show in the simple till's top bar, Hold no longer places an order after the waiter is picked, a new business starts with "shift needed before cash" on, the kitchen screen stops reading Live within 15 seconds of losing its connection, pay is hidden on Expenses from members without payroll or finance access, an all-day canteen session from 00:00 uses today's menu, a rider with nothing due cannot be settled. Left: a business from before 31 Dec 2026 keeps "shift needed before cash" as it had it; the server does not enforce it, the till does; the floor plan shows one order of a table that has two | Small |
| 91 | Web order review, 31 Dec 2026 | Built: the whole bill before ordering, no sale of a dish without a price, one order for a repeated submit, the cart beside the menu, compact dish cards, the navy-to-teal scheme (`FLOWS.md` 5.1). Left: extras and deals are not offered on the storefront; the hours shown are the business day, not opening hours, and the site takes orders at any hour (the switch "accept outside hours" is stored only) | Medium |
| 92 | Super admin activity, 31 Dec 2026 | Built: Sign in as super admin with no request to the owner, the Activity page with a store filter and a Super admin tab, a store's Audit Logs without the super admin's rows (`FLOWS.md` 9.1). Rows older than 30 days are hidden, not deleted (the owner's decision, 31 Dec 2026). Left: an order or payment changed by a super admin still names the store's owner on the record itself | Small |

---

## 4. Decisions waiting for the owner

| # | Question | Options | Default if no answer |
|---|---|---|---|
| D1 | On a split bill, who gets the spend and the loyalty points? | (a) The order's customer gets all of it, as today. (b) Each payer gets their own part (item 13, about a day) | (a) |
| D2 | Does the Manager role include payroll? | (a) No: Manager sees no salaries; the owner gives payroll per role (as built on 7 Nov 2026). (b) Yes: put PAYROLL back in the Manager template | (a) |
| D3 | Build the confirm-first pages? | Per page: SRB (the code supports it, sandbox until credentials are set), attendance (no direct reader yet), token system, three country pages (no local tax compliance to claim). Yes, no, or reword | Not built |
| D4 | Clear the test orders on the live Demo Cafe? | (a) Void the unpaid and close the paid. (b) Keep. (c) The owner marks which are his | Keep |
| D5 | Which fingerprint reader does the canteen client use? | Brand and model. Also still open for that client: who pays for a meal, how many meals per break, how contractors are handled | Keyboard-wedge readers only |
| D6 | Try Solid Cache again? | (a) Stay on the file store. (b) Switch, following lesson 2, in a quiet hour | (a) |
| D7 | What counts toward the till limit? | Do order-taker tablets count? Do extra paid tills raise the limit? Should kitchen and token devices be able to sell? | No change |
| D8 | WhatsApp from the restaurant's own number | (a) Every plan, and change the pricing page. (b) Business only, and enforce it. Also: enforce monthly allowances or drop them from the page | No change |
| D9 | Price of an extra branch | A figure, or keep "On request" on Plan and Billing | On request |
| D10 | Buy code-signing certificates for Windows and Mac? | Yes (removes the install warning) or later | Later |
| D11 | Desktop release now? | (a) Release now for the new icon and screens. (b) Wait and ship it as 0.7.0 with auto start, tray and the job log | (b) |
| D12 | Is a LAN hub needed for canteens with several kiosks? | Yes (large) or accept that a second claim is caught at sync | Not built |
| D13 | Name of the eighth Orders permission | The spec says eight Orders codes and names seven | Left out |
| D14 | Khata overdue reminders | Off until `khata.overdue.remind_after_days` is set. Give a number of days per business, or leave off | Off |
| D15 | Canteen sessions between midnight and 02:01 | (a) They belong to the previous business day, as built. (b) The calendar day | (a) |
| D17 | What does STOP stop? | (a) Marketing only: campaigns, birthday offers and bulk sends, as built. Receipts, bills and payment notices still go. (b) Everything to that customer | (a) |
| D16 | New captures of the three customer pages | Supply screenshots of Customer Insights, AR Aging and Customer Reports, or keep EasAlpha's layout | Keep ours |
| D18 | A customer payment that was received and later paid back still counts as settling an overdue bill | (a) Keep: the pay-out is new debt dated on its own day. (b) Add a real "reverse this payment" action that links the pay-out to the receipt it undoes (a new column and a small screen change) | (a) |
| D19 | AR Aging for a past day, when an entry was reversed later | (a) The past day shows what the customer's statement showed on that day, as built. An old-dated entry that is reversed today and entered again is then counted twice for the days before the correction. (b) Leave out any entry that was reversed at any later time; the past-day total then no longer equals the statement of that day | (a) |
| D20 | An employee deleted after leaving gets no payslip for the last month | (a) Keep: the delete confirmation says to set Left on and to delete after the run is paid. (b) Refuse the delete while the leaving month has no paid run | (a) |
| D21 | May a member limited to some branches, who holds `payroll.manage`, run payroll for the other branches? | (a) Yes: payroll is business-wide, as built. (b) No: wall employees, runs, payslips, advances, wages, statements and attendance by branch, and say whether employees with no branch are visible to such a member | (a) |
| D22 | A purchase return priced above its receipt | (a) The price of a return line is free, as today: 100 buns received at Rs 20 can go back at Rs 50. (b) Refuse a line priced above the receipt's price. A return cannot be cancelled, so a wrong price is corrected only with a ledger adjustment | (a) |
| D23 | Promotions without a coupon code | Today a promotion reaches an order only when the cashier types its code. One saved without a code is applied to nothing, and the Promotions page says so ("No code: not applied yet"). (a) Build automatic promotions; first decide whether several stack or the best one wins, whether QR and website orders get them, whether a happy hour that ends before payment stays on the order, how the unit limit counts, whether a cashier may take one off, and what the offline till shows. (b) Require a code for every promotion | Not applied without a code |
| D24 | Who may see recipe costs and margins? | (a) Anyone with `menu.view`, which includes the default Cashier and Waiter, as today. (b) Only `stock.view`, `stock.actions` or `menu.edit`, with the cost taken off order answers for other sessions. Custom roles that hold only `menu.view` then lose the Recipes and Food cost pages | (a) |
| D25 | Stock of other branches for a member limited to some branches | Stock in Hand, Items, the item page and Demand show the branch being viewed only, so such a member sees no other branch's quantities. Purchasing's suggestions and forecast and the items export still add up every branch. (a) Keep. (b) Make those three follow the branch too | (a) |
| D26 | Documents awaiting approval and the dates of the Stock Actions list | The list opens on today, so a document submitted on an earlier day is not shown, also with Status set to Awaiting approval. (a) Keep; the empty list says to widen the dates. (b) Ignore the dates for documents awaiting approval. (c) Clear the dates when that status is picked | (a) |
| D27 | Switch on the daily billing job? | `BillingLifecycleJob` has never run on the live server and is in no schedule; it runs only from Run billing lifecycle in the super panel. What the first run does: a trial that ended with no reminder stays in trial, gets "Trial ended: choose a plan by" a day 7 days ahead, and is read-only after that day. A paid plan whose period ended gets its renewal invoice, the next day's run starts 7 days of grace, then it is read-only. A trial with more than 7 days left gets nothing. Before switching on: confirm the invoices that are reported as paid, and keep the Demo Cafe and any account that must not be billed in trial with a far trial end date (setting a business to active by hand is not enough: it would be invoiced, then locked). (a) Leave it off. (b) Add it to `config/recurring.yml`, once a day | (a) |
| D28 | How do billing notices reach owners? | Today: in the app, and by WhatsApp only when the business has linked its own phone or the Meta Cloud API is set. No email is sent, although the pricing FAQ promises email and WhatsApp reminders. (a) Keep. (b) Send through EasAlpha's own sender. (c) Send by email. Decide before D27 | (a) |
| D29 | A change of plan in the middle of a paid period | Today the new plan is invoiced at full price and starts a full period on the day it is confirmed; the days left on the old plan are lost, and the choose-plan dialog says so. The pricing FAQ promises "you pay the difference for the rest of the period" and a downgrade at the next renewal. (a) Build what the FAQ says: a prorated upgrade invoice and a downgrade at renewal (new columns and the daily job). (b) Carry the unused days over as extra days on the new plan, and change the FAQ. (c) Keep today's behaviour and change the FAQ | Today's behaviour; the FAQ stays wrong until this is decided |
| D30 | Scheduled reports at 12, 1 and 2 am, and a business day that ends from noon on | A run reports the days before its own date at the branch. At 12, 1 or 2 am the last of those days is still open, so sales between the run and the day end are in no scheduled report; the report's text and the form say so. (a) Keep. (b) Do not offer those hours. Second question: a branch whose day ends at noon or later has its days named for the date they began on, so its monthly report sent on 1 Dec reads 31 Oct to 29 Nov. (a) Allow such a day end. (b) Refuse it on the branch | (a) for both |
| D31 | How far is an offline till's price trusted? | (a) As built: the till's price, tax or extra price is kept only when the menu row it comes from was changed in the 24 hours before the sale. Each kept figure is in the audit log with the cashier's name, and a sale kept below the menu price sends a notice to the members who see money alerts. On a row edited in that window a cashier can still send any price. (b) Never keep it: every offline line is priced from the menu, and an order paid at the older price stays part paid or shows change nobody gave | (a) |
| D32 | Points taken back on a full refund | (a) All the points the order earned are taken back, as built; a customer who already spent them goes below zero until later orders earn it back. (b) Take back only what the customer still has | (a) |
| D33 | Does a free staff meal count as a visit? | A staff meal, or any order with a total of nothing, completed without a payment gets no customer order count, no points and no tax invoice. (a) Keep. (b) Count it as a visit, or report it to the tax authority | (a) |
| D34 | Do held bills belong in Still Open? | A held bill counts under Still Open in the Grand Report's Order Breakdown and not in its Unpaid card. (a) Keep. (b) Take held bills out of Still Open | (a) |
| D35 | Which approval does a manual change of loyalty points need? | (a) `discounts.above_limit`, the member's own or a manager PIN, as built. (b) `khata.adjust` | (a) |
| D36 | A prep batch whose recipe takes its ingredients from another branch's section | (a) Refused, with a message to produce it at that branch or to set the recipe's Source section to Default section, as built. (b) Take the working branch's own stock instead, as a sale does | (a) |
| D37 | A part refund made before a reopened order was edited | What an order holds above its total is measured by the money it still holds. An earlier part refund is therefore absorbed into the next one, whichever line is taken off. (a) Keep. (b) Record on a refund which lines it was for (a new column) and absorb it only when that line is taken off | (a) |
| D38 | Figures chosen during the review | A till is locked after 20 wrong PINs in an hour. A reported payment holds read-only off for 3 days. A trial warning counts for 14 days. A late check-out is accepted up to 4 hours after the shift or the day ends. An offline till's price is looked at for 24 hours. A pre-order is announced from two hours before it is due until twelve hours after. Keep them, or give other figures | As listed |
| D39 | May a read-only business write to EasAlpha support from the Help box? | (a) No, as today. (b) Yes | (a) |
| D40 | The Website Config switch "Order type prices" (`pricing.order_type_prices`) | Nothing reads it. The server charges an online order the price of its order type (delivery or pickup) at the branch, and the store page now shows that price. (a) Keep the one price rule for the till and the website, and remove the switch. (b) Make "off" mean that online orders pay the menu's base price, which changes what is charged online | (a) is in force; the switch stays on the page marked "Stored; the website does not use this yet" |
| D41 | A dish of a menu that is outside its hours, where a cashier accepts the order | The guest menus do not list it. An order for it can still arrive, for example from a page opened before the menu closed. On the storefront and at a QR table with cashier accept on, it reaches the cashier, who accepts or rejects it. At a QR table with cashier accept off it is refused. (a) Keep. (b) Refuse it everywhere | (a) |
| D42 | A delivery zone that is switched off | Its areas then match no zone, so an address there gets the default delivery charge (nothing when none is set) and no zone minimum, on the till's quote and on the storefront. (a) Keep. (b) Refuse delivery to an address that matches only switched-off zones. (c) Keep, and word the switch on the Zones page as "Charge for this zone" | (a) |
| D43 | A scheduled campaign that comes due while WhatsApp cannot send | It stays Scheduled, the owner gets one notification, and it goes out within five minutes of WhatsApp being able to send again, however late that is. The owner can delete it or press Send now before then. (a) Keep. (b) Stop a campaign that is more than some hours late, and say how many | (a) |
| D44 | Open orders on the Daily Report tab of Order Taker Reports | They are no longer counted as orders or revenue, as in every other report; they stand in an Open column and a Still Open card. (a) Keep. (b) Count them as revenue again on this tab | (a) |
| D45 | An opening balance typed on a chart account | It posts no other side, so the Trial Balance and the Balance Sheet read Out of balance until the same amount is entered on the matching account, usually Owner's Capital; the Trial Balance page says so. (a) Keep. (b) Post it against Owner's Capital by itself, as the opening balances of payment accounts, suppliers and customers are | (a); (b) is not built |
| D46 | Who may read the Print Server token | It is shown in plain text on Settings, Point of Sale, which any admin session can open read-only, and `GET /settings` sends it to every signed-in member because the tablets need it to print. Saving it needs `settings.manage`. (a) Keep. (b) Hide it on the page, behind a show button, from members without `settings.manage` | (a) |
| D47 | "How many" on a Top spenders campaign | The campaign takes the N highest spenders who have a phone. Those who did not opt in to WhatsApp are skipped, so fewer than N messages can go out; the audience preview shows both numbers. (a) Keep. (b) Take the N highest spenders who can be reached | (a) |
| D48 | Cost of goods on the Financial report while "Deduct stock on sale" is off | Product & Deal then estimates the cost from the recipes. The Financial report (profit and loss, cards, daily trend, per-order rows) reads the stock ledger alone, so it shows no cost of goods for those sales. (a) Keep. (b) Show the recipe estimate on the whole Financial page | (a) |
| D49 | A guest's line for a dish that has sizes, sent with no size | The store page and the QR menu always send a size, so this is only a hand-made request. A dish priced only by its sizes (base price Rs 0) is refused: "Choose a size". A dish that also has a base price of its own is taken at that base price, which can be below its cheapest size. On the live server all four dishes with sizes have a base price equal to their cheapest size (read 29 Dec 2026). (a) Keep. (b) Always ask a guest for a size when the dish has sizes; the tests that order such a dish with no size then change | (a) |

Tasks only the owner can do (no choice to make):

| Task | Why |
|---|---|
| Paste the Search Console verification value (item 33) | Without it there are no real search queries to work from |
| Switch on Cloudflare "Always use HTTPS" (item 34) | Belt and braces over the app's own redirect |
| Rotate the tunnel token and the Tailscale secret (item 42) | Both were shown in a chat |
| Apply for FBR and PRA production access | Tax filing runs against the sandbox until a restaurant's credentials are set |
| Meta Business verification | Needed for the WhatsApp Cloud API. The linked-phone gateway works without it |
| Link EasAlpha's own WhatsApp phone in the super panel (`/super/settings`) | Login and invitation codes go out only from it. Until then, signing in with a phone code is switched off |
| Check WhatsApp with a real phone (item 58) | A scan cannot be done from the code |
| Name the pilot restaurants and their printer models | The pilot gate is two clean weeks of real trading |
| After the deploy of the 29 Dec 2026 review: run `finance:backfill_rider_float` on the live server, first as a dry run, then with `DRY_RUN=0` (item 67, `OPERATIONS.md` 8.4) | Rider float spends and adjustments made before the fix have no voucher, so Petty Cash stays overstated until the task has run. It dates its vouchers to the old business days, so the profit of those days changes by those spends: read the dry run first |
| After that deploy: run the read-only checks in `OPERATIONS.md` 8.4, and read the salary component list before the next payroll run | They list advances and payslips whose expense was voided before the fix (item 69), and employees whose own salary figure was ignored until now and is paid from the next run |
| After that deploy: press Resend on staff invitations that were sent by email before it | Their emails were never delivered, and the mail jobs still waiting from before the deploy will fail |
| After that deploy: look at Payment Accounts for a drawer that holds a balance with no open shift, and clear it with an adjustment (item 81) | An expense voided after its shift was settled left the money on the drawer; the fix covers new voids only |
| After the deploy of the second part of that review: close the Demo Cafe shift that has been open since 26 Nov 2026, at its till, or lock a day with Force lock | From this deploy on, a shift left open from an earlier day holds up the lock of every later day, so the Demo Cafe's Day close page reads "Not ready (1 open shift)" until that shift is closed. Closing it at the till records the real count; a forced lock closes it at its expected cash. No other business had such a shift on 29 Dec 2026 |
| After that deploy: run the read-only checks of the second part (`OPERATIONS.md` 8.4) | They list shifts left open from an earlier day, reservations whose deposit reads "not recorded" (its money is in no drawer, account or ledger, so each must be checked by hand) and campaigns that are still Scheduled or Sending. On 29 Dec 2026 the live server had no reservation with a deposit and no campaign |
| On the day of that deploy: do not run the daily birthday job by hand | The coupon code now carries the year. The job's own run at 09:00 is safe. A second run by hand on the day of the deploy would not find the coupons made that morning under the old code and would send those customers a second one |
| After that deploy: press Refresh on Reports, AI Pricing Analysis, or wait for the 05:00 job | The insights stored before the deploy keep their old figures until then |
| Before switching on the billing job (D27): confirm the invoices reported as paid, and set the Demo Cafe's trial end far ahead | The first run would otherwise invoice or lock accounts that must not be billed |

---

## 5. Lessons and standing rules

### From incidents

| # | Rule | Reason |
|---|---|---|
| 1 | `next.config.ts` never imports from `src/` | The production image does not ship `src/`. An import caused a site-wide 502 on 6 Dec 2026 |
| 2 | Before switching to Solid Cache, load the cache schema on the server and check the tables exist | On 29 Oct 2026 the cache database was empty and the API was down for about 20 minutes |
| 3 | Every comment in `deploy/.env` sits on its own line | Docker Compose reads `NAME=   # text` as the value `# text` |
| 4 | cloudflared runs with `--protocol http2` | QUIC connections from the office network dropped within seconds |
| 5 | Pin CI runner images (the API job runs on `ubuntu-24.04`) | `ubuntu-latest` moved and the Ruby setup failed, which blocked the deploy |
| 6 | Never tag a commit whose message has `[skip ci]` | GitHub skipped the desktop build for tag v0.4.0; it had to be started by hand |
| 7 | Never pick a method from a URL parameter; use a fixed name table | Brakeman failed CI on the reports endpoint on 24 Dec 2026 |
| 8 | "Today" is the branch's business day, never the UTC date. Pin time-based tests to midday in Karachi | Tests failed between 00:00 and 05:00 PKT |
| 9 | A finding from the local database is checked on the live demo before it is called a defect | On 22 Dec 2026 six "data defects" existed only in local test data |
| 10 | Do not run a production build beside a running dev server | The build replaces `.next` and the dev server breaks |
| 11 | The local demo has a real WhatsApp phone linked. Do not send test messages from it | Messages reach real people |
| 12 | Upload pictures through the real host name, never with a port in the Host header | The API stores the picture URL with that port |
| 13 | Use a browser-like user agent for scripted checks of the live site | Cloudflare blocks Python's default one |
| 14 | New guide pages go into `GUIDE_SLUGS` as well as the sitemap | Otherwise the page is missing from the hub and footer |
| 15 | Clear PIN pads in layout effects, not plain effects | The clear ran after typing started and CI failed on 8 Dec 2026 |
| 38 | A background job enters the business before it reads that business's rows, and its spec runs it as the app role (`as_app_role`) | Production never sent a WhatsApp message: the job saw no rows under Row-Level Security, and the specs had left that table out of the policies (found 29 Dec 2026) |
| 39 | A login code goes out only through a sender EasAlpha controls | Sent through a restaurant's phone, the restaurant could read it and sign in as that person |
| 40 | Check a feature that depends on an outside service on the live server's own records, not only in tests | 77 WhatsApp messages were stored and none was sent for four weeks before anyone looked |
| 41 | After a deploy, read the live server's API log for errors that no request shows | Live updates had failed since the first deploy (the cable database had no table); the screens fell back to asking on a timer, so nobody noticed (found 29 Dec 2026) |
| 42 | A refusal code that a client recovers from means one thing. `branch.not_allowed` is only for the branch the request works at; a record of another branch answers `branch.record_not_allowed` | The admin lets go of the picked branch on `branch.not_allowed`. While record refusals used the same code, opening another branch's order moved the member to another branch and the next save landed there (found in the check before the push, 29 Dec 2026) |
| 43 | A spec for a job, a mail job or a webhook runs as the live database role, and so does any read that crosses businesses | Lesson 38 again, three more times in one review: invitation emails were never delivered, the business switcher showed one business, and a Paddle renewal could not find its business. All passed their specs as the database owner |
| 44 | A fix that trusts what a till sends needs a bound, an audit line and someone who is told | The first fix for prices changed while a till was offline kept whatever price the queue carried, so a cashier could sell at any price. It is now kept only for a menu row changed in the last 24 hours, written to the audit log, and a lower price raises a notice |
| 45 | A guard that every controller must remember belongs in the base controller as the default, with a short list of what stays open | The read-only guard was one line per controller and about a dozen controllers that write never had it. The discount limit had the same shape: checked where a discount was added, passed by a table merge, so it is asked again where the order is settled |
| 46 | A job that starts to look at more rows gets a bound on the past | `PreorderDueJob` was widened to paid pre-orders with no limit on how long ago they were due. Its first run after the deploy would have announced every old paid pre-order whose lines the kitchen never bumped. It now looks no further back than twelve hours (found in the check before the push, 29 Dec 2026) |
| 47 | A fix that hides rows from a screen names exactly the rows it hides | The first fix for guest rounds on the kitchen display hid every line that was not sent yet. The unsent lines moved by a table merge were such lines, and the display was the only place the cook saw them. The display now leaves out only the round that waits for the cashier, and the merge sends the moved lines |
| 48 | When a status says that work was handed to a queue, the hand-over is saved in the same transaction as the status | A campaign was marked Sent and its delivery jobs were then put on the queue one by one after the commit. A worker stopped in between (a deploy) would have left the campaign Sent with messages that no job sends. The jobs now go to the queue in one piece inside the send's transaction |

### Product rules

| # | Rule | Reason |
|---|---|---|
| 16 | the original functional spec is the requirement. Extras stay, and nothing built is removed without the owner saying so | Owner's rule of 10 Oct 2026 |
| 17 | Plans from 25 Dec 2026: Starter has 2 tills, 10 staff, 1 branch and riders; Pro has 10 tills and 2 branches; Business is unchanged. Every plan is 27% cheaper (Rs 1,825, Rs 3,649, Rs 6,569; $13.87, $28.47, $50.37 a month; yearly is ten months). The price before the discount is kept as the list price and shown crossed out. Prices live in `Plan::DEFAULTS` and in `site-helpers.ts` `PLANS`: change both together | Owner's decision of 25 Dec 2026 |
| 17 | Admin pages follow the ARFAPOS spec for features, tables and headings. Colours, name and logo are always EasAlpha's own | Owner's rule of 23 Dec 2026 |
| 18 | Before building a screen that needs new data, say the model, columns and endpoint | Section 3.1 exists because layouts were shipped ahead of data |
| 19 | A setting that is stored but not yet used says so on the screen | An owner must not think a switch works when it does not |
| 20 | One revenue rule for every report, the journal and the profit and loss | Reports disagreed before the 7 Nov 2026 fixes |
| 21 | Money and stock rows are insert-only. A mistake is reversed with a new row and a reason | Every bill and the audit log stay explainable |
| 22 | Stock deducts once, when the order is completed | A unique index stops a second deduction; the safety-net job catches a missed one |
| 23 | The day lock applies to every money entry | Collections, expenses and vouchers once slipped past it |
| 24 | Sync records are signed by the session that made them. A manager PIN approves only the actions shown | A copied device token could once act as the owner |
| 25 | Imports are all or nothing | A half-imported file is worse than a refused one |
| 26 | Report PDFs are built in the browser through `easalpha-web/src/lib/pdf.ts`. Only customer bills are built on the server (Prawn) | One look for every report; bills must attach to WhatsApp |
| 27 | Error messages stay 10 seconds, top right, with a close button, in plain words that say what to do | Owner's preference |
| 28 | Money and short dates never break across lines in tables and PDFs | Found in both design reviews |
| 29 | Site pages claim only what the code does | Each claim is checked against the code before it ships |
| 30 | Modules a business did not ask for start switched off (customer accounts, payroll, waiter required, overdue reminders) | A deploy must not change how an existing till behaves or message anyone's customers |

### Working rules

| # | Rule | Reason |
|---|---|---|
| 31 | Push only when the owner says so. A push to `main` goes live | The pipeline is tests, images, deploy |
| 32 | Commits carry the owner's name only | Owner's rule for this repository |
| 33 | Migrations stay backward compatible for one release | Tills on the previous build keep working |
| 34 | Every money or stock rule has a named test | A rule without a test is not built |
| 35 | Deploy in working hours, not on a Friday evening | Someone must be there if a till stops |
| 36 | After a change to the till or admin, walk the screens in a browser, on the live demo too | Type checks and unit tests missed layout and data faults |
| 37 | No secrets, real passwords or PINs in the docs or the repo | Two secrets already need rotating (item 42) |

---

## 6. Suggested order for the next steps

Before the steps below: the owner's tasks after the two deploys of the 29 Dec 2026 review (the last rows of the
task table in section 4).

| Step | Work | Items | Why first |
|---|---|---|---|
| 1 | Owner's quick tasks | 33, 34, 42, D4 | An hour in total; closes a security gap and starts search data |
| 2 | Cleanup | 41, 44, 52, 56 | Small, lowers risk, makes the demo clean for clients |
| 3 | Desktop 0.7.0 | 25, 26, 27 | Clients see the new look; the till PC starts by itself |
| 4 | Settings that do nothing yet | 8, 9 | An owner who flips a switch expects it to work. Start with auto-print, order update PIN and the expense and report PIN |
| 5 | Money screens without data | 2, 3, 5 | Supplier payment reversal, liabilities and advance repayment are asked for by anyone who keeps books |
| 6 | Small data gaps | 4, 6, 10, 11, 16, 17 | Each under a day |
| 7 | Inventory gaps | 1, 7 | Needs the expiry date design first |
| 8 | Owner decisions, then their work | D1 with 13, D2 with 47, D7 with 19, D8 with 18 | Blocked until answered |
| 9 | Hardening | 45, 46, 48, 49, 50, 51, 53, 54, 58, 59, 60, 62, 83 | Before more clients go live |
| 10 | Till features | 15, 20, 21, 22 | Table move and merge first; dine-in clients will ask |
| 11 | Hardware | 29, 30, 28 | Needs the reader brand and the certificates |
| 12 | Site | 35, 36, 37, 38, 39 | Steady work once Search Console shows real queries |
| 13 | Later | 14, 23, 24, 32, 40 | Not asked for by a client yet |

## Older documents

On 24 Dec 2026 the docs folder was reduced to four files: `ARCHITECTURE.md`, `FLOWS.md`, `OPERATIONS.md` and this one. Everything they replace (the original functional spec, the ARFAPOS admin spec, the build log, the reviews, the phase plans and all screenshots) is still in git history. The last commit that holds them is `6c64df6`. To read one: `git show 6c64df6:docs/SPEC.md`. To list them: `git ls-tree -r --name-only 6c64df6 docs`.
