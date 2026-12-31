# EasAlpha: how the product works

State on 29 Dec 2026. This file describes the flows: who does what, on which screen, and what the system records.
It replaces the older feature, spec and plan documents. How the system is built is in `ARCHITECTURE.md`.

EasAlpha is a cloud restaurant POS. It has three code folders: `easalpha-web` (Next.js: admin panel, till, kitchen,
rider, storefront), `easalpha-api` (Rails API, PostgreSQL) and `easalpha-desktop` (Electron shell around the till that
prints and opens the cash drawer).

Words used here:

| Word | Meaning |
|---|---|
| Business | One restaurant company. Every row in the database belongs to one business. |
| Branch | One outlet of a business. Orders, shifts, stock sections and the business day belong to a branch. |
| Till | The selling screen at `/pos`, in a browser or in the desktop app. |
| Khata | A customer's credit account. |
| Business day | The trading day of a branch. It can end after midnight (section 14). |
| Minor units | Money is stored as whole numbers of the smallest unit (paisa). Rs 100 is 10000. |

Contents: 1 Roles and screens, 2 Order lifecycle, 3 Kitchen and token screens, 4 Delivery and riders, 5 Online and QR
ordering, 6 Stock, 7 Khata, 8 Money, 9 People, 10 Canteen, 11 Loyalty and discounts, 12 Admin panel, 13 Offline,
14 Business rules, 15 Walk-through order for testers.

---

## 1. Roles and screens

### 1.1 Screens

| Screen | Address | Who uses it | Sign-in |
|---|---|---|---|
| Admin panel | `/admin` | Owner, manager, accountant | Email and password at `/login` |
| Device setup | `/setup` | Owner or manager, once per machine | Email and password, then pick what the machine is |
| Till | `/pos` (simple mode starts at `/pos/home`) | Cashier, waiter with a tablet | Paired device, then 4-digit PIN at `/pos/pin` |
| Kitchen display | `/kitchen` | Kitchen staff | Paired device, then PIN |
| Token screen | `/token` | Customers (ready orders) | Paired device, no PIN |
| Queue screen | `/queue` | Customers (preparing and ready) | Paired device, no PIN |
| Rider app | `/rider` | Rider, on a phone | Paired phone, then the rider's PIN |
| Canteen kiosk | `/canteen` | Factory workers | Paired device, no staff login |
| Canteen counter | `/canteen/serve` | Canteen server | Paired device, no staff login |
| Storefront | `/store/<slug>` | Public customers | None |
| QR table page | `/q/<token>` | Guests at a table | None |
| Bill link | `/bill/<token>` | Khata customers | None (signed link, valid 120 days) |
| Super panel | `/super` | EasAlpha staff | Its own login, never the admin session |

A machine is set up once. A manager opens `/setup`, signs in, picks the role of the machine (till, kitchen display,
token screen, queue screen, order-taker tablet, rider phone, canteen kiosk or counter), names it and sets PINs. After
that staff only see the PIN pad. A 6-digit pairing code from Admin, Settings, Signed-in devices is the fallback. Device
kinds are in `easalpha-api/app/models/device.rb`.

### 1.2 Default roles

Every new business gets seven roles (`easalpha-api/app/models/role_template.rb`). The owner can copy and edit them.

| Role | Opens | Can do | Cannot do |
|---|---|---|---|
| Owner | Everything | Everything, including modules, billing and payroll | Nothing is refused |
| Manager | Admin, till, kitchen | Everything except payroll, settings and billing. Approves with a PIN | Change settings, run payroll, manage the plan |
| Cashier | Till | Take orders, edit sent orders, discount up to 10 percent, take payment, reprint, own shift, cash in and out, open drawer, collect khata, record expenses, add customers | Void, refund, discount above 10 percent (all three need a manager PIN) |
| Waiter | Till (tablet) | Take and edit orders, see the kitchen and the menu, see customers | Take payment |
| Kitchen | Kitchen display | See and bump orders, record waste | Anything on the till, and the queue of online and QR orders |
| Rider | Rider app | See own deliveries, collect cash on delivery | Anything else |
| Accountant | Admin | Read all reports and finance, record expenses, read the audit log | Sell, change settings |

### 1.3 Staff types

Each staff member has a type, and each type has its own admin screen under Staff.

| Type | Admin screen | Notes |
|---|---|---|
| Admin staff | Staff, Admin Staff | People who sign in to the admin panel. Manage Access edits their permissions. |
| Cashier | Staff, Cashiers Management | Till users. Cashier Sessions lists each login with duration and settlement state. |
| Order taker | Staff, Order Takers | Waiters. The till's waiter picker lists only these people. |
| Rider | Riders, Delivery Boy Management | Permanent and temporary riders. |

Employees (for payroll and attendance) are a separate list under Payroll, Employees. An employee may be linked to a
staff login.

---

## 2. Order lifecycle on the till

### 2.1 Two tills, one engine

The till has two looks. The logic is the same (`easalpha-web/src/app/pos/page.tsx`).

| | Classic till | Simple mode |
|---|---|---|
| Switch | A choice: `pos.simple_mode` off | `pos.simple_mode` on, in Settings, Point of Sale, Display Settings. On by default for every business; one that switched it off keeps the classic till |
| After the PIN | Sell screen | Home (`/pos/home`): New Order tile, Active orders, counts for Preparing, Unpaid, Paid and Waiters, and the Quick actions: Orders, Kitchen display, Expenses (PIN), Reports (PIN), Rider orders, QR orders, Web orders, Marketing, Shift & cash, and More (Customers, Settings, Tables, Waiters, Calculator, Attendance). A tile the role cannot use is left out |
| Menu | Category tabs and item tiles | Compact photo menu: categories with pictures in a white bar on the left, the order type and the search above the tiles, the cart on the right. Favourites first, every category on one scrolling page. `pos.simple_mode.columns` tiles in a row (7, from 3 to 8; fewer on a small screen) |
| Size | One size | `pos.simple_mode.size`: automatic (compact with a mouse, larger buttons on a touch screen), compact or touch |
| Bars | The admin colours | A navy to teal bar on top and one below on every screen. The dashboard's top bar has the greeting, who and where, the version, role, plan and hours, the clock with seconds, and the icons: Daily sales, Cash analytics, Refresh, Dark mode, Offline orders, Pending from earlier days, Printer status, Help and support, Settings, Log out. Every other screen has the short bar: Dashboard, the screen's name, Online, the person, Lock. The bottom bar has the screen's keys, the shift and the unpaid orders |
| Sizes and extras | A sheet over the menu | A full page |
| Payment | A dialog (F8) | **Pay** (F10) places the order and opens the Quick Pay window. Discounts, tips and split bills are on the full page, under More options |
| After payment | Receipt dialog | Order confirmed page with the token number |
| Paper | Kitchen ticket and receipt | Order slip, add-on slip, payment slip |
| Tabs | Sell, Orders, QR orders, Delivery, Shift, Campaign, Attention | Opened from the dashboard, each with a Dashboard button; F1 starts a new order from any of them |
| Expenses and Reports | In the admin panel only | A 4-digit PIN, the cashier's own or a manager's, opens the admin's own pages between the till's bars. The PIN's holder needs the area's permission; five wrong PINs lock the till as at sign-in. It lasts about 15 minutes, then asks again; Dashboard, Lock, the idle lock and a reload close it. It needs the internet and never touches an admin login saved in the browser. Every opening is in the activity log (`pin_unlock`). Customers and Attendance open the same way on the cashier's own sign-in, without a PIN |
| Daily sales | - | The top bar's icon or F9: one business day, live or earlier, with Summary, Order sales, Detailed report, Cash, Day book and My report; Print, WhatsApp and PDF. Total sales counts completed orders only; open ones are under Unpaid. Needs a reports permission (Cash and Day book also `finance.view` or `reports.view_all`); anyone else sees their own day |
| Selling | - | "This till sells from" picks a selling area when areas are on. The star on an item card puts it in Favourites, and Arrange moves items by hand; both need `menu.edit`. A cart line has its own note and discount. Order & Pay (F10) places the order and takes the money |
| Orders | - | The order's page has Print bill, Print token (Print update once items were added), Add items, Takeaway, Delivery and Reopen, then Pay, Cancel and Complete. A cancelled order cannot be changed and still lists its items. History and changes lists every event with who and when: placed, edited, type changed, discount, payment, refund, printed, cancelled, completed, reopened. A voucher's discount writes no event |
| Customers | - | `/pos/customers`: totals (with `customers.manage`), search, Active, Deactivated and All, a payment against an account, the side panel with this month's ledger to print or the balance to send on WhatsApp, Add customer and Import CSV. It needs the internet |
| Approve or reject on the order page | - | An order from the website (Web in the list, Web order on its page) or a table card that still waits shows Approve and Reject on the till's order page; an order the kitchen has never had shows nothing else, and F8 and F10 take no payment on it. What waits is the live queue of `GET /qr_orders`. A delivery is not a web order by itself: cashiers punch deliveries too |
| Settings | - | `/pos/settings`: 15 categories and Keyboard shortcuts, with 13 pages under POS & orders (`easalpha-web/src/lib/till-settings.ts`). Whoever runs the store (`app.admin`, so a Manager) sees every tab; changing the store's settings needs `settings.manage` or the 4-digit PIN of someone who has it (`POST /devices/pin_unlock`, area `settings`, about 15 minutes, dropped on lock and when Settings is opened afresh). A page opened from a tab has a Settings button that goes back to that tab. A cashier sees Appearance, Updates, Backup & recovery and Keyboard shortcuts, and Customers when the role allows it. Store profile, customer groups and insights, WhatsApp, Feedback QR, Fingerprint and Plan & billing open the admin's own pages between the till's bars |

**Settings that act on the till (31 Dec 2026).** Auto-print has a list of order types for the token and one for the
receipt (`pos.auto_print.*`), every type on unless the store changes it. Order rules can ask for a table on dine-in and for the order type at
the start of each order; both are the till's own checks, so an offline order is never refused for them later. Web orders and
tablet orders each have a sound, a tone and an on-screen message; the tablet sound follows the web sound until it is set.
"Success and info messages" off leaves only errors. The tones are made in the browser (`lib/tones.ts`), with no sound files.

**Keyboard shortcuts.** Each login can move an action to another key (F1 to F10, Insert, Page Up, Page Down); choosing a key
in use swaps the two. They are kept in that browser (`easalpha.keys.<membership>`), so another till starts from the standard
keys. Code handles the standard key: `tillKey()` translates the one pressed, `keyName()` gives the one to show.

The printer icon's dot is green when a printer is added in the desktop app or the print server answers, red when neither
is so or a test slip failed, and grey when the till prints through the browser. A printer that is switched off shows only when
something is printed, so the card has Print test slip. The green dot on the store's letter means WhatsApp messages can go
out (`GET /whatsapp/status`, any signed-in member; it returns yes or no and never the number). Cash analytics, Offline
orders and Settings are hidden from roles without them.

Both tills have an Orders panel inside the sell screen (F7 switches between Menu and Orders), with filters for the
state (Open, Unpaid, Paid, All) and the waiter (every order taker by name, with a count). In Simple mode the left bar has Menu, Orders and
Tables; Tables picks a table for the order, or opens the running order of an occupied one, which is refused while the cart holds
items not placed yet. A cashier can open an
order, take payment with Quick Pay and complete it without leaving the page. In Simple mode the order list takes the
place of the categories and the order opens in the middle; the cart stays. With no order open the middle shows the menu.

Keyboard: F1 new order, F2 search, F3 customer, F4 hold, F5 send to kitchen (classic only), F6 waiter, F7 Orders
panel, F8 Place Order (classic: pay), F9 print bill, F10 Pay (classic: exact cash), `?` lists the keys.

### 2.2 Order types and sources

| Order type | Use | Extra data |
|---|---|---|
| `dine_in` | Guests at a table | Table, optional service charge |
| `takeaway` | Collected at the counter | None |
| `walk_in` | Counter sale | None |
| `delivery` | Sent with a rider | Customer, address, zone, delivery charge |

An order also has a source: `till`, `qr`, `online`, `app`, `phone`, `foodpanda` or `kiosk` (canteen meals).

Two rules can stop an order per type (Settings, Point of Sale):

| Rule | Setting | Default |
|---|---|---|
| Customer required | `pos.customer_required.<type>` | On for delivery only |
| Waiter required | `pos.order_taker.required.<type>` | Off for all four types |

Both rules apply to orders from the till and the app only. Guest orders (QR, website, Foodpanda) are never asked.

### 2.3 Statuses

The database holds fine-grained statuses. Screens and filters show the simpler names
(`easalpha-api/app/services/orders/spec_status.rb`).

| Shown as | Internal status | Meaning |
|---|---|---|
| Pending | `draft`, `held`, `placed` | Being built, on hold, or sent and not started |
| Preparing | `preparing` | Kitchen pressed Start |
| Ready | `ready`, `served` | Kitchen bumped it, or it was handed over |
| Dispatched | `dispatched` | A delivery has left |
| Completed | `paid`, `closed` | Finished. Counts as revenue |
| Cancelled | `voided`, `refunded` | Voided before payment, or fully refunded |

"Open" means Pending, Preparing, Ready or Dispatched.

Payment status is separate:

| Shown as | Meaning |
|---|---|
| Paid | Fully paid in money |
| Pending | Part paid |
| Unpaid | Nothing paid |
| Account | Paid, with at least one part on khata |
| Complimentary | Staff meal or complimentary order |

### 2.4 Taking an order

1. The cashier signs in with a PIN. If the business requires a shift for cash, the payment screen offers to open one.
2. The cashier picks the order type. For dine-in the cashier picks a table.
3. The cashier picks the waiter (F6) when the type requires one. The picker lists the branch's active order takers. A
   waiter signed in on a tablet is filled in automatically. The till never remembers the last waiter.
4. The cashier picks a customer (F3) when needed: search by name, phone, khata number, roll number, room or guardian
   phone, or add a new one.
5. The cashier adds items: tap a tile, scan a barcode, use Quick Add, or search. An item with sizes or extras opens the
   modifier screen (size, modifier groups, kitchen note, quantity). A deal adds its fixed items as one line.
   A deal with options (items in a choice group, for example a drink: cola or chai) asks for one choice per group
   before it can be added; nothing is chosen for the cashier. The chosen item shows under the deal on the order, the
   kitchen slip and the receipt. The server refuses a deal sent without its choice (`deal.choice_missing`) or with
   two of one group (`deal.choice_invalid`). The QR page asks the same way.
   An extra must be one that the line's product offers, in a whole number from 1 to 20. An extra that lowers the
   price counts once, and the extras never take a line below zero. A line from a guest (QR page, website) carries a
   whole quantity from 1 to 99 and only extras that are on sale.
6. The system prices each line: the price for the order type, modifiers, the product's own discount, then tax. When
   the cashier has chosen a tax rate or No Tax for the order, every line added later follows that choice.
7. The cashier sends the order (F5 on classic). On the simple till **Place Order** (F8) sends it to the kitchen, keeps
   it unpaid in Orders and empties the cart; **Pay** (F10) does the same and opens Quick Pay. Closed without paying,
   the order waits in Orders. Hold (F4) parks a draft instead. The red cross empties the cart, with an Undo.
8. On the simple till, picking a waiter places a new order at once. Undo, for five seconds, cancels it and brings the
   items back; a role that may not cancel needs a manager's PIN. With an empty cart, on an order already placed, or on
   a delivery with no address, picking a waiter only sets the name.

The till offers Dine-in, Takeaway and Delivery. Walk-in is no longer offered: a counter sale is a Dine-in with no table,
so Dine-in's prices and service charge apply to it. Older walk-in orders keep their type in reports and are listed under
Dine-in on the till. Canteen orders still use the type inside.

What the system records when an order is placed (`Orders::Transitions.place!`):

- the business day and the day's serial number for the branch. Together they make the order's day number,
  day-month-year then the serial: `281226-6` is order 6 of 28 Dec 2026. A business with more than one branch has the
  branch code in front (`MAIN-281226-6`). The till shows it beside `#6` on the order and in the Orders list, and the
  search finds an order by it;
- status `placed`, each line marked `sent`;
- a kitchen ticket of kind `new`;
- a story entry "punched" with the user, device and amount;
- a delivery record for a delivery order.

Each line stores a snapshot of name, price, tax, recipe cost and the product's own discount (its type and value) as
they stood when the line was made. Later menu changes never change old orders: a new price or a new product discount
applies to lines made after it. Saving an order reprices its lines only when the order type is changed; the lines
then take the new type's prices and the product discount of that moment.

Permission-gated actions on a line, each written to the audit log: open item with a typed name and price
(`items.open`), price override (`prices.override`), staff meal or complimentary with a reason (`orders.staff_meal`).

### 2.5 Adding items and changing a sent order

1. The cashier finds the order: Orders panel, the waiter chips on the Open tab, or search by serial, table, customer
   or waiter name.
2. The cashier adds items and sends again.
3. The system sends a kitchen ticket of kind `changed` with only the new lines. A removed line sends a `cancelled`
   ticket. In simple mode an add-on slip prints with the same token and only the new items.
4. Changing a line to another size makes a new line. The slip prints the new line with "Instead of" under it.
5. Changing the waiter on a sent order writes "Waiter changed: A → B" in the order's story.

Editing a sent order needs `orders.edit_after_send`.

Taking every item off a sent order is refused for everyone, managers included (`order.empty`): that is a cancelled
sale, so the order is voided with a reason instead. An order with no items left cannot be completed either. A draft
or a held order was never sent and may be emptied.

### 2.6 Payment

1. The cashier opens payment (F8) or Quick Pay from the Orders panel.
2. Optional rows, each behind a setting under Settings, Point of Sale, Payment Screen:

   | Row | Setting | Notes |
   |---|---|---|
   | Discount, coupon, voucher | `pos.payment.discounts` | Percent or fixed, with a reason. Off: the server refuses discounts |
   | Service charge | `pos.payment.service_charge_editable` | Pre-filled from Charges & Tax for the listed order types (dine-in by default) |
   | Tip | `pos.payment.tip` | Recorded on the order. Shared to staff in the payroll run |
   | Split the bill | `pos.payment.split_bill` | Several people, one bill (section 7.4) |
   | Loyalty points | `loyalty_enabled` | Redeem points as a discount (section 11) |

3. The cashier picks one or more methods. Several methods on one order is a split payment.
4. The cashier confirms. The server takes all parts in one transaction (`Payments::Processor`).

Payment methods (`easalpha-api/app/models/payment_method.rb`):

| Method | Kind | Needs a reference | Works offline |
|---|---|---|---|
| Cash | cash | No | Yes |
| Card | card | Yes | Yes |
| EasyPaisa, JazzCash | wallet | Yes | No |
| Bank transfer | bank | Yes | No |
| Raast QR | qr | Yes | No |
| Khata (account) | khata | No | Yes |
| Others from the catalogue (uPaisa, SadaPay, NayaPay, banks) | wallet or bank | As set | No |

What the system records on payment:

- one payment row per part, each with its payer;
- a posting to the payment account linked to the method (the cashier's own drawer account for cash when Cashier Drawer
  is on);
- a balanced journal voucher that splits the sale into net sale, tax, service and delivery charges, tips and rounding;
- when the order is paid in full: the receipt number, status `paid`, customer order count and spend, loyalty points,
  and a tax invoice when tax reporting is set up;
- stock deduction (section 6.2).

An order can also become fully paid without a new payment, when its total falls to what a part payment already
covered. It then gets the same first-paid steps (customer count and spend, points, tax invoice) once, when it is
completed. A free order (a staff meal, or a total of nothing) completed without a payment gets a receipt number but
no customer count, no points and no tax invoice.

Rules the processor applies:

- The discount limit is asked once more before the money is taken (section 2.7).
- A voucher that gives nothing on the order as it stands, and points above the loyalty cap, go back to the customer
  when the order is paid in full or completed (section 11).

- Cash above the amount due is change. Any other method above the amount due is refused.
- A method marked "needs reference" is refused without one.
- A khata part checks the customer's limit and credit hold (section 7.3).
- A locked business day takes no payment.
- Sending the same payment id twice records it once.

### 2.7 Discounts

Discounts apply in this order: the product's own discount, then order discounts in the order they were added.
Order-level discounts are spread over the lines so that tax is worked out on the discounted amount.

| Kind | Who applies it | Limit |
|---|---|---|
| Manual percent or fixed | Cashier, with a reason | The role's limit (Cashier 10 percent), for all manual discounts on the order together. Above it a manager PIN is asked and both names are saved |
| Coupon (promotion with a code) | Cashier types the code | The promotion's own rules, minimum order and use limit. A promotion saved without a code is applied to no order |
| Voucher | Cashier types the code | Never counts against the cashier's limit. A personal voucher works only for its customer. Below its batch's minimum spend it gives nothing |
| Regular discount | The system | Automatic by recency tier (section 11) |
| Membership card | The system | Automatic for a customer with a live card |
| Loyalty redemption | Cashier | Capped at a percent of the bill |

How the discount limit is applied (`Orders::DiscountLimit`):

- It counts the manual discounts nobody who may go above the limit stands behind: no manager's PIN is on them, and
  the member who gave them cannot go above the limit alone. Coupons, vouchers, points, the regular discount and
  membership cards never count. A discount on a line that was taken off the order gives nothing and is not counted.
- It is asked when a discount is added and when a save changes the order. A save of an order that was already above
  the limit before the edit is not held up.
- It is settled at payment: when money is taken for the order, and when an order is completed with nothing more to
  pay, the order must be inside the limit or carry a manager's name. A manager taking the money stands behind the
  discounts; otherwise the till asks for a manager PIN. This catches the roads round the first two checks, such as
  two tables merged into one order or a guest round rejected after a fixed discount was given.
- A voucher's minimum spend and the points cap are checked again every time the order is priced, so an order cut
  after the discount went on gets a smaller discount, or none.

### 2.8 Tax

- The master switch is `tax.enabled` (Settings, Charges & Tax). Off: new orders carry no tax, the till hides the tax
  choice, and receipts print no tax number. Saved tax rates stay for later.
- Each tax rate is inclusive or exclusive (`easalpha-api/app/models/tax_rate.rb`). Inclusive tax is taken out of the
  price. Exclusive tax is added on top.
- A tax rate can be linked to a finance account. The cashier can choose a rate or No Tax on the order. The choice
  re-prices every line while the order is editable, and every product, deal or open item added afterwards carries
  the same choice.
- A product's tax is its own rate while that rate is active, else the default rate (`TaxRate.for_sale`). Food cost
  and Product Analysis work out the price before tax with the same rule.
- Tax invoices go to the tax authority through a queue (Finance, Tax invoices). A failed send is retried by a job.

### 2.9 Unpaid orders and reopening

Unpaid:

| Till | What "Unpaid" does |
|---|---|
| Simple mode | Always places the order and keeps it open (Preparing, Unpaid). Take payment and Complete are on the Orders screen. |
| Classic till | With `pos.order_behavior.direct_unpaid_orders` on and the `PLACE_UNPAID_DIRECT` permission, the order is completed unpaid and shown as Unpaid in reports. |

A completed order reads Paid only when its money is in.

Reopen:

1. A user with `REOPEN_ORDER` (or a manager PIN) reopens a completed order.
2. The order returns to `served` and keeps its payments. The story counts each reopen.
3. The user edits it. Deleting a line needs `DELETE_ORDER_ITEM`. Lowering a quantity needs
   `MODIFY_REOPEN_DECREASE_QTY`. A user with the `REQUIRE_PIN_FOR_ORDER_UPDATE` restriction must give a PIN to save.
4. Stock follows the edit by the difference only.
5. The order must go through the payment screen again. If the total fell below the money the order still holds
   (what was paid less what was already refunded), the server refuses to complete it until the difference is
   refunded. Money already given back is not asked for a second time.

### 2.10 Void and refund

| | Void | Refund |
|---|---|---|
| When | Before the order is paid | After money was taken |
| Permission | `orders.void`, or a manager PIN | `orders.refund`, or a manager PIN |
| Needs | A reason | A reason, an amount and a method |
| Order becomes | `voided` | `refunded` when the whole amount goes back |
| Kitchen | A `cancelled` ticket if it was sent | Nothing |
| Stock | Not cooked yet: returned (when Return stock on cancellation is on). Ready, served or dispatched: recorded as waste | Full refund: the stock stays out and is recorded as waste, because the food was made. Only when the manager switches on "Cancelled before it was made" in the refund dialog do the items go back (and only while Return stock on cancellation is on). Part refund: no stock moves |
| Also | Table freed, vouchers and coupon uses given back, loyalty points returned, owner alerted on a large void | Money leaves the account it is refunded from. Full refund: the points the order earned are taken back and the points spent on it are returned. Part refund: no points move |

- A paid order cannot be voided. It is refunded.
- Cancel and refund are two things (owner's rule, 30 Dec 2026). A cancel (void) is an order punched by mistake or
  called off before it was made: its items go back to stock. A refund is money given back for food that was made:
  the stock is used up and its full cost stands as waste. Stock leaves at payment, so an order punched by mistake
  and already paid can only be refunded; for that case the refund dialog has the switch "Cancelled before it was
  made: items go back to stock", off unless the manager turns it on.
- A cash refund leaves a till. At the till it is the cashier's own open shift. From the admin page the dialog asks
  "Cash comes from": the branch's only open till is chosen, several open tills must be picked from, and "Company
  cash, not a till" books it to the company's cash account. With several tills open and none named the server
  refuses (`refund.till_required`). The till's expected cash goes down by the refund.
- A void after cooking writes the recipe ingredients and extras of the order's lines out of stock as waste, also when
  the order had taken no stock yet. Packaging is not wasted. Nothing is written while Deduct on sale is off.
- A delivery order cannot be voided while its rider still holds the cash collected for it (section 4.3).
- A refund to khata goes back to the account the money came from. When nobody is named, it goes to the one account
  that still carries part of the order. When several accounts do, the server asks whose (`refund.customer`) and the
  cashier picks. When none does, it is store credit for the order's customer. The walk-in customer has no account
  and is refused. A person's refund is capped at what their share put on their account.
- A refund in money is capped so that an amount already given as store credit is not paid out again in cash.
- An order on a locked day cannot be voided or refunded until a manager reopens the day.
- Nothing financial is ever deleted. "Delete order" in the admin Orders list is a void with a reason.
- A member limited to some branches cannot open, change, pay, void or refund an order of another branch
  (`branch.not_allowed`, 403). The same holds for a record from a till's offline queue, for the kitchen's start and
  bump, and for accepting or rejecting a QR order.

### 2.11 Receipt and slips

| Paper | When | Content |
|---|---|---|
| Kitchen ticket | On send, per station | Serial, order type, table, waiter, lines for that station |
| Bill (F9) | Before payment | Lines and total, marked as not paid |
| Receipt | On full payment | Store block, receipt number, date, waiter, lines, discounts, charges, tax, rounding, each payment part with its payer, change, khata balance, footer, optional QR and barcode |
| Reprint | On request (`receipts.reprint`) | The same receipt marked DUPLICATE. Logged |
| Order slip, add-on slip, payment slip | Simple mode | Order slip on placing, add-on slip for new items with the same token, payment slip on completion |

- The receipt number is the order's day number (section 2.4): `281226-6`, with the branch code in front when the
  business has more than one branch. An order paid before 30 Dec 2026 keeps the number it was printed with (year
  first, `261228-MAIN-6`) and is still found by it. The barcode on the receipt finds the order again when scanned
  at the till. A slip printed before payment shows the same number as "Order no".
- The waiter's name always prints. The cashier's name and the business email print only when their switches are on
  (Settings, Branding).
- Paper width is 58 or 80 mm.
- The desktop app prints straight to ESC/POS printers and opens the drawer. Order-taker tablets print through the
  desktop's print server. In a browser the till uses the browser's print dialog.
- A failed print shows a message that says what to do. The simple confirmation page says "Order slip not printed".

### 2.12 Tables

- Admin, Tables: floors, tables with code, seats and status (available, occupied, reserved, bill requested,
  maintenance), a floor plan editor and a printable QR card per table.
- On the till a dine-in order occupies its table. Paying, completing or voiding frees it.
- An order can be moved to another table, and two tables can be merged into one order. When the order that takes
  the lines is already with the kitchen, the lines of the other order that the kitchen has not had yet are sent
  with the merge, on a `changed` ticket. A guest round on the absorbed order that still waits for the cashier is
  not sent.
- Picking a waiter on a dine-in order also sets the table's waiter.
- Admin, Customers, Reservations: bookings with status booked, confirmed, seated, completed, no show or cancelled.

Reservation deposits:

- A deposit is taken when the table is booked. It needs a customer and a payment method, and it is recorded at once
  as a payment on the customer's account, so customer accounts must be switched on. A deposit with no customer or
  no method is refused (`reservation.deposit_customer`, `reservation.deposit_method`), and the Book button stays off
  while a deposit is typed with no customer picked.
- The deposit of a booking cannot be changed afterwards (`reservation.deposit_fixed`). More money, or money given
  back, is recorded under Customers, Customer Payments.
- "Deposits held" on the page adds up the deposits that have a recorded payment, of bookings that are not
  cancelled. A booking saved before 29 Dec 2026 with a deposit and no payment keeps its figure and shows "not
  recorded" under it; that money is in no account.

---

## 3. Kitchen display and token screen

### 3.1 Kitchen display (`/kitchen`)

The bar under the header has a search (token, table, waiter or item), New to old or Old to new, and Tab view or Column view;
the last two are remembered on that screen. It also says whether the order sound, the timeout and the red alert are on. The
new order tone and how often it repeats are in Settings (`pos.kds.new_order_tone`, `pos.kds.sound_repeat`).

The board is light, with three columns, **Placed**, **Preparing** and **Ready**, the newest on top.

1. A placed order appears as a card: serial, order type, table, waiter and its lines. A timer runs on each card, in
   minutes and seconds for the first hour, then as "1 h 05 min".
2. The cook presses Start. The card moves to Preparing (an order paid at once too, by its lines).
3. The cook ticks a single line, or presses Ready. When every line is done the card moves to Ready. It leaves the board
   an hour later, or 15 minutes later when the order was already paid.
4. A changed order shows the added lines. A cancelled line or order shows as cancelled.

Stations:

- A product belongs to a station (Products, Stations), for example Grill or Drinks.
- The display has a station filter. On one station's screen, Ready finishes only that station's lines. The card
  then reads "Done here, waiting for other stations".
- A deal whose parts belong to different stations shows each part on its own station.
- Each station can print its own kitchen ticket.

Other rules:

- Paying is not cooking. An order paid at once stays on the display until its lines are bumped.
- A guest's round that still waits for the cashier (section 5.2) is not on the card. Its lines appear when the
  cashier accepts the round, and never when it is rejected. Every other line that is not sent yet stays on the
  card.
- A pre-order appears two hours before it is due, and a "Pre-order ... is due at ..." notification is raised once.
  This also holds for a pre-order that is already paid in full, as long as the kitchen still has lines of it to
  make. A finished or voided pre-order is not announced, and neither is one that was due more than twelve hours ago.
- Canteen meals never appear. They are served from the day's plan.
- An order nobody touches does not stay for ever (Settings, Point of Sale, KDS Timer; 0 switches a step off):

  | After | What happens |
  |---|---|
  | 10 minutes in Placed (`pos.kds.reminder_minutes`) | The board beeps, again after each such wait, and the till is told once |
  | 60 minutes in Placed (`pos.kds.auto_prepare_minutes`) | It moves to Preparing by itself, with a beep |
  | 60 minutes in Preparing (`pos.kds.auto_ready_minutes`) | It moves to Ready by itself, with a beep |

  The server does the moving every minute, so it works with the kitchen screen closed, and the order's history says
  "moved automatically". It applies only where a kitchen screen is in use: a kitchen that cooks from printed slips
  never presses Start. An order the timer made ready is left out of the average
  preparation time, since its time says nothing about the cook.
- Settings, Point of Sale, KDS Alerts: a sound on a new order (on unless switched off), which also
  sounds on the till and the board when an order is ready, minutes after which a pending card turns red, and a
  sound when it turns red.
- The display needs `kitchen.view`. Bumping needs `kitchen.bump`. A staff login that holds only the `KDS` permission
  can do nothing else.

### 3.2 Token and queue screens

| Screen | Shows | Refresh |
|---|---|---|
| `/token` | "Ready for pickup": the labels of ready orders. A new one flashes for 8 seconds with a chime | Live, plus every 10 seconds |
| `/queue` | Two columns: Preparing and Ready | Every 5 seconds, chime on a new ready order |

Both have a sound switch on the screen. Neither needs a staff login.

---

## 4. Delivery and the rider app

### 4.1 A delivery order

1. The cashier takes a delivery order with the customer and address. The delivery charge is pre-filled from Charges &
   Tax (percent or fixed). A delivery zone (Riders, Zones) can set its own charge. The cashier can change or remove it.
2. Placing the order creates a delivery with status `unassigned`.
3. A cashier or manager assigns a rider on the till's Delivery tab or Admin, Riders, Delivery board. The rider gets a
   push notification. A rider who is inactive, or a temporary rider whose lifetime is over, cannot be assigned.
4. The rider moves the delivery in the rider app.

| Delivery status | Set by | Effect |
|---|---|---|
| `unassigned` | System | Waiting for a rider |
| `assigned` | Cashier or manager | Rider becomes busy |
| `picked_up` | Rider | The order becomes Dispatched |
| `on_the_way`, `arrived` | Rider | Shown on the till when `delivery.rider_status_on_orders` is on |
| `delivered` | Rider | Rider enters the cash collected. Rider becomes available when no other delivery is open |
| `failed` | Rider, with a reason | Can be assigned again |

A rider marking an order delivered does not close it. The cashier takes the payment and completes the order at the
till. A delivered delivery cannot be unassigned: it stays with its rider until the rider is settled.

A delivery zone that is switched off stays on Riders, Zones as Inactive and can be switched on again. While it is
off no quote uses it: an address in its areas matches no zone, so it gets the default delivery charge and no zone
minimum, on the till and on the storefront (`PLAN.md` D42). Delete archives a zone for good.

### 4.2 The rider app (`/rider`)

- Lists "My deliveries" with the customer, address and amount.
- Buttons move the delivery through its statuses. Delivered asks for the cash collected (Exact, Nothing or an amount).
  Failed asks for a reason.
- Shows "Float you hold": company cash in the rider's pocket.
- Can share the rider's location and alert on a new assignment.
- Works without signal. Taps are saved on the phone and sent when the signal returns. If the shop changed the
  delivery first, the app says so.

### 4.3 Rider cash

A rider can hold two kinds of company cash.

| Cash | How it arises | Where it shows |
|---|---|---|
| Float | Issued from a drawer or account for change or fuel | Riders, Rider Vault. Movements: issue, return, spend, adjust, settle |
| Cash on delivery | Collected from customers on unpaid orders | The delivery's cash collected |

Settlement (Riders, Rider Vault, or the till's Delivery tab):

1. The system shows a preview: deliveries not yet settled, cash still owed on unpaid orders, the float held, and the
   expected total.
2. The manager enters the cash handed in. "Keep float" leaves the float with the rider.
3. The system records a numbered settlement (RS-n). For each unpaid delivered order it takes a cash payment for the
   amount owed, so the order is paid and its cash is counted once. With no unsettled delivery and no float to return
   it is refused (`settle.nothing_due`, 409).
4. The float returned posts to the cash account. Any difference posts as over or short. A short settlement raises a
   notification.

Cash on delivery is counted once. If the till already took the payment, the rider owes nothing for that order.

While a rider holds the cash of a delivered, unsettled delivery, the order is protected (`order.rider_cash`, 409):

- It cannot be voided, whatever its order type is by then. Take the payment and refund it, or, when the customer got
  the cash back, set Cash collected to 0 on the delivery and then void.
- It cannot be completed unpaid (Direct Unpaid Orders). Settle the rider or take the payment first, or set Cash
  collected to 0.
- A void made on an offline till arrives refused and waits on the Attention page.

For orders that were voided or completed unpaid in this state before 29 Dec 2026, the settlement preview shows their
cash on its own lines ("Collected on orders voided since", "Collected on orders completed unpaid") and not as paid
at the till.

Float movements and the books:

- A float "spend" (for example fuel) records an expense dated to the business day, and posts a voucher: the expense
  category's account out of 1030 Petty Cash. Voiding that expense reverses the voucher and puts the money back on
  the rider's float, with a row on the statement. It is refused when the rider was removed.
- An adjustment can be up or down, never below a float of nothing. It posts 1030 Petty Cash against 5195 Cash Over
  and Short.

A rider who is switched off stays listed as Inactive in Delivery Boy Management and Rider Vault, can be switched on
again, and can still return float and be settled. Switching a rider off is refused while the rider holds float or has
unsettled deliveries, as a delete is.

Temporary riders have a lifetime: one order, N orders, the rest of today or N hours.

---

## 5. Online ordering and QR table ordering

A new order raises an alert on every till screen (`web-order-alert.tsx`), which stays until someone opens or closes it.
Open goes to that order's own page (`/pos/qr?order=<id>`, in the admin `/admin/orders/qr?order=<id>`): the customer, the
address, every dish with its note and price, the whole bill, and Approve and Reject (with a reason the customer sees).
After an answer the till offers the next waiting order, or goes back to the screen the cashier was on. An order another
till has answered says so and has no buttons. The bell and the browser push open the same page. It reads
`GET /qr_orders/:id`. The alert never opens the page by itself, so a sale is not interrupted.

Both arrive in one place: the till's QR orders tab and Admin, Orders, Online & QR orders. That queue carries guests'
phone numbers and addresses and is where an order is accepted or rejected, so it needs `orders.create` (waiters,
cashiers, managers). A login that holds only `kitchen.view` does not open it and does not hear the till's live feed.

A business that is read-only (an unpaid or cancelled subscription) takes no order from the storefront or the QR
menu. The storefront answers "Online ordering is closed right now" and the QR menu asks the guest to call a waiter.

What a guest may order, on the storefront and at a QR table alike (`Orders::GuestMenu`):

| Rule | Refusal (422) |
|---|---|
| Only the dishes and deals the guest menus show. A dish whose own, category's or menu's "show online" is off, a dish of an archived category or menu, and a deal hidden from online are refused, also when their id is sent by hand. The till still sells them | `product.not_online`: "(dish) cannot be ordered here. Please ask the staff." |
| A size on a guest's line is one of the dish's own sizes, and a dish priced only by its sizes (base price Rs 0) is ordered with one. A dish that has sizes and a base price of its own is still taken with no size, at the base price (decision D49) | `product.size_required`: "Choose a size for (dish)." |
| Where no cashier stands between the guest and the kitchen (a QR table with cashier accept off), a dish of a menu that is outside its hours is refused. On the storefront and at a QR table with cashier accept on, such an order still reaches the cashier, who accepts or rejects it (`PLAN.md` D41) | `product.not_now`: "(dish) is not served right now. Please ask the staff." |

### 5.1 Storefront (`/store/<slug>`)

Set up in Settings, Website Config (theme, pages, availability, delivery, pricing, contact, SEO).

1. The customer opens the public page, browses or searches the menu and adds dishes to the cart. The page lists the
   menus that are shown online and inside their hours, with their categories and dishes. Hidden menus, categories
   and products are not shown. Each dish and size shows the price of the chosen order type (delivery or pickup) at
   the branch that takes online orders. That is the price the order is charged, and the cart, the total and the
   delivery minimum use it too.
2. The customer picks delivery or pickup and gives a name, a mobile number and, for delivery, an address.
   The cart shows the whole bill before the order is placed: subtotal, discount, delivery charge, tax and total. The
   server works it out (`POST public/storefront/:slug/quote`) by building the order with the same code and rolling it
   back, so it equals the bill of the order. The address typed so far picks the delivery zone.
3. The system checks: online ordering is open, not in maintenance, delivery is enabled, and the minimum order for
   delivery is met.
4. The system creates an order with source `online`. It waits as pending.
5. The cashier approves or rejects it on the order's own page. On approval it goes to the kitchen like a till order.
6. The customer follows the order with a link that carries a token. Stages: waiting, accepted, preparing, ready, on
   the way, done, rejected, cancelled.

A dish or size with no price (Rs 0) is shown with "Ask the restaurant" and no Add button, and the server refuses it
(`product.no_price`). The till still sells it. A cart line the menu no longer has must be removed before ordering. An
order sent again after a lost answer is one order: its submit key is kept with the cart until the order changes.

On a screen of 1024 px or wider the cart stands beside the menu. The site's buttons take the theme colour of Website
Config, and its header, cart title and footer a band of it (charcoal for a light colour). A site still on the default
colour (`#10294D`) wears the EasAlpha navy-to-teal scheme with teal buttons (`storeAccent`).

The storefront has no OTP step, so a phone number is a claim. An online order attaches only to a customer record the
storefront itself created. It never attaches to a till customer's history or khata. Online orders earn no regular
discount. Customers can also leave a review, which appears under Settings, Customer Reviews.

The public page shows the latest reviews and a rating. An entry from the Customer Feedback QR is private (it holds
the guest's name, phone and table): it is never on the public page and does not count in the rating. The restaurant
reads it under Settings, Customer Feedback.

The Website Config switch "Order type prices" (`pricing.order_type_prices`) is stored only. Online orders always pay
the price of their order type (`PLAN.md` D40).

### 5.2 QR table ordering (`/q/<token>`)

Set up in Settings, QR ordering, per branch: enabled, cashier accept, call waiter, ask for bill, running bill, guest
name.

1. The guest scans the table's QR card and sees the live menu: the menus shown online and inside their hours, at
   dine-in prices, and the deals that are not hidden from online.
2. The guest adds dishes and places the order, with a name when the branch asks for one.
3. With cashier accept on, the order waits until a cashier accepts it. Otherwise it goes straight to the kitchen.
4. A table that already has an open order takes the new round on that order. A round on an order the till has not
   sent yet always waits for the cashier. A round that waits is not on the kitchen display (section 3.1).
5. A "Note for the kitchen" typed with a round goes on that round's lines, after a line's own note. The kitchen
   card and the `changed` ticket show it, and it leaves with the round when a cashier rejects it. The order's own
   note is left as it was.
6. The guest can follow the order from the page, also when the round went onto an order a waiter opened at the
   till.
7. The guest can call a waiter or ask for the bill. Both show on the till. The guest can see the running bill.
8. Rejecting a round removes only that round's lines. The rest of the bill stands.

A repeated submit (a retry, a double tap) creates nothing twice. Table cards stay printable while QR ordering is off.

### 5.3 Foodpanda

Orders from Foodpanda arrive with source `foodpanda` through a webhook. Reports, Foodpanda and Settings, Integrations
show them with the commission.

---

## 6. Stock

### 6.1 Set-up

| Thing | Where | Notes |
|---|---|---|
| Sections | Inventory, Sections | Places stock is kept, for example Kitchen and Warehouse. One section is the COGS primary |
| Items | Inventory, Items | SKU, category, base unit, minimum level, a level per section, average cost |
| Units | Inventory, Unit Management | Units and conversions. A base unit is locked once the item has history |
| Recipes | Inventory, Recipes | Ingredients per product or variant, with quantities. Sub-recipes with a yield |
| Order consumables | Inventory, Order Inventory | Packaging per order type and per variant, for example a box on delivery |
| Settings | Inventory, Inventory Settings | Deduct on sale, day lock date, counting open, allow manual below zero, return on cancel |

Quantities are stored in the base unit at full precision and converted only for display.

### 6.2 Deduction when an order completes

1. An order is completed (paid, or closed unpaid).
2. `Stock::Deduction` reads each line's recipe, modifiers and consumables, and the order-type packaging.
3. It writes one ledger row per line, item, section and kind (`sale` or `packaging`). A unique index makes a second
   deduction of the same thing impossible.
4. The order is stamped as checked. An order whose products have no recipe is also stamped.

Rules:

- Stock moves once per order, however the bill is split and however often the till retries.
- A sale is never blocked by a stock figure. Levels may go below zero. A negative level raises an alert.
- A reopened order that is edited moves stock by the difference only.
- A void or full refund returns the ingredients when Return stock on cancellation is on. Otherwise it records waste.
- Safety net: a job every 10 minutes finds completed orders whose stock never moved and deducts them, dated to the day
  of the sale. It leaves out orders sold while Deduct on sale was switched off, so switching it on does not deduct
  past sales. Inventory Reports, Deduction Health shows the job, checks one order number and has a Retry button;
  Retry still deducts one such order on purpose.
- A recipe's source section counts only at its own branch. A sale at another branch takes that branch's default
  section and books the cost there. A refund returns stock to the section the sale took it from.
- A deal takes the order-type consumables (box, bag) of every product inside it, and its recipe cost is the sum of
  its parts' recipes. Of a deal's options only the one the customer chose takes stock, packaging and a kitchen
  line; the others take nothing. A deal part that has no recipe, when another part has one, shows the order as
  "partial" in Deduction Health with the part named.
- A branch has one default section. Saving a section as the default takes the mark off the branch's other sections.
- Stock in Hand, Items, the item page with its ledger, Demand (also its "on order" figure) and the Low only filter
  read the stock of the branch being viewed, not the whole business.
- An item cannot be archived while an active recipe, a prep recipe that makes it, a product's Order Inventory line, a
  packaging rule or a modifier still uses it (`stock.item_in_use`, 409). The message names what uses it.

### 6.3 Stock documents

Every manual stock change is a numbered document (Inventory, Stock Actions). Each line becomes one or two ledger rows.

| Document | Number | Effect |
|---|---|---|
| Goods receipt | GRN-000001 | Stock in, without a purchase order |
| PO receipt | POR | Stock in against a purchase order |
| Transfer | TRF | Out of one section, into another. Goes In transit, posts when received |
| Waste | WST | Stock out with a reason |
| Adjustment | ADJ | Correct a level up or down |
| Count | CNT | Sets the level to the counted figure. The difference is posted |
| Opening balance | OPB | First quantities |
| Production | PRD | Prep batch (section 6.6) |
| Supplier return | RET | Stock back to a supplier |

Document statuses: draft, awaiting approval, in transit, posted, voided.

Who may write which kind (a saved document is always judged by its own kind, never by a kind or an id sent with the
request):

| Kind | Draft, change, submit | Post |
|---|---|---|
| Waste | `stock.actions` or `stock.waste` | The same |
| Count | `stock.actions` or `stock.count`; any till user while Counting open is on | The same |
| Goods receipt, transfer, adjustment, opening balance | `stock.view`, `stock.actions` or `PURCHASE_ORDERS` | `stock.actions`. A create that posts in the same request is a posting |
| PO receipt, supplier return, production | Never by hand (`stock.kind_not_manual`, 409) | Written by Purchasing (Receive, Purchase Returns) and by Inventory, Production |

- A document cannot post on or before the stock day lock, on a closed business day, or with a future date. The form's
  default date is the branch's business day.
- Saving and posting from the form is one step: a refused post leaves no draft behind and takes no number. A draft
  the form did save is rewritten with what the form sends now.
- A manual move that would take a level below zero is refused unless the setting allows it.
- Ledger rows are never edited. A voided document is reversed with new rows.
- The stock document of a posted goods receipt or purchase return cannot be voided in Stock Actions. The receipt is
  cancelled in Purchasing, which takes the supplier balance and the voucher back with the stock.
- Branches: a document belongs to the branch that wrote it, and its sections must be sections of that branch
  (`stock_section.other_branch`, 422). Only the far end of a transfer may be at another branch, and whoever works
  there may read and receive it. A member limited to some branches cannot write, post, change or void a document or
  read a section of another branch (`branch.record_not_allowed`, 403).
- Recosting: posting a document that carries a cost (goods receipt, PO receipt, opening balance, production,
  adjustment) and cancelling a posted document both work the recipe costs out again.
- Opening stock: the item import posts opening quantities as one Opening Balance document per section. In the books
  an opening balance goes against 3010 Owner's Capital, not against Waste and Spoilage as a count or an adjustment
  does. An item that already has stock movements in the section keeps its level; the import leaves that quantity out
  and says so. Movements of a voided document do not count as movements. An import made before 29 Dec 2026 posted
  an Adjustment, which read as profit; `finance:rebook_import_openings` moves its value to Owner's Capital
  (`OPERATIONS.md` 8.4). The stock ledger is insert-only, so those rows stay adjustment rows; the Profit and Loss
  leaves the adjustment rows of an Opening Balance document out of its stock differences.

### 6.4 Purchasing and receiving

1. Purchasing, Purchase Orders: create a PO for a supplier with items, quantities and prices. A purchaser can be
   named. A supplier or item can be created inline with the right permission.
2. PO statuses: draft, sent, partial, received, cancelled. Close ends a partly received order as it stands: it reads
   Received, what came stays in stock and is owed, the rest is no longer expected and no longer counts as on order.
   The audit log keeps who closed it and what was not received. Cancelling one of its receipts opens it again.
3. Receive the PO (in full or in part). The system:
   - posts a PO receipt into the chosen section;
   - updates each item's weighted average cost;
   - raises what is owed to the supplier;
   - records the supplier price history;
   - writes a journal voucher.
4. Pay the supplier (section 8.5). Payments against a PO make it Unpaid, Partial or Paid.
5. Purchasing, Purchase Returns: return goods against a receipt. Settle it as a credit note (lowers the balance) or a
   cash refund (money into an account).

Rules for receipts:

- A receipt against an order is filed under the order's own branch.
- A receipt can name only an open order (sent or partial) placed with the same supplier, and each of its lines can
  name only a line of that order, with that line's item (`purchase_order.status`, `goods_receipt.order_supplier`,
  `goods_receipt.order_line`). A closed order is not opened again by a new receipt.
- A receipt dated after today at the branch is refused (`goods_receipt.future_date`).
- Cancelling a receipt takes the stock, the supplier balance and the voucher back and recosts the recipes.

Paid, Partial and Unpaid compare the payments with what the supplier is to be paid for the order
(`PurchaseOrder::PAYABLE_SQL`): for a received order, what its posted receipts billed less the credit notes on them;
for a sent or partial order, the ordered total, or the billed figure once that is higher; for a draft or cancelled
order, the ordered total. A cash refund changes nothing here.

Rules for returns:

- A return that names a receipt is checked against it: the receipt is posted, it came from the same supplier, every
  returned item is on it, and no more goes back than was received less what was already returned.
- Such a return is made at the receipt's branch (`purchase_return.receipt_branch`); the message says to switch to it.
- The price of a return line is not checked against the receipt (`PLAN.md` D22). A return cannot be cancelled.

A member limited to some branches cannot open another branch's order, receipt or return (`branch.not_allowed`, 403).

Other screens: Goods received (receipts without a PO), Purchase Price History (flags "wrong unit" when a purchase is
20 times off the usual price, and "valued below what you pay" when the booked cost is under 80 percent of the paid
price), Payables aging, Purchases report, and Inventory, Demand (reorder suggestions: buy or transfer).

Payables aging is built from dated charges, with payments and credits applied to the oldest charge first. For a past
"as of" day it shows what was owed on that day. The page asks for the branch's own today until the user picks a date.

The nine PO permissions (`PO_CREATE`, `PO_EDIT`, `PO_DELETE`, `PO_RECEIVE`, `PO_RETURN`, `PO_PAYMENT`, `PO_ADD_ITEM`,
`PO_ADD_SUPPLIER`, `PURCHASE_ORDERS`) are checked one by one.

### 6.5 Stock counts

1. A manager switches Counting open on in Inventory Settings.
2. Staff create a Count document for a section and enter the counted quantity for each item. A blank line is refused,
   so an empty box is never read as zero.
3. Posting sets each level to the count and posts the difference. A count for an earlier day compares against the
   level at the end of that day.
4. A count dated before a later count of the same item is refused.
5. The manager switches counting off.

Inventory Reports, Actual vs Theoretical compares two counts against what recipes say should have been used.

### 6.6 Waste and prep batches

- Waste: a Waste document with a reason, or automatically from a void after cooking. Kitchen staff hold `stock.waste`.
  Inventory Reports, Waste & Adjustments lists it by entry, reason and item.
- Refunded food (a full refund whose stock stayed out) has its own card and tab there. Its cost is already in cost of
  goods, so it is not added to the Waste card or to waste in the Profit and Loss.
- Prep batch: Inventory, Production. A sub-recipe (for example a sauce) is produced in a quantity. The system takes
  the ingredients out of the section and puts the output item in at the batch cost. After that the output is deducted
  like any item. Inventory Reports, Prep Batches lists the batches; a voided batch is left out of the report and
  marked on the Production list. Prep batches and Production documents share one number series.
- A batch's section must belong to the branch it is made at, and so must the recipe's source section
  (`stock_section.other_branch`, 422). A recipe that takes its ingredients from another branch's section is produced
  at that branch, or its Source section is set to Default section.

### 6.7 Costing and valuation

- Cost is the weighted average, updated on each receipt.
- A sale return is not a receipt. Units the sale took from stock come back at the cost they went out at. Units that
  were sold with nothing on hand come back at the current average and leave it alone. With nothing on hand after
  the return, the average stands.
- Food cost percent is recipe cost over the selling price before tax. The price before tax uses the tax a sale
  really carries: none while tax is switched off, the product's own active rate, else the default rate. It shows red
  above the target in Inventory Settings. Inventory, Food cost and the Product Analysis view show it per product and
  per order type.
- AI Pricing compares the price with the recipe's cost per serving, not the cost of a whole batch.
- The order's Cost Analysis takes each ingredient's cost from the value its stock ledger row holds.
- A unit's stored conversion comes before its Factor to base, on the screens as on the server.
- An ingredient used at more than 10 times its typical amount is flagged as a probable wrong-unit recipe.
- Inventory Reports, Valuation & COGS: stock value by section, category and item at average cost, and cost of sales
  against revenue. Items below zero are listed as short, not subtracted.

Inventory reports in the sidebar: Daily Stock Sheet (opening, in, out, waste, sale, adjusted, closing per section),
Stock Ledger, Consumption (by ingredient, dish, section and day), Waste & Adjustments, Actual vs Theoretical, Prep
Batches, Valuation & COGS, AI Stock Forecast, Deduction Health.

---

## 7. Customer credit (khata)

The module is off by default. The owner switches it on in Settings, Modules (Customer accounts). Off hides the menu
items and hides Khata on the till. No record is deleted by switching off.

### 7.1 Accounts

- Every named customer can have an account. The single built-in walk-in customer cannot.
- A customer has a status: active, pending approval (online sign-ups) or deactivated. Only an active customer can buy
  on account.
- A roll or ID number belongs to one customer. A second one is refused when adding, editing or importing, with the name
  and khata number of who has it; `R-12` and `r-12` are the same number. An archived customer's number is free again.
  Two customers who shared a number before 30 Dec 2026 keep working until one of them is corrected.
- The same name with another roll number is another customer, and the duplicate check does not report it.
- The till checks a roll or employee number while it is typed, says who has it and does not add a second person.
- A khata payment above what is owed shows how much is extra and asks once more before it is taken. The extra stays as
  an advance. On a clear khata nothing is asked.
- When a name is changed the old name is kept, with the date and who changed it. It shows beside the new name in the
  admin and at the till, and search finds the customer by it. A change of case, spaces or dots alone is not kept. The
  bill prints the new name only.
- Fields that help find a person: phone, khata number, roll number, room, guardian phone, group. A guardian phone may
  be shared by several customers.
- Old balance from a paper register: one opening entry per customer, with a reason.
- Add charge / credit: a correction up or down, with a reason. It needs `khata.adjust` or a manager PIN.
- Entries are insert-only. A mistake is reversed with a new entry. Both stay on the ledger.
- A reversal and its voucher are dated today. It is refused (`day.locked`, 409) when today is closed at the branch
  the reversal is made from, or at the branch where the entry was made, because the reversing voucher is filed under
  that branch. The message names the branch; a manager reopens the day there, or the entry is reversed on the next
  open day.
- Charge products (Customers, Customer Ledger): puts products on the account from the admin. It is a real takeaway
  order paid by khata, with no kitchen ticket, and it deducts stock.

### 7.2 Charging an order

1. The cashier picks the customer, then Khata on the payment screen. Or picks Khata first and searches for the
   customer there.
2. The payment screen shows what the customer owes, the limit and the balance after this sale.
3. On confirm the system raises the customer's balance and records the payment with method khata.
4. The customer gets a WhatsApp message with the items and the new balance (`khata.notify_each_sale`).
5. The receipt prints the account balance.

### 7.3 Limits

| Check | Rule |
|---|---|
| Credit limit | Refused when the balance plus this sale would exceed the customer's limit. No limit set means no limit |
| Credit hold | Refused while a bill is overdue by more than `khata.credit_hold_days` (0 means never) |
| Walk-in | Never on account |
| Offline | The till checks the saved limit before taking a khata part. If a sale made offline breaches a limit at sync, the sale stands and the breach is written to the audit log |
| Quick Pay | Khata is not offered while the Customer accounts module is off. Offline, Quick Pay refuses a sale that passes the saved limit or a customer who may not buy on account. Online it warns and the server decides |

### 7.4 Split bill over several accounts

One bill, several people (`easalpha-web/src/components/pos/split-bill.tsx`).

1. The cashier takes the order as usual, with or without a customer (the host), and opens payment.
2. The cashier opens Split the bill and adds each person by name, phone, khata or roll number.
3. Equal shares divides the bill in whole rupees and puts the odd rupees on person 1. Or the cashier types each part.
4. Each person gets a method: cash, card, a wallet or khata. A khata row shows that person's balance and limit.
5. The cashier takes the parts. The whole payment is one transaction. If one person is over the limit, nobody is
   charged and the error names the person.

What stays per order and what is per person:

| Per order | Per person |
|---|---|
| Stock, kitchen tickets, revenue, tax, commissions | The khata charge, the ledger entry, the WhatsApp message |
| | The name on each receipt line. Spend, the visit and loyalty points: each payer gets those of their own share |

A refund of a share goes back to that person's account, up to what their share put there (the rules for choosing
the account are in section 2.10). The overdue check and the credit hold count such a refund for the person whose
account it went to, so a sharer is not held or reminded for a bill the refund settled.

### 7.5 Payments from customers

1. The cashier (Receive payment on the till) or an admin user (Customers, Customer Payments) records money received
   from a customer: amount, method, reference. It needs `khata.collect`. Money by bank, card, wallet or QR must name
   its reference. A reference that is already on another receipt is refused with that receipt's number, customer and
   day; when it is other money, someone with `khata.adjust` or a manager's PIN allows it. A payment taken offline is
   not checked, since the money is already in.
2. The system lowers the balance, posts the money to the method's account and writes a journal voucher.
3. The customer gets a WhatsApp balance message when auto-send is on.

Money can also be paid back to a customer (direction "paid"). A pay-out is new debt dated on its own day. It does
not undo an earlier receipt, so a payment that was received and later paid back still counts as having settled the
bill it paid (`PLAN.md` D18). A credit entry that was reversed does not count as settling a bill.

On Customers, Customer Payments the Received and Paid out totals always cover both directions for the chosen dates,
method, customer and search, whichever tab is open; the rows and the counts follow the tab. Search matches the
payment number and whatever the customer search matches (a phone typed as 0349... finds +92349...).

### 7.6 Statements and bills

| Screen | Shows |
|---|---|
| Customers, Customer Ledger | Each customer's entries with a running balance: charges with items, payments, corrections. A split charge reads "Split N ways". An Unpaid Orders tab |
| Customers, Customer AR Aging | What is owed in 0-30, 31-60, 61-90 and 90+ days |
| Customers, Monthly Bills | Bills for a period. Send to selected on WhatsApp, or print all |
| Customers, Customer Account Notifications | Manual send, bulk send and the send log |
| `/bill/<token>` | The customer's bill without an app. Rebuilt from the ledger each time |

Monthly bills can go out automatically on a chosen day of the month for the previous month
(`khata.monthly_bills.*`). A missed day is caught up later in the month, never twice for one period. Bills go out only
while WhatsApp can send. An overdue reminder goes out only if the owner sets `khata.overdue.remind_after_days`.

A bill keeps the closing balance of its period, but what it asks for is what the account stands at today: a bill that
was paid since says nothing is due.

An old balance goes into the books on the day it is a balance of, as on the statement. When that day is closed its
voucher is dated today and names the day. The customers page shows the debt, the money held in advance, and the net,
which is the figure that agrees with receivables in the books.

A nightly job rebuilds every stored balance from the ledger.

Rules for aging (the customer ledger, Customer AR Aging and the aging block of Financial Reports):

- Payments settle the oldest debt first. A refund comes off its own order first, and only what is left of it (the
  order was already paid) settles the oldest debt.
- For today, aging reads today's balances. For a past "as of" day it reads the ledger as it stood on that day: the
  customers who owed then, and only the entries dated up to that day, so each total equals that customer's ledger
  closing on that day. "Past" is judged by the branch's business day, not the server's date.
- An opening balance or correction that was reversed takes no part in aging, and neither does its reversal.
- Customer Insights "To receive" adds up only the customers who owe. Money held in advance for one customer is not
  taken off what the others owe.

---

## 8. Money

### 8.1 Payment accounts and methods

- Settings, Payment Methods: the methods the till offers. Adding a method creates its payment account.
- Finance, Payment Accounts: cash, wallet, bank, safe and per-cashier drawer accounts. Each has a ledger of entries.
  Actions: transfer, deposit, withdraw, verify an entry.
- Every payment posts to the account linked to its method, in the same transaction as the order.
- An account cannot be disabled while its balance is not zero.
- Account entries cannot be edited. A mistake is reversed.
- Khata has no account. Two internal methods (the canteen's company subsidy and the payroll salary deduction) move no
  money and have no account. The till never offers them.
- Accounts and branches: a cashier's drawer and a branch's safe belong to that branch. An account with no branch
  (Cash, Bank, the wallets) belongs to the whole business. A member limited to some branches sees the business-wide
  accounts and the drawers and safes of their own branches, in the list, the totals and the Combined Ledger. Opening,
  changing, adjusting, transferring to or from, or verifying an entry of another branch's account is refused
  (`branch.record_not_allowed`, 403). The same goes for opening, changing or voiding another branch's expense.

### 8.2 Shifts

1. Open: the cashier opens a shift on the till's Shift screen with the opening cash. One open shift per cashier. The
   float comes out of the branch's safe.
   A business that signed up since 31 Dec 2026 starts with `pos.shift.required_for_cash` on: the till takes no cash
   until a shift is open. An older business can switch it on in Settings, Point of Sale.
2. During the shift every cash payment, refund, cash in, cash out, payout and drop changes the expected cash. Cash out
   follows the `cash.in_out` permission and the role's limit. Above the limit a manager PIN is asked.
3. Close: the cashier counts the cash and enters it without seeing the expected figure (blind close). Open orders
   block the close unless it is forced.
4. The system stores the counted amount, the over or short figure and the Z report (sales by payment type, voids,
   discounts, tax, counted, over or short).
5. The difference posts to Cash Over and Short. The float goes back to the safe.
6. A manager approves the over or short figure. A short shift notifies the owner.
7. Settle: the shift's takings move from the drawer to company cash. Finance, Shifts lists each shift with its
   settlement state.

The Z report's orders are the shift's own orders, plus orders rung up with no shift (a waiter's tablet, a QR code,
the website, Foodpanda) whose money this shift took. An order paid across two shifts belongs to the shift that took
its last payment, so it is counted once. Voids and discounts follow the same set of orders. The stored Z report of a
closed shift is not rewritten.

With the payroll module on, a cashier who is an employee enrolled for fingerprint attendance must check in before
closing the shift. "Fingerprint to close shift" applies when it is on in the Defaults rule or in the employee's own
rules, at the shift close and when a close made offline is replayed.

The Shift screen also shows "Waiters today": each waiter's orders, sales and open bills.

### 8.3 Day close

1. Finance, Day close opens on the branch's business day and shows the day's state: open shifts, open orders, sales,
   discounts, tax, refunds, each drawer's count.
2. Lock the day. It needs every shift closed and no open order, unless forced. It needs `shifts.any` or a reports
   permission.
3. A locked day refuses new payments, refunds, voids, stock documents, supplier payments and khata corrections dated to
   it.
4. A manager can reopen the day with a reason.

Rules of the lock (`Shifts::DayCloser`):

- A day that has not started cannot be locked, forced or not (`day.not_started`, 400): after midnight the calendar
  date is one day ahead of the day still trading, and locking it would refuse every sale once it starts. The Lock
  button is off for such a day and the page says why. A day that was locked ahead before 29 Dec 2026 can still be
  picked and reopened.
- A day answers for its own shifts and for any shift opened on an earlier day that is still open, because that shift
  goes on taking the day's money. Such a shift makes the day Not ready, counts under Open shifts and is listed in
  the summary as still open.
- A forced lock closes every open shift the day answers for, an earlier day's included, at its expected cash with no
  count, and voids the day's unsent drafts. A shift closed this way is listed under the day it was opened.
- While a day is locked the page shows the summary stored at the lock. A reopened day shows its figures as they
  stand now, until it is locked again.

Day-End Settlement (Reports, Cashier Till Report) settles every closed, unsettled shift of a day into company cash in
one go. Open tills block it unless forced. The Cashier Till Report shows "In tills now".

### 8.4 Expenses

- Admin, Expenses: record an expense with category, subcategory, amount, method or account, note and an optional
  receipt photo. Export CSV and PDF. Add Expense offers the branch's business day as "Spent on", not the calendar
  date.
- The Document view adds up the rows that are loaded. While more pages wait it reads "Total so far" and says how
  many expenses are loaded; with every page loaded it reads Total.
- On the till: Shift screen, pay-out from the drawer. Settings, Security & Cash can set a PIN for expenses and reports
  on the till.
- An expense posts money out of its account and writes a journal voucher. A voided expense is reversed.
- Sources: admin, till, payroll sync (salaries, wages, advances) and rider float spend.
- Wages, salaries and advances show on Expenses, its totals and its export only to a member with payroll access,
  `finance.view` or `reports.view_all`. A cashier who only records expenses does not see them.
- Voiding an expense paid from a drawer: while the shift is open the drawer expects the cash again, and a closed
  shift is put right by its settlement. When the shift is already settled, the void posts a shortage to Cash Over
  and Short for exactly the amount it put back, so nothing stays on the drawer.
- Voiding a rider float spend puts the money back on the rider's float (section 4.3).
- Salary money on the Expenses screen is not voided like other expenses:

  | Expense | Void |
  |---|---|
  | A wage payment | Refused here. Void it from Pay Wages, which also gives back any advance it recovered |
  | The salary of a paid payslip | Refused. A paid payroll cannot be undone |
  | A salary advance | Cancels the advance with the expense: the advance becomes rejected with nothing outstanding, the reason is noted and no later pay recovers it. It needs payroll access (`payroll.manage` or `PAYROLL`) as well as `expenses.manage`. It is refused once part of the advance was recovered from pay, or while a payroll run that is not paid yet is set to recover it (cancel the run first) |
- Finance, Overheads: labour, gas and rent as a cost per order or per month. They are never stock items.

### 8.5 Supplier ledger and payments

- Suppliers, Suppliers: contact details and the balance, labelled To Pay or To Receive. The name opens a drawer with
  the supplier's details.
- Each goods receipt raises what is owed. Each payment, credit note or adjustment lowers it.
- Suppliers, Supplier Payments: a numbered payment by method and account, optionally against a PO or a receipt.
  Direction "paid" settles what the business owes. Direction "received" is money the supplier gives back.
- Suppliers, Supplier Ledger: debit and credit entries with a running balance, linked to the PO, plus manual
  adjustments and an aging summary.
- Suppliers, Supplier Insights: ranking by purchases. Purchasing, Payables aging: what is owed by age.

The ledger ties out: opening plus purchases, less payments, plus adjustments equals the balance.

### 8.6 The books

EasAlpha keeps double-entry books beside the operational ledgers (`easalpha-api/app/services/finance/journal.rb`).

- Finance, Chart of Accounts: assets, liabilities, equity, income and expenses. Each payment account has its own child
  account under Cash in Hand, Cash at Bank or Mobile Wallets.
- Every money and stock event writes one balanced voucher by itself: a payment, a refund, an expense, a goods receipt,
  a supplier payment, a khata correction, a stock sale, waste, a count, a transfer between accounts, a shift float.
- An order paid on a later business day writes two vouchers: its income and tax on the order's own day against
  Unpaid Orders (1110), and the money against Unpaid Orders on the day it came. So the sale, its cost and its profit
  are on one day.
- Finance, Journal Voucher: manual vouchers, numbered JV-000001. A voucher needs at least two lines and its debits must
  equal its credits.
- Vouchers are insert-only. A mistake is reversed with a new voucher.

Finance screens:

| Screen | Shows |
|---|---|
| Finance Dashboard | Total balance, balances per account, money in and out |
| Combined Ledger | Every account's entries by business day, reconciled against paid orders |
| Fixed Assets | Assets with straight-line depreciation |
| Liabilities, Equity | Balances and movements from the books |
| Financial Statements | Balance Sheet, Income Statement and Cash Flow for a period |
| Trial Balance | Opening, period and closing debits and credits per account. It must balance |
| Reports, Financial Reports | Profit and loss |
| Tax invoices | Invoices sent to the tax authority and the queue |

The Finance Dashboard's Today, the date of a new journal voucher and the three dates on Fixed Assets start on the
branch's business day, not the calendar date. A voucher cannot be dated later than the business day.

Checks of the ledger against the till (`Finance::Ledger`, `Finance::AccountLedger`):

- The integrity check, the day reconciliation and the Combined Ledger's "Ledger minus Orders" compare money methods
  only. A payment or a refund on khata, or by an internal method (the canteen's company subsidy, the payroll salary
  deduction), moves no payment account and is left out of all three.
- Ledger minus Orders compares the whole period, whatever narrows the register. With an account, cashier, type or
  search chosen, the card says "whole period, not the filter".

Trial Balance: it reads Balanced only when the opening totals, the period's totals and the closing totals each
agree. An opening balance typed on a chart account posts no other side, so the Trial Balance then reads Out of
balance, as the Balance Sheet does, and the page says to enter the same amount on the matching account, usually
Owner's Capital (`PLAN.md` D45).

Fixed assets:

- A purchase, a depreciation run and a disposal are refused for a date after today (`fixed_asset.future_date`, 400)
  and for a day that is locked at the asset's branch (`day.locked`, 409). Reopen the day, or choose a day that is
  open.
- A depreciation run books the whole months that have passed since the purchase date, less the months already
  booked. A month is over on the purchase date's day in the next month, or on that month's last day when it is
  shorter. An asset bought on 15 Jan gets its second month on 15 Mar; one bought on 31 Jan gets its first on 28 Feb.

In the Cash Flow statement a float, a cash in or a drop between a drawer and the safe is one move inside the
business: the safe's side is set against the drawer's side (same reference, same business day). Only what the journal
books to the owner counts as a contribution or a withdrawal, and the three blocks plus transfers add up to the change
in cash.

Reports, Branch comparison lists only the branches the member works at, and its totals and shares are of the branches
shown. The other statements (journal vouchers, equity, cash flow, trial balance, balance sheet, liabilities) show the
whole business to anyone who may open them.

---

## 9. People

### 9.1 Staff and permissions

- Staff are added under Staff (by type) and invited by WhatsApp or email. Deactivating a member removes access on
  every app at once. An offline device follows on its next sync.
- An invitation by WhatsApp is a link sent from the restaurant's linked phone. The code that proves the invited
  person holds the number, and every login code, is sent from EasAlpha's own phone (super panel, Settings), never from
  a restaurant's. While EasAlpha's phone is not linked, the invitation page and the login page say that codes are not
  available and how to get in without one (email invitation, or email and password).
- Each member has a role. Staff, Roles edits roles and copies them.
- Manage Access edits one member's permissions directly. Presets fill the editor: Cashier, Supervisor, Manager. Once
  edited, the member's own list is the whole truth and the role no longer applies.
- A change takes effect at the member's next sign-in or token refresh, within 15 minutes.
- Every check runs on the server.

What a member with `staff.manage` (a staff manager) may change:

- Nobody gives access he does not hold. Adding a member, changing a member's role, editing permissions and putting
  a member back on their role are all checked against the caller's own permissions. Copying, editing or removing a
  role is refused when the role holds more than the caller does. A restriction such as
  `REQUIRE_PIN_FOR_ORDER_UPDATE` is not access and can always be put on.
- Nobody changes a member who holds more than he does: role, permissions, branches, PIN, sessions, deactivate or
  reactivate. Only an owner changes an owner. Everyone may still change their own PIN and details. The refusal reads
  "Ask an owner to make this change" (`staff.higher_access`, 403).
- Branches: a member needs All branches or at least one open branch (`staff.no_branch`). A staff manager who works
  at some branches only cannot give All branches, or a branch he does not work at, to himself or anyone
  (`staff.branch_not_yours`). A branch cannot be archived while a member works only there.
- A member limited to some branches signs in at one of their own branches, and the admin's branch picker offers only
  those. A till never moves: it sells at the branch it stands in.

PIN lockouts (`Auth::PinThrottle`). Wrong PINs are counted where they are typed: per till for a sign-in, per member
for a manager approval or an attendance PIN.

| Count | Rule |
|---|---|
| Quick | 5 wrong PINs lock for 15 minutes. A right PIN clears the count |
| Slow | 20 wrong PINs within an hour lock for 15 minutes, and so does every further wrong PIN in that hour. A right PIN does not clear this count |
| Setting PINs | Each PIN that a member who is not an owner tries to set is counted: 30 in an hour lock PIN setting for 15 minutes. "This PIN is already in use" also counts as a wrong PIN against that member and is written to the audit log |

Alerts that carry the business's money (the daily summary, a scheduled report, cash short, a big void, a rider's
shortfall, an offline sale below the menu price) are shown only to members who hold `settings.manage`,
`reports.view_all`, `staff.manage` or `finance.view`. Stock and order alerts, and a member's own alerts, are shown to
everyone.

An alert opens the page that shows its subject, from Settings, Notifications, from the bell and from a browser push
alike:

| Alert about | Opens |
|---|---|
| An online or QR order waiting to be accepted, a call from a table | Orders, Online & QR orders |
| Any other order (a big void, a pre-order that is due) | Orders, with that order's panel open (`/admin/orders?order=<id>`), whatever day the order is from |
| A rider's shortfall | That rider under Riders, Delivery Boy Management |
| A shift's cash difference | That shift under Finance, Shifts |
| EasAlpha support asking for access | Help & Support |
| A billing notice | Settings, Plan & Billing |

The page is worked out when the alert is read, so alerts stored earlier open the right page too.

A staff invitation by email carries the link and the names; it is sent again with Resend on the invitation.

Permission codes are in `easalpha-api/app/models/permission.rb`. There are two families in one registry:

| Family | Form | Example | Notes |
|---|---|---|---|
| EasAlpha codes | dotted | `orders.void`, `stock.actions`, `finance.view` | What most controllers check |
| Spec codes | UPPER_SNAKE | `REOPEN_ORDER`, `PO_RECEIVE`, `KDS` | Each implies the dotted codes it needs. Grouped in modules in the editor |

- Some spec codes are never implied by a role's dotted codes and must be granted by name: `REOPEN_ORDER`,
  `DELETE_ORDER_ITEM`, `MODIFY_REOPEN_DECREASE_QTY`, `PLACE_UNPAID_DIRECT`, `PLACE_AND_COMPLETE_ORDER`,
  `MARKETING_CAMPAIGN`, `MARKETING_CONTACTS`, `DASHBOARD`, `VIEW_DAILY_SALES`.
- `REQUIRE_PIN_FOR_ORDER_UPDATE` is a restriction. It adds a step instead of granting one.
- A code has a surface: Software (desktop till), App (tablet) or Both. `PRINTERS` and `OFFLINE_ORDERS` are Software.

Manager approval on the spot: when a user lacks a permission, the till asks for a manager's PIN. The server checks
that the PIN's holder has the permission. Both names are saved on the record and in the audit log.

The sidebar shows a page only to a session that holds one of its codes (`easalpha-web/src/components/admin/nav.ts`). A
page opened by URL without access shows a "no access" state. Staff lists and settings forms show read-only instead.

Settings, Audit Logs lists every create, update and delete made by the store's own people, with the user, time, before
and after. It shows that store only, and leaves out what an EasAlpha super admin did there (`AuditLog.for_store`).

The owner panel's Activity page (`/super/activity`) shows the last 30 days of every store, with filters for the store,
action, section (Products, Orders and so on), dates and a search. Each row has the date and time, store, location
(branch and device), who did it, the action performed, the section, the item with its price, and who approved it; the
IP address is in the detail. The system's own rows beside an order (order events, status events, kitchen tickets) are
listed only when the Section filter asks for them. Its Super admin tab shows what the super admins did: signing in, opening a store, changes
inside a store, status, trial and plan changes, payments confirmed and support replies. The rows are kept after 30
days; the page stops showing them.

A super admin opens any store with Sign in as super admin in the store list (`POST /super/businesses/:id/open`), with no request to its owner, for
four hours. The login works through the owner's membership and is marked as support, so staff, devices, billing and
sign-in details stay closed to it. Help & Support tells the store that the EasAlpha team can open it.

Staff, Commissions: rules that pay a commission per order taker or waiter. An order-taker commission credits the
waiter picked on the order, else whoever punched it.

### 9.2 Attendance

The payroll module is off by default (Settings, Modules).

Screens: Payroll, Fingerprint Attendance, with tabs Today, Sessions, Scan Log, Ledger (month grid), Enrolled,
Reports, Leave, Holidays, Employee Rules and Defaults.

1. An employee is enrolled with a fingerprint id.
2. A scan (from a reader, a kiosk tap or a manual mark) checks the employee in. A second scan checks out. A second
   tap inside the checkout gap shows "Already marked".
3. The status is decided at check-in from the minutes after shift start: present, late, half day or absent. Late is
   more than "Late after" minutes after the shift start. A blank "Late after" means there is no late rule; the
   default is 15 minutes.
4. A job every 30 minutes closes open rows nobody checked out, each at the end of its own business day, as missing
   punches. A missing punch earns no overtime.
5. Days without a scan are filled as weekly off, holiday or approved leave by name, and otherwise absent when the rule
   says so. Only days that have ended are filled, and only an employee who keeps attendance is filled as absent.

Late check-out: a scan after the business day has ended is taken as yesterday's check-out, with its overtime, when
it is nearer to the end of yesterday's shift than to the start of today's, and comes within 4 hours of the later of
the shift's end and the day's end. Any other scan is the new day's check-in. Shifts are placed by business day, so a
shift from 00:00 to 08:00 belongs to the day before.

Who keeps attendance (`Payroll::Attendance.kept?`). An employee is counted absent on a working day without a scan
only when they keep attendance:

- they have a day scanned or marked by hand in the period or the 30 days before it; or
- somebody in the business has such a day, and the employee is enrolled on the reader or was ever scanned or marked
  up to the end of the period.

Rows the system filled in on its own do not count. So staff who were never scanned or marked are not absent, an
employee marked by hand who stops coming is absent, and a business that stops keeping attendance clears after 30
days. To stop absences for one person, set Left on, or switch "A day with no scan counts as absent" off in that
employee's own rules.

Rules (Defaults, and per employee): a master switch, shift start and end, thresholds for late, half day and absent,
overtime, weekly offs, free allowances, penalties (fine, lose the day's pay, both or none) and a fine cap. With the
master switch off every scan is Present. Until rules are saved the branch's business hours are the shift. Saved rules
hold both shift times; a time left blank keeps the saved one, or 10:00 to 22:00 on a new rule. The Salary
Calculation Method and the fixed divisor are read from the Defaults rule for every employee, also for one who has
rules of their own.

Holidays are paid or unpaid. A holiday saved as Unpaid costs a monthly employee one day at the divisor, and a weekly
or daily wage pays nothing for that day, also for staff who keep no attendance. An unpaid holiday on the employee's
weekly off costs nothing. A day that an earlier run filled in as absent is read again when leave or a holiday is
recorded for it later; an absence a manager marked stays.

On the Today tab, Check in and Manual check out are offered only for the business day running now. An earlier day
is recorded with Mark.

Leave requests are paid, unpaid or sick, and are approved or rejected.

### 9.3 Payroll

Employees (Payroll, Employees) have a department, designation, CNIC, salary components and a pay frequency: monthly,
weekly or daily.

Monthly run (Payroll, Run Payroll):

1. Generate the run for a month, for one branch or all branches. One payslip per employee and month. Everyone whose
   time with the business overlaps the month is paid for it, also someone who joined and left inside the month. An
   employee who was deleted gets no payslip, so set Left on and delete after the run is paid (`PLAN.md` D20).
2. Each payslip holds: base pay (pro-rated for joiners and leavers), salary components, absence deduction (calendar
   days or a fixed 26), late fines, tips and commissions, advance recovery and canteen meals.
   - A payslip never goes below zero. What the month earned covers the deduction components in their order (the
     canteen line last), then the fines, then the absence. A figure that had to be cut keeps what was asked beside
     it. A run's total counts an older negative payslip as zero.
   - A salary component pays the employee's own figure first: an own percent on a Fixed component is a percent of
     base, an own amount on a Percent component is that amount, and a row with no figure of its own takes the
     component's default. A component removed from the list is not paid, even where it still sits on employees.
3. The run saves a snapshot of the rules it used. Later rule changes never move a paid month.
4. Approve the run, then pay it from an account. Paying records salary expenses, closes the advances recovered and
   settles the canteen meals on each worker's account. The canteen amounts a run holds are settled even when the
   canteen module or its payroll setting was switched off after the run was generated.
5. A run can be cancelled before it is paid. That releases its advance reservations.

Run statuses: generated, approved, paid, cancelled.

Payroll is business-wide: a member who holds `payroll.manage` sees every branch's employees and can run any
branch's payroll, also when limited to some branches elsewhere (`PLAN.md` D21).

Daily and weekly wages (Payroll, Pay Wages):

1. The screen lists daily and weekly employees with what is due.
2. Days worked come from attendance. The manager can change the days and the amount.
3. A daily wage pays the days worked. A weekly wage also pays the weekly off, paid holidays and approved paid leave.
   A holiday saved as Unpaid is not paid, and a day of approved paid leave or a paid holiday is paid even when an
   earlier payroll run had filled that day in as absent.
4. Paying records a Wages expense from the drawer or an account, can recover advances, and messages the employee.
5. A wage payment can be voided with a reason. It needs `wages.pay` or `payroll.manage`.

Other screens: Overview, Ledger, Reports, Settings, Employee Statement (earned, paid, advances, balance; can be sent
on WhatsApp). In the Employee Ledger an advance recovered from pay is two lines, a debit for the amount held back and
the credit for the advance repaid, so the ledger agrees with the statement.

### 9.4 Advances

1. Payroll, Salary Advances: record a request for an employee.
2. A manager approves or rejects it.
3. Paying an approved advance records an expense from the drawer or company cash.
4. The next payroll run, or a wage payment, recovers it. When nothing is outstanding the advance is repaid.

Statuses: pending, approved, rejected, paid, repaid.

A paid advance is undone by voiding its expense (section 8.4), which needs payroll access. The advance then reads
rejected, with the reason "payment voided", and nothing is recovered from pay.

---

## 10. Canteen (factory mess)

For industrial canteens: hundreds of workers, a short break, a few dishes a day. A worker identifies at a kiosk, takes
one dish, gets a token and collects at the counter. The owner switches the module on in Settings, Modules. It brings
customer accounts with it.

### 10.1 Set-up

| Step | Where | Notes |
|---|---|---|
| Meal sessions | Canteen, Meal Sessions | For example Breakfast 07:00 to 10:00, Lunch 12:00 to 15:00, Dinner 19:00 to 22:00, per branch. One meal per worker per session |
| Workers | Canteen, Workers | The employees under Payroll. Each gets a fingerprint id and an account for meals |
| Day's plan | Canteen, Meal Plans | Per session: the dishes, how many are cooked, what the worker pays. Publish it so the kiosk serves it. Copy from the day before |
| Kiosk and counter | `/setup` or Settings, Signed-in devices | "Canteen kiosk" opens `/canteen`. "Canteen counter" opens `/canteen/serve` |
| Settings | Canteen, Settings | Manual lookup, token slip, daily plan copy, payroll deduction |

A blank worker price means the menu price. A lower price means the company pays the difference.

Rules for a plan:

- A dish added to a plan must be on sale. A dish the plan already holds keeps its row when the product is switched
  off or archived later, so the plan can still be saved.
- A dish with a meal claimed cannot be removed. A dish whose only meals were cancelled cannot be removed either
  (`canteen.item_has_record`), because the cancelled meal's record is kept.
- A plan with cancelled meals on record cannot be deleted (`canteen.plan_has_record`). Unpublish it to stop serving
  it.
- Copying a day copies every session or none. A dish no longer on sale is left out, a session with no other dish is
  not copied, and the answer names the dishes left out.

### 10.2 At the kiosk and counter

1. The worker puts a finger on the reader. The reader types an id and Enter, like a keyboard. A card reader works the
   same way. With `canteen.manual_lookup` on, staff can find a worker by name, phone or CNIC. A short id, such as a
   device's user number 42, is read only when a worker in the kiosk's list is enrolled with exactly that id.
2. The kiosk shows the dishes of the session being served now. The worker taps one. With one dish there is nothing to
   choose.
3. A green screen shows the token (for example `Q1-017`), the worker's name and the dish. A slip prints when a printer
   is reachable.
4. The counter screen lists the tokens waiting, oldest first. The server taps the token when the meal is handed over.
5. The same worker again in the same session gets a red screen: "Already taken", with the time and token of the first
   meal. A unique index in the database enforces this, even across two kiosks.

Claim statuses: claimed, served, cancelled. A manager can cancel a meal with a reason (Canteen, Meals). That refunds
both shares and frees the dish count. The worker may then take a meal again in that session.

### 10.3 Money and payroll deduction

- Each meal is an order with source `kiosk`, priced from the menu and paid at once.
- The worker's share goes on the worker's account (khata).
- The company's share goes on the internal method "Company subsidy". In the books it is an expense, Staff Meals.
- A free meal is just placed and completed.
- With `canteen.payroll_deduction` on, the monthly run adds a line "Canteen meals (n)" with the month's worker share.
  Paying the run records a receipt on the worker's account with method "Salary deduction", so the account clears.
- The deduction is never more than the worker's account still owes, when the run is generated and again when it is
  paid. A meal the worker paid at the counter, or one that was cancelled, is not taken from the salary a second
  time. A meal claimed after its month's run was generated is taken by the next run.
- When the canteen line gets smaller at payment on a payslip that had been cut to what the month earned (section
  9.3), the amount freed goes back to the fines and the absence first. Only the rest is paid out.
- Paying a run settles the canteen amounts it holds, also when the module or `canteen.payroll_deduction` was
  switched off after the run was generated.
- Daily and weekly wage earners keep their balance on the account for the statement.

### 10.4 Reports, offline and business day

- Canteen, Today: live counts and each dish against the planned quantity. Canteen, Reports: by day, session, dish,
  department and worker, with CSV and PDF.
- Offline the kiosk still identifies workers, applies the "already taken" rule against what it holds, prints the token
  and queues the claim. On reconnect the server judges each meal at the kiosk's scan time and refuses a second helping
  or a scan older than 72 hours. Two offline kiosks cannot see each other's claims until one syncs. The counter needs
  the connection.
- A session that opens between midnight and the day end belongs to the previous business day, unless it runs for 12
  hours or more: an all-day session from 00:00 belongs to the calendar day it is on, and serves that day's menu.

Permissions: `canteen.manage` (sessions, plans, workers, cancelling meals, reports) and `canteen.serve` (kiosk and
counter by a staff login).

### 10.5 The canteen cashier

A canteen or tuck shop that sells at a till uses the ordinary till with the Orders panel (F7) and Quick Pay, so a
cashier can clear a queue without changing page. The order detail has a fixed button row: Print, Token, Takeaway,
Delivery, Reopen, Cancel, Complete. Complete on an unpaid order opens Quick Pay.

---

## 11. Loyalty, vouchers, membership cards, regular discounts

| Feature | Set up in | How it works at the till | Report |
|---|---|---|---|
| Loyalty points | Settings, Loyalty Points | Points are earned when an order is paid, per rupees of the order's total. A named customer redeems points as a discount before payment, above a minimum and up to a percent of the bill. Redemption options: a fixed amount, a percent, or a free item. Off by default | Reports, Loyalty Points Report |
| Vouchers | Settings, Vouchers | Batches with a value (fixed or percent), a minimum spend and an expiry. Personal codes belong to one customer. A public code works for anyone until it expires or hits its limit. The cashier types the code on the payment screen | Reports, Voucher Performance |
| Membership cards | Settings, Membership Cards | Card types (percent or fixed). A customer holds a card that is live, suspended or cancelled. The till applies a live card's discount by itself. Making or changing a card type needs `settings.manage` or `MARKETING`; `customers.manage` issues a card of an existing type and suspends one | Reports, Membership Card Report |
| Regular discounts | Settings, Regular Discounts | Recency tiers: a customer who ordered within N days gets the tier's discount. The smallest window wins. A blocked list excludes customers. Applied automatically when the customer is set | Reports, Regular Discount Report |
| Promotions | Products, Promotions | Percent, fixed, happy hour or coupon, on the order, a category or a product, with date and time rules and a unit limit that shows Sold Out. A promotion reaches an order only when the cashier types its coupon code. One saved without a code is applied to nothing, and the page shows "No code: not applied yet" (`PLAN.md` D23) | Reports, Sales Reports |
| Deals | Products, Deals & Offers | A combo of fixed items sold as one line at one price | Reports, Product & Deal Reports |

Rules:

- A voucher never counts against the cashier's discount limit.
- Removing a voucher discount, or voiding its order, gives the voucher back.
- Points spent on a voided order go back to whoever spent them. Points are earned once per order, even if it is
  reopened and paid again.
- Points are earned on the order's total, which is already net of a points discount. A staff meal and the walk-in
  customer earn none.
- A sale refunded in full takes back the points it earned and gives back the points spent on it. A balance can go
  below zero when the earned points were already spent elsewhere (`PLAN.md` D32).
- A voucher or points discount that an order did not use in full gives the unused part back when the order is
  settled (section 2.6).
- Adding or taking points by hand (the customer's page) needs the approval `discounts.above_limit`: a manager's PIN
  for a cashier, nothing more for a manager.
- Loyalty, spend and order counts follow who paid: on a split bill each named payer gets those of their share, and what
  no named customer paid stays with the order's own customer. Orders split before 31 Dec 2026 are shared out by
  `customers:share_split_orders` (`OPERATIONS.md` 8.4).
- A customer who never ordered gets no regular discount. Online orders get none.
- A regular discount tier or a loyalty redemption option that is switched off stays on its settings page as
  Inactive and can be switched on again. While it is off the till neither offers nor applies it. Delete archives it
  for good.
- Birthday offers: a one-use coupon sent by WhatsApp on the customer's birthday, to customers who opted in. The
  code is `BDAY`, the year, the day and month, then the khata number (`BDAY202629123`), so every year has its own
  coupon, and a second run of the daily job on the same day sends nothing twice.
- Customers, Campaigns sends WhatsApp campaigns to customers. The till's Campaign tab sends vouchers.
- A campaign goes to the customers of its segment who have a phone, opted in to WhatsApp and did not answer STOP.
  The others are counted as skipped. Top spenders with "How many" N takes the N customers who spent most and then
  skips those who cannot be reached, so fewer than N messages can go out; the audience preview shows both numbers
  (`PLAN.md` D47).
- Save draft stores a draft, which never goes out by itself, also when "At a set time" is chosen. Schedule stores
  the time, and a sweep every five minutes sends what is due.
- Send now is refused while WhatsApp cannot send (`whatsapp.not_connected`, 409: "Link a WhatsApp phone in
  Settings, then send again."). Nothing is saved or changed. A scheduled campaign that comes due in that state
  stays Scheduled, the owner gets one notification, and it goes out within five minutes of WhatsApp being able to
  send again, however late that is (`PLAN.md` D43). The owner can delete it or press Send now before then.
- A campaign is sent once and whole: its messages, their delivery jobs and the Sent status are saved together or
  not at all. A second send of the same campaign finds it Sent and stops.
- A customer who answers STOP on WhatsApp is opted out at that restaurant: campaigns, birthday offers and bulk sends
  skip them until the restaurant switches WhatsApp on again on the customer's page. Receipts, bills and payment
  notices still go to them.
- From a linked phone, the messages of a campaign or a bulk send leave one at a time, a few seconds apart (Settings,
  WhatsApp, Advanced), so that WhatsApp does not block the number. Send Logs shows each message as waiting, sent,
  delivered or read.

---

## 12. The admin panel

### 12.1 Sidebar

The sidebar follows the ARFAPOS admin layout that the owner's customers already know. The groups are in this order
(`easalpha-web/src/components/admin/nav.ts`). Dashboard, Expenses and Tables are single links.

| # | Group | Pages |
|---|---|---|
| 1 | Dashboard | Dashboard |
| 2 | Products | Menus, Product Catalog, Deals & Offers, Promotions, Areas, Quick Add Menu, Barcode Labels, Categories, Modifier groups, Tax rates, Stations |
| 3 | Orders | Orders, Pending Orders, Online & QR orders |
| 4 | Expenses | Expenses |
| 5 | Inventory | Stock in Hand, Stock Actions, Demand, Items, Recipes, Order Inventory, Unit Management, Inventory Settings, Sections, Food cost, Production |
| 6 | Inventory Reports | Daily Stock Sheet, Stock Ledger, Consumption, Waste & Adjustments, Actual vs Theoretical, Prep Batches, Valuation & COGS, AI Stock Forecast, Deduction Health |
| 7 | Purchasing | Purchase Orders, Purchase Returns, Purchase Price History, Purchasers, Goods received, Payables aging, Purchases report |
| 8 | Suppliers | Suppliers, Supplier Ledger, Supplier Insights, Supplier Payments |
| 9 | Customers | Customers, Customer Insights, Customer Payments, Customer Account Notifications, Customer AR Aging, Customer Ledger, Monthly Bills, Campaigns, Reservations |
| 10 | Staff | Cashiers Management, Cashier Sessions, Order Takers, Admin Staff, Roles, Commissions |
| 11 | Finance | Finance Dashboard, Payment Accounts, Combined Ledger, Journal Voucher, Chart of Accounts, Fixed Assets, Liabilities, Equity, Financial Statements, Trial Balance, Shifts, Day close, Tax invoices, Overheads |
| 12 | Payroll | Overview, Employees, Salary Advances, Run Payroll, Ledger, Fingerprint Attendance, Reports, Settings, Pay Wages, Employee Statement |
| 13 | Reports | Business Overview, Grand Report, Sales Reports, Sales Calendar, Financial Reports, Product & Deal Reports, Category Report, Order Taker Reports, Cashier Reports, Cashier Till Report, Customer Reports, Customer Ledger, Operations Reports, Cancelled & Modified Orders, Delivery Riders Reports, Voucher Performance, Loyalty Points Report, Regular Discount Report, Membership Card Report, AI Pricing Analysis, Scheduled reports, Branch comparison, Foodpanda |
| 14 | Riders | Delivery Boy Management, Rider Vault, Rider App, Rider Reports, Delivery board, Zones |
| 15 | Tables | Tables |
| 16 | Canteen | Today, Meal Plans, Meals, Workers, Meal Sessions, Reports, Settings |
| 17 | Settings | Three sections, below |

Settings sections:

| Section | Pages |
|---|---|
| Settings | Store Settings, Payment Methods, Plan & Billing, WhatsApp Settings, Website Config, Notifications, Loyalty Points, Regular Discounts, Membership Cards, Vouchers, Customer Reviews, Customer Feedback, Audit Logs |
| Store Settings | Store, Branding, Store Management, Business Hours, Point of Sale, Charges & Tax, Security & Cash, Signed-in devices |
| More | QR ordering, Opening and closing, Needs attention, Integrations, Modules, Setup checklist |

Notes:

- In each group the spec pages come first, then EasAlpha's extra pages. Canteen is an extra group.
- Items of a module that is switched off are hidden: the khata pages under Customers, the whole Payroll group, the
  whole Canteen group.
- Help & Support is a help button on every admin page and the page `/admin/support`. It is not a sidebar group. Any
  staff member can write to EasAlpha.
- Old admin addresses redirect to the current ones.

### 12.2 Standard page layout

Every list page is built from the same parts (`easalpha-web/src/components/admin/page.tsx`):

1. Page header: title and one-line description on the left, action buttons on the right, on the navy-to-teal band.
2. Summary cards: one row of tiles with the page's totals. The main figure can be a larger "hero" tile.
3. Filter bar: one row with search, selects and the date range.
4. Table: column headings in capitals, in the spec's words and order. The table scrolls inside its own container on
   small screens. Long lists page on the server or use Load more.

Detail views open over the list, not as new pages: an order opens a side drawer (tabs Order Details, Cost Analysis,
Payments; buttons Complete Order, Cancel, Record Payment). A supplier, customer, stock item, rider or staff name opens
its own drawer or dialog (`easalpha-web/src/components/admin/detail-views.tsx`).

Dialogs and drawers have the same band as the page header. A destructive confirm has a red band.

The Orders page has three views: cards, table and chart. Its filters are search, order type, status, payment method,
source, rider, date and sort. Export CSV sends the same filters, so the file holds the rows the screen shows; with
no filter it is every order of the date range. A receipt number typed in the search finds that order whatever the
dates, in the list and in the file. The address `/admin/orders?order=<id>` opens that order's panel.

### 12.3 Report conventions

Every report uses one frame (`easalpha-web/src/components/admin/report-shell.tsx`).

| Convention | Rule |
|---|---|
| Date range | One picker with presets: Today, Yesterday, Last 7 days, Last 30 days, This month, or custom dates |
| Default | Today, meaning the branch's current business day, not the calendar date |
| Business day | Every figure is grouped by business day. A sale at 01:30 belongs to the previous day |
| Revenue | Counts completed orders only. Open orders are shown separately |
| Export CSV | Built from the rows on screen. A text cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return is written with a leading apostrophe, so a spreadsheet does not run it as a formula. Numbers and the reports' own signed figures stay as they are (`easalpha-web/src/lib/csv.ts`) |
| Export PDF | Built in the browser from the same rows (`easalpha-web/src/lib/pdf.ts`): band with the business and title, the period and filters, a striped table, totals, page numbers |
| Refresh | A button on every report |
| Permissions | A report shows only what the session may see: all, the branch, or the user's own shift or deliveries |
| Totals and paging | Worked out on the server |

Only customer bills are rendered as PDF on the server, so they can be attached on WhatsApp and printed in bulk.

Two rules worth knowing when reading reports:

- Payment totals by method count payment lines. A bill split three ways is three payments and one order.
- The Order Taker report credits the waiter picked on the order, else whoever punched it. The Cashier and Cashier Till
  reports credit whoever rang the order up.
- Order Taker Reports follow the one revenue rule: sales are less refunds, on the day of the refund. Orders that
  nobody took (QR and storefront orders) stand in one row, "No order taker (online and QR)", and count in the
  totals; the cards that count order takers count people only. The Daily Report tab counts sold orders only and
  shows open orders in an Open column and a Still Open card (`PLAN.md` D44). Discount Rate is the discounts as a
  share of gross sales.
- Profit and margin start from income before tax and tips: in Product & Deal Reports, in the Financial report's
  net margin and its Orders COGS rows, in the Business Overview's gross profit, and in AI Pricing, which sets the
  cost of one serving against the price before tax.
- There is one profit figure: the books' Profit and Loss (`Finance::ProfitLoss`). The Financial report's cards and
  its Profit & Loss Statement take every line from it: gross profit is net sales less cost of goods; waste, stock
  count differences and the other entries in the books are operating costs with the expenses; net profit is gross
  profit less total operating. The Daily Profit/Loss Trend shows the books' net profit of each day, so the days add
  up to Net Profit. The Business Overview and the branch comparison show the same gross profit.
- Item sales (Product & Deal Reports, Category Report, top items) are after discounts and refunds. A part refund is
  shared over the order's lines by their totals. It comes off on the day of the sale, as a full refund's lines do.
- A refunded order is counted apart from the cancelled ones wherever orders are counted by status.
- Every table of money per payment method also carries the refunds: what the method took, what went back through
  it and what it keeps. This is on the Z report (screen and print), Sales Reports, the Grand Report (also its daily
  table), the Sales Calendar day, the Financial report, Day close, the Cashier Till report (per cashier, by who gave
  the money back) and My Till. The "After refunds" table appears only when the period has a refund. The payments
  export lists each refund on its own row, on the method it went back through, with a minus amount.
- Cost of goods in Product & Deal Reports and in the Orders COGS rows is read from the stock ledger: the rows that
  still stand for each sold line (its recipe, a size's own recipe, packaging, the parts of a deal). A reopened and
  lowered order costs what it kept. Product & Deal uses a recipe estimate only for a line that holds no stock rows
  in an order whose stock was never deducted ("Deduct stock on sale" off, or an order from before stock was kept):
  the active recipe per serving, a size's own before the shared one, a deal from the recipes of its parts, at
  today's cost. A product whose sales took no stock reads "No stock used". The Financial report reads the ledger
  alone and estimates nothing (`PLAN.md` D48).
- The Sales Calendar day popup splits the day's sales by the kind of payment method: cash, bank and other, and on
  account (khata). Each line is the day's payments of that kind less every refund made that day through that
  kind, money handed back on an open or reopened order included. The lines follow the day's money, so they can
  differ from Total Sales when a payment and its order fall on different days or an open order holds a part
  payment.
- Cancelled & Modified Orders classes an edit by what it did to the items: a removed line or a lowered quantity is
  "Items removed or reduced", an added line or a raised quantity is "Items added", and an edit that changed no item
  (an order type, a table, a note) is "No Change". The filters pick the matching edits before the list is cut to
  its limit, and the cards follow the filter.
- The Operations report's Supplier Outstanding Balances counts posted goods receipts only. A draft or cancelled
  receipt is not a purchase.
- Unpaid in the Grand Report counts every open order that is not paid in full, in any open status except draft and
  held. A delivery out with the rider is in it.
- The orders export of the Orders page (`exports/orders.csv`) can be reconciled with the reports: subtotal -
  discount + service_charge + tax - tax_in_prices + delivery_charge + tip + rounding is the total. `tax_in_prices`
  is the part of the tax that is already inside tax-inclusive prices. `refunded` is what has gone back on the
  order. A staff meal is the one row that does not add up, because its total is 0, and the column `staff_meal`
  marks it. The rows are written by business day and serial.

Reports, Scheduled reports sends chosen reports by WhatsApp or email on a schedule.

- The hour is read on the branch's clock; a schedule for all branches uses the main branch.
- A run reports the days before the date of the run on the branch's clock. A run at 03:00 on 1 Dec reports 30 Nov.
- A run at 12, 1 or 2 am comes before the day end, so the last day it reports is still open. The report then carries
  a note saying until when that day is open and up to what time it was counted (`PLAN.md` D30).
- A branch whose business day ends in the evening (from noon on) files a date's trade under the date before. Its
  runs report the days before the branch's business day, so every day is in one monthly report and none is missed.
- A member limited to some branches lists, previews, sends, changes and deletes only the schedules of those
  branches, and can pick only those branches for a schedule. Anything else answers `branch.record_not_allowed`.

The AI reports (AI Pricing Analysis, AI Stock Forecast) are advisory. A rules engine builds them daily. No language
model is called today.

---

## 13. Offline

The detail is in `ARCHITECTURE.md`. In short:

What the cashier can keep doing with no connection:

- Take, hold, send and edit orders. The till has the menu, customers, staff and discount tiers saved locally.
- Take payment by cash, card and khata. Wallet, bank and QR methods need the connection.
- Scan barcodes, pick a waiter, split a bill between saved customers.
- Print receipts and slips from the till's own copy.
- Open and close a shift, record cash movements, receive a khata payment, cancel an order that holds no payment.

What needs the connection: adding a new customer in the split panel, staff meal approval, accepting online and QR
orders, the canteen counter, and these till actions, which the server has to price or decide:

- a voucher, points or another discount, and the cashier's tax choice;
- reopening an order, and completing an order that is already paid;
- cancelling an order that holds a payment. A paid order is refunded, not voided, and a refund needs the server;
- editing an order whose items the till does not hold: one it knows only from the Orders list, such as an order
  from a waiter's tablet, the QR menu or another till. Its payment can still be taken from Orders.

How it works:

1. Every till action is saved on the device first, then pushed to the server in the order it was made.
2. An order made offline gets a label with the till's code, for example `T1-059`, and keeps the time it was punched
   and paid on the till, whenever it is sent.
3. On reconnect the queue pushes by itself. Each record carries its own id, so a retry is recorded once.
4. The server applies the same rules as online: customer required, waiter required, limits, locked days.
5. A record the server refuses moves to the Needs attention list (till: Attention tab; admin: Settings, Needs
   attention). The cashier fixes it and retries. The simple till's top bar shows a red "1 needs attention" that opens
   the list, and beside Offline how many records wait to be sent.
6. The server gives the order its number of the day when it arrives, so the numbers follow the order of arrival, not
   the time of sale. With orders 3 and 4 the last ones before the cut, two tills with three offline orders each get 5
   to 10; each till's own orders keep their sequence. The offline label still finds the order.

The order of the queue:

- Nothing made after a record that is still waiting is sent before it. So a shift's sales reach the server before
  the shift's close, and the Z report holds them. A record the server has refused five times no longer holds back
  the records behind it.
- A failed connection is not the record's fault. No answer at all, or the gateway's 502, 503, 504 and 520 to 530
  while the server restarts on a deploy, is not counted against the record.
- A shift opened offline goes first. While its opening is still in the queue, a new sale is queued behind it, also
  when the connection is back, so the sale and its cash belong to that shift.
- Closing a shift pushes the queue first. If anything is still waiting, the close is queued behind it.

Differences from online:

- Two tills can each open an order on one table while offline. Both are taken. The table shows the one that arrived
  first and passes to the other when that one is paid or cancelled. Online, an occupied table is still refused.
- A till without internet does not get the orders other tills make until the connection is back. It says so under the
  top bar.
- A sale already happened, so the server does not undo it. A khata sale over the limit stands and is written to the
  audit log. A non-cash payment above what the server asks for is taken at the amount due.
- Prices. The till sends what it charged for each line: the price, the tax and each extra's price. The server keeps
  the till's figure only where it can see why the till had it: the menu row the figure comes from (the product, its
  size or order-type price, the deal, the extra's group, the tax rates or the tax switch) was changed in the 24
  hours before the record was made. The audit log then holds `offline_price_kept` with the cashier's name, and a
  sale kept below the menu price also sends the money alert `offline_price_lower`. On a row nobody changed the line
  is priced from the menu. A manager's price override and an open item keep the cashier's price as online.
- When the total the till charged is a rupee or more away from the total the server stores, the audit log holds
  `offline_total_differs`. The order stays as the server priced it: part paid, or paid with change to give
  (`PLAN.md` D31).
- An extra the owner switched off since the till's last sync stays on an order rung up offline. An extra from a
  group the product is not linked to is refused (`modifier.unavailable`).
- An order cancelled on the till after money was taken on it is not voided. Its payments are recorded, the order
  stays open, it is not sent to the kitchen, and the record goes to Needs attention (`order.paid`): refund the
  payment, then void the order.
- A queued order or update is numbered by the till. Sent again with the same number it changes nothing. A newer
  number brings the new quantities and the lines the cashier took off.
- The rider app and the canteen kiosk have their own offline queues with the same idea.

---

## 14. Business rules that settle arguments

| Topic | Decision | Reason |
|---|---|---|
| Stock deduction | Once, when the order is completed. Never at placing | An order can change or be voided before it is finished |
| Lost deduction | A job every 10 minutes deducts completed orders whose stock never moved, dated to the sale day | A lost call must not leave stock wrong |
| Never twice | A unique index allows one live row per order, line, item, section and kind | Retries and offline replays cannot double-deduct |
| Negative stock | A sale is never blocked by stock. Manual moves below zero are refused unless allowed | The till must keep selling. The alert tells a manager |
| Revenue | Counted only when the order is completed | Open orders are not sales yet |
| Total rounding | The total is rounded once, to whole rupees for PKR, halves up. `total_rounding` changes the step | PKR has no paisa in circulation |
| Cash rounding | Optional rounding to Rs 5 or Rs 10 on the first cash payment (`cash_rounding`). Shown as a line on the receipt | Small coins are scarce. Other methods pay the exact amount |
| Business day | A start and end time per branch, default 06:01 to 02:01. A sale before the end time belongs to the previous day | A restaurant's night trade belongs to the day it started |
| "Today" | Always the branch's business day, in reports, postings and defaults | The calendar date is wrong after midnight |
| Tax | Each rate is inclusive or exclusive. Order discounts come off before tax | Tax must be on what the customer really pays |
| Tax switch | `tax.enabled` off removes tax from new orders and receipts | Some businesses are not registered for tax |
| Who may void | `orders.void`, or a manager's PIN on the cashier's screen. A reason is required | A cashier must not cancel sales alone |
| Void or refund | Unpaid orders are voided. Paid orders are refunded | Money that was taken must be given back on record |
| Nothing deleted | Orders, payments, ledger rows, vouchers and shifts are voided or reversed. Menu items and staff are archived | The audit trail must stay complete |
| Discount limit | A limit per role (Cashier 10 percent), for all manual discounts on the order together. Above it a manager PIN, both names saved. It is asked when a discount is added and settled again when the order is paid or completed (section 2.7) | Discounts are the easiest way to lose money |
| Line price and discount | A line keeps the price, the tax and the product discount it was sold with. A later menu change does not move it. Only a change of order type prices the lines again | A bill must not change after the customer saw it |
| Emptied order | Taking the last line off an order that went to the kitchen is refused (`order.empty`). Such an order is voided | An order with no lines hides what was cooked |
| Vouchers | Do not count against the discount limit | Their value was fixed when the batch was made |
| Credit limit | A khata sale that would exceed the limit is refused online. Offline it stands and is logged | An offline sale already happened |
| Credit hold | No new khata sales while a bill is overdue past `khata.credit_hold_days` | The owner decides how long to wait |
| Walk-in customer | Exactly one per business. No khata | Anonymous sales need one bucket, and credit needs a name |
| Split bill | A split changes who pays. It never multiplies the order | Stock, tickets and revenue are per order |
| Split spend and points | The host gets the whole bill's spend and points | Kept simple until the owner decides otherwise |
| Reopen | Needs `REOPEN_ORDER`. The order must be paid again through the payment screen | An edited bill must match its money |
| Overpaid after edit | Completion is refused until the excess is refunded. The excess is measured against the money the order still holds, so money already given back is not asked for twice | No unexplained money in the takings |
| Points on a refund | A sale refunded in full takes back the points it earned and gives back the points spent on it | A sale that no longer exists earns nothing |
| Delivered | A rider marking Delivered does not close the order | The cashier holds the cash record |
| Cash on delivery | Counted once, as the order's cash payment | Till and settlement must not both count it |
| Rider's cash | While a rider holds the cash of a delivered, unsettled delivery, the order cannot be voided or completed unpaid (`order.rider_cash`) | The cash must be settled or given back on record first |
| Paying is not cooking | A paid order stays on the kitchen display until bumped | The kitchen still has to make it |
| Waiter credit | The waiter picked on the order, else who punched it | The report must answer who sold |
| Cashier credit | Who rang it up and took the money | The till report must answer who holds the cash |
| One shift | One open shift per cashier. Blind count at close | The count must not be guided by the expected figure |
| Locked day | A locked day takes no money or stock movement. A manager reopens it with a reason | Closed figures must not move |
| Account balance | An account with a balance cannot be disabled | Money must not disappear from view |
| Unit of money | Whole numbers of the smallest unit, with a currency | No rounding errors from decimals |
| Time | Stored in UTC, shown in the business's time zone | Branches may be in different zones |
| Permission change | Applies at the next sign-in or refresh, within 15 minutes | The token carries the codes |
| Manager and payroll | The Manager role has no payroll, settings or billing | Those belong to the owner |
| Who changes staff | A member with `staff.manage` gives only permissions and branches they hold themselves, and cannot change a member who holds more than they do (section 9.1) | Nobody raises themselves or a friend above their own access |
| Branch limit | A member limited to some branches works only at those, on every road: the admin, the till, the offline queue, the kitchen display and the records of another branch opened by id | A limit that holds on one screen only is no limit |
| PIN lockout | Five wrong PINs lock the PIN for 15 minutes. Wrong PINs and PIN changes are also counted per hour (section 9.1) | A four-digit PIN can be guessed |
| Money alerts | The daily summary, scheduled reports, cash short, big void, rider short and offline price alerts reach only members with `settings.manage`, `reports.view_all`, `staff.manage` or `finance.view` | A cashier need not read the day's takings |
| Offline price | A till's own price is kept only when the menu row behind it was changed in the 24 hours before the sale, and it is written to the audit log. Otherwise the menu's price stands (section 13) | A price typed into a browser is not a price of the menu |
| Queue order | An offline till's records reach the server in the order they were made. A shift's sales go before its close | The Z report must hold the shift's sales |
| Payslip floor | A payslip never goes below zero. Deductions give way in a fixed order (section 9.3) | Nobody owes the employer for having worked |
| Who keeps attendance | Only an employee who keeps attendance is counted absent on a day without a scan (section 9.2) | Staff who never scan must not lose pay |
| Stock documents by hand | Each kind of stock document needs its own permission, and the kinds the system writes itself cannot be written or posted by hand (section 6.3) | Stock must not be moved round the screens that guard it |
| Purchase order paid | Paid and Partial are measured against what was received and billed, not only the ordered total (section 6.4) | A short delivery must not read as owed in full |
| Aging on a past date | Aging as of an earlier date counts what was owed on that date (section 7.6) | A statement of the past must not change with today's payments |
| Read-only business | A business made read-only by its subscription can look at everything and change nothing. What stays open: signing in and out, paying and choosing a plan, EasAlpha support, alerts, taking a person's or a device's access away, and a copy of a receipt that exists. It takes no online or QR order | The owner must still be able to see the data and pay |
| Modules | Customer accounts, payroll and canteen are off until the owner switches them on. Off never deletes records | A small shop should not see screens it does not use |
| Canteen meal | One meal per worker per session, by a unique index | "I never ate" is settled by the record |
| Night canteen session | Belongs to the business day it opened | It is one meal on one plan |
| Online customer | A storefront phone number never attaches to a till customer | A phone typed on a website is not proof of identity |
| Guest rounds | A guest never sends a waiter's unsent order to the kitchen | The waiter decides when the table's order goes |
| Guest menu | A guest orders only the dishes and deals the guest menus show, and a dish with sizes only at a size (section 5) | A hidden dish or a staff menu is not for sale to the public, and a dish priced by its sizes has no price without one |
| Waiting round | A guest's round that waits for the cashier is not on the kitchen display until it is accepted | The kitchen must not cook what may still be rejected |
| Private feedback | An entry from the Customer Feedback QR is never on the public store page | It holds a guest's name and phone and was written for the restaurant only |
| Online price | The store page shows the price of the order type, which is the price the order is charged | A guest must not be charged another amount than the page showed |
| Reservation deposit | A deposit is recorded as a payment on the customer's account when the table is booked, or the booking is refused | A deposit shown on a booking must be money that is in the books |
| Day not started | A day later than the branch's business day cannot be locked | A lock on tomorrow refuses tomorrow's sales |
| Earlier shift | A shift left open from an earlier day holds up the lock of every later day, and a forced lock closes it | A drawer that is still taking money cannot sit behind a locked day |
| Campaign sent | A campaign reads Sent only when its messages were handed to a sender that can send, all of them or none | Sent must mean that customers get the message, once |

Settings that are stored but not used yet show the hint "Stored; not yet used by the till" on their screen. Examples:
auto-print per order type, token receipt per order type, estimates, KDS history hours, WhatsApp receipt auto-send per
order type, stock expiry alerts, the Order Update PIN field. Do not test them as working features.

---

## 15. Walk-through order for testers

Use the demo business. Logins and PINs are not written here. Get them from the owner. Test in this order, because
each step needs data from the one before.

1. Staff and permissions: give a cashier a custom set in Manage Access, sign in again on the till and watch the tabs
   change.
2. Products: image, discount, Quick Add Menu, a barcode. The till shows them after its next sync.
3. Till: a walk-in order paid by cash. The kitchen shows the ticket. Reopen it with a manager PIN. The order's story
   shows the change.
4. Waiter: switch Waiter required on for dine-in, try to send without one, pick one, check the kitchen card, the
   receipt and Reports, Order Taker Reports.
5. Inventory: a goods receipt, a recipe, then a sale. Stock moves when the order completes. Check Deduction Health.
6. Purchasing: a purchase order, receive it, pay it. The Supplier Ledger ties out.
7. Finance: Journal Voucher, Trial Balance and Financial Statements balance. Open and close a shift, then lock the
   day.
8. Payroll: attendance rules, enrol an employee, scan, run payroll, pay it. Pay a daily wage with an advance recovered.
9. Riders: a delivery order, assign a rider, move it to Delivered in the rider app, then settle the rider.
10. Customers: switch Customer accounts on, sell on account, receive a payment, send a bill, open the bill link.
    Split a bill between three people with one over the limit.
11. Discounts: a regular discount tier, a voucher, a membership card, loyalty points.
12. QR ordering: switch it on, open a table card link on a phone, place an order, accept it on the till.
13. Storefront: place an online order, accept it, follow it on the tracking link. Switch online ordering off and
    check the page says it is closed.
14. Canteen: switch the module on, add sessions and a plan, claim a meal at the kiosk, try a second time, serve it at
    the counter, then run payroll.
15. Offline: switch the network off, take and pay an order, switch it on and check the order on the server. Queue one
    that breaks a rule and fix it from Attention.
16. Reports: open each report, change the range, Export CSV and Export PDF.

Automated checks: `bundle exec rspec` in `easalpha-api`, the Vitest suite in `easalpha-web`, and the browser gate
`node scripts/e2e-web.mjs`.
