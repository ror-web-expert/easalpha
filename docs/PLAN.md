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
  (section 3.1), a desktop release for the new look, and a short list of owner decisions (section 4).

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
| 46 | Offline PIN on a copied device | A copy of a till's offline data can be tried against all 4-digit PINs. Only the wait at the till protects it. Longer PINs or a device-bound key would fix it | Medium |
| 47 | Manager reads salary figures | In expenses and in the audit log's before and after values. Depends on decision D2 | Small |
| 48 | Canteen worker list on devices | Till, tablet and token devices can read names and hashed reader ids; short ids can be recovered from the hash | Small |
| 49 | Order placing speed | Placing an order reads each line's product and modifiers one at a time | Small |
| 50 | Two shifts open on one till | Still allowed | Small |
| 51 | Flaky test | `pos-root.test.tsx` fails about one run in three under the full parallel suite | Small |
| 52 | Untracked files in the repo | 58 `scripts/tmp-*.mjs` files, `scripts/tmp-pdf-out/`, `easalpha-simple-mode/` and a root `node_modules/`. Delete or ignore | Small |
| 53 | Admin review of 30 Oct 2026, leftovers | Most were replaced by the rebuild. Re-check on the new pages: line charts with one point, columns that are "-" on every row, one default period for all reports, plural words ("1 accounts"), empty states with no next step | Small |
| 54 | Parity and audit checks | Run again: every screen against the spec, and every endpoint that writes money or stock called twice and cut off halfway | Medium |
| 55 | Direct Unpaid in the journal | A sale in the reports at once, in the journal only when paid. Kept by choice; the profit and loss shows a timing line | None unless the owner asks |
| 56 | Demo Cafe tax | PRA 16% was still active on the demo's products on 5 Dec 2026. The owner wanted tax off there. Flip Charges and Tax, Charge tax | Small |
| 57 | Plan features are not enforced | The till, staff and branch limits of a plan are enforced by the API (`plan.limit`, 403). The features of a plan (kitchen display, tables, inventory, tax, online ordering, payroll, loyalty, aggregators, own WhatsApp number, custom domain) are only shown on the pricing and plan pages: a Starter business can use all of them. The monthly WhatsApp allowance is counted, not blocked. Left open by the owner's choice on 25 Dec 2026 | Large if enforced |
| 58 | WhatsApp with a real phone | The fixes of 29 Dec 2026 were tested with a stand-in for WhatsApp (`scripts/whatsapp-e2e.sh` runs the whole chain that way, as the live server's database role) and against WhatsApp up to the code. With a phone, check: scan to connected, a receipt arrives, Send Logs moves to delivered and read, STOP opts the customer out, a restart of the gateway reconnects without a scan | Small |
| 59 | Baileys is a release candidate | The gateway runs `7.0.0-rc14`; `7.3.1` is published. The new line has other dependencies and one of them wants Node 22.18 or newer (the image is Node 20). Upgrade together with the image, then run item 58 again | Small |
| 60 | Linked phones are stored unencrypted | The files in the `wasessions` volume and in the nightly backup let whoever holds them send as that number and read its new chats. Encrypt the backup archive, or the volume | Medium |
| 61 | Meta Cloud API details | Template language is always `en`. Credentials are one set for the whole server (the per-business fields under WhatsApp API are stored only). Check both before a business is moved to the Cloud API | Small |
| 62 | Demo Cafe and WhatsApp | The demo's customers and staff have made-up mobile numbers. With a phone linked there, a demo payment or payslip would message whoever owns those numbers. Keep the demo unlinked, or switch Sending off there, or give the demo customers numbers EasAlpha owns | Small |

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
| 9 | Hardening | 45, 46, 48, 49, 50, 51, 53, 54, 58, 59, 60, 62 | Before more clients go live |
| 10 | Till features | 15, 20, 21, 22 | Table move and merge first; dine-in clients will ask |
| 11 | Hardware | 29, 30, 28 | Needs the reader brand and the certificates |
| 12 | Site | 35, 36, 37, 38, 39 | Steady work once Search Console shows real queries |
| 13 | Later | 14, 23, 24, 32, 40 | Not asked for by a client yet |

## Older documents

On 24 Dec 2026 the docs folder was reduced to four files: `ARCHITECTURE.md`, `FLOWS.md`, `OPERATIONS.md` and this one. Everything they replace (the original functional spec, the ARFAPOS admin spec, the build log, the reviews, the phase plans and all screenshots) is still in git history. The last commit that holds them is `6c64df6`. To read one: `git show 6c64df6:docs/SPEC.md`. To list them: `git ls-tree -r --name-only 6c64df6 docs`.
