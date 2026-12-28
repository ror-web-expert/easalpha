# EasAlpha: how the product works

State on 24 Dec 2026. This file describes the flows: who does what, on which screen, and what the system records.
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
| Kitchen | Kitchen display | See and bump orders, record waste | Anything on the till |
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
| Switch | Default | `pos.simple_mode` in Settings, Point of Sale, Display Settings |
| After the PIN | Sell screen | Home (`/pos/home`): New Order tile, Active orders, Quick actions with counts for Preparing, Unpaid, Paid and Waiters |
| Menu | Category tabs and item tiles | Photo menu, Favourites first, every category on one scrolling page |
| Sizes and extras | A sheet over the menu | A full page |
| Payment | A dialog (F8) | A full page with method tiles and an "Unpaid, pay later" tile |
| After payment | Receipt dialog | Order confirmed page with the token number |
| Paper | Kitchen ticket and receipt | Order slip, add-on slip, payment slip |
| Tabs | Sell, Orders, QR orders, Delivery, Shift, Campaign, Attention | Opened from Home, each with a Home button |

Both tills have an Orders panel inside the sell screen (F7 switches between Menu and Orders). A cashier can open an
order, take payment with Quick Pay and complete it without leaving the page.

Keyboard: F1 new order, F2 search, F3 customer, F4 hold, F5 send to kitchen (classic only), F6 waiter, F7 Orders
panel, F8 pay, F9 print bill, F10 exact cash, `?` lists the keys.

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
6. The system prices each line: the price for the order type, modifiers, the product's own discount, then tax.
7. The cashier sends the order (F5 on classic; "Order & Pay" or Unpaid on simple). Hold (F4) parks a draft instead.

What the system records when an order is placed (`Orders::Transitions.place!`):

- the business day and the day's serial number for the branch;
- status `placed`, each line marked `sent`;
- a kitchen ticket of kind `new`;
- a story entry "punched" with the user, device and amount;
- a delivery record for a delivery order.

Each line stores a snapshot of name, price, tax and recipe cost. Later menu changes never change old orders.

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

Rules the processor applies:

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
| Manual percent or fixed | Cashier, with a reason | The role's limit (Cashier 10 percent). Above it a manager PIN is asked and both names are saved |
| Coupon (promotion with a code) | Cashier types the code | The promotion's own rules, minimum order and use limit |
| Voucher | Cashier types the code | Never counts against the cashier's limit. A personal voucher works only for its customer |
| Regular discount | The system | Automatic by recency tier (section 11) |
| Membership card | The system | Automatic for a customer with a live card |
| Loyalty redemption | Cashier | Capped at a percent of the bill |

### 2.8 Tax

- The master switch is `tax.enabled` (Settings, Charges & Tax). Off: new orders carry no tax, the till hides the tax
  choice, and receipts print no tax number. Saved tax rates stay for later.
- Each tax rate is inclusive or exclusive (`easalpha-api/app/models/tax_rate.rb`). Inclusive tax is taken out of the
  price. Exclusive tax is added on top.
- A tax rate can be linked to a finance account. The cashier can choose a rate or No Tax on the order. The choice
  re-prices every line while the order is editable.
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
5. The order must go through the payment screen again. If the total fell below what was paid, the server refuses to
   complete it until the difference is refunded.

### 2.10 Void and refund

| | Void | Refund |
|---|---|---|
| When | Before the order is paid | After money was taken |
| Permission | `orders.void`, or a manager PIN | `orders.refund`, or a manager PIN |
| Needs | A reason | A reason, an amount and a method |
| Order becomes | `voided` | `refunded` when the whole amount goes back |
| Kitchen | A `cancelled` ticket if it was sent | Nothing |
| Stock | Not cooked yet: returned (when Return stock on cancellation is on). Ready or served: recorded as waste | Full refund: returned or wasted by the same rule. Part refund: no stock moves |
| Also | Table freed, vouchers and coupon uses given back, loyalty points returned, owner alerted on a large void | Money leaves the account it is refunded from |

- A paid order cannot be voided. It is refunded.
- A refund to khata goes back to the account the money came from. On a split bill the cashier picks whose account.
- An order on a locked day cannot be voided or refunded until a manager reopens the day.
- Nothing financial is ever deleted. "Delete order" in the admin Orders list is a void with a reason.

### 2.11 Receipt and slips

| Paper | When | Content |
|---|---|---|
| Kitchen ticket | On send, per station | Serial, order type, table, waiter, lines for that station |
| Bill (F9) | Before payment | Lines and total, marked as not paid |
| Receipt | On full payment | Store block, receipt number, date, waiter, lines, discounts, charges, tax, rounding, each payment part with its payer, change, khata balance, footer, optional QR and barcode |
| Reprint | On request (`receipts.reprint`) | The same receipt marked DUPLICATE. Logged |
| Order slip, add-on slip, payment slip | Simple mode | Order slip on placing, add-on slip for new items with the same token, payment slip on completion |

- The receipt number is the business day, the branch code and the day's serial. The barcode on the receipt finds the
  order again when scanned at the till.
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
- An order can be moved to another table, and two tables can be merged into one order.
- Picking a waiter on a dine-in order also sets the table's waiter.
- Admin, Customers, Reservations: bookings with status booked, confirmed, seated, completed, no show or cancelled.

---

## 3. Kitchen display and token screen

### 3.1 Kitchen display (`/kitchen`)

1. A placed order appears as a card: serial, order type, table, waiter and its lines. A timer runs on each card.
2. The cook presses Start. The order becomes Preparing.
3. The cook bumps a single line, or presses Bump order. When every line is done the order becomes Ready.
4. A changed order shows the added lines. A cancelled line or order shows as cancelled.

Stations:

- A product belongs to a station (Products, Stations), for example Grill or Drinks.
- The display has a station filter. On one station's screen, Bump order readies only that station's lines. The card
  then reads "Done here, waiting for other stations".
- A deal whose parts belong to different stations shows each part on its own station.
- Each station can print its own kitchen ticket.

Other rules:

- Paying is not cooking. An order paid at once stays on the display until its lines are bumped.
- A pre-order appears two hours before it is due.
- Canteen meals never appear. They are served from the day's plan.
- Settings, Point of Sale, KDS Alerts: a sound on a new order, minutes after which a pending card turns red, and a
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
till.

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
   amount owed, so the order is paid and its cash is counted once.
4. The float returned posts to the cash account. Any difference posts as over or short. A short settlement raises a
   notification.

Cash on delivery is counted once. If the till already took the payment, the rider owes nothing for that order.

A float "spend" (for example fuel) records an expense. Temporary riders have a lifetime: one order, N orders, the rest
of today or N hours.

---

## 5. Online ordering and QR table ordering

Both arrive in one place: the till's QR orders tab and Admin, Orders, Online & QR orders.

### 5.1 Storefront (`/store/<slug>`)

Set up in Settings, Website Config (theme, pages, availability, delivery, pricing, contact, SEO).

1. The customer opens the public page, browses or searches the menu and adds dishes to the cart. Hidden menus,
   categories and products are not shown.
2. The customer picks delivery or pickup and gives a name, a mobile number and, for delivery, an address.
3. The system checks: online ordering is open, not in maintenance, delivery is enabled, and the minimum order for
   delivery is met.
4. The system creates an order with source `online`. It waits as pending.
5. The cashier accepts or rejects it. On accept it goes to the kitchen like a till order.
6. The customer follows the order with a link that carries a token. Stages: waiting, accepted, preparing, ready, on
   the way, done, rejected, cancelled.

The storefront has no OTP step, so a phone number is a claim. An online order attaches only to a customer record the
storefront itself created. It never attaches to a till customer's history or khata. Online orders earn no regular
discount. Customers can also leave a review, which appears under Settings, Customer Reviews.

### 5.2 QR table ordering (`/q/<token>`)

Set up in Settings, QR ordering, per branch: enabled, cashier accept, call waiter, ask for bill, running bill, guest
name.

1. The guest scans the table's QR card and sees the live menu.
2. The guest adds dishes and places the order, with a name when the branch asks for one.
3. With cashier accept on, the order waits until a cashier accepts it. Otherwise it goes straight to the kitchen.
4. A table that already has an open order takes the new round on that order. A round on an order the till has not
   sent yet always waits for the cashier.
5. The guest can call a waiter or ask for the bill. Both show on the till. The guest can see the running bill.
6. Rejecting a round removes only that round's lines. The rest of the bill stands.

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
  of the sale. Inventory Reports, Deduction Health shows the job, checks one order number and has a Retry button.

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

- Someone who can view stock drafts and submits. Posting and approving need `stock.actions`.
- A document cannot post on or before the stock day lock, on a closed business day, or with a future date.
- A manual move that would take a level below zero is refused unless the setting allows it.
- Ledger rows are never edited. A voided document is reversed with new rows.

### 6.4 Purchasing and receiving

1. Purchasing, Purchase Orders: create a PO for a supplier with items, quantities and prices. A purchaser can be
   named. A supplier or item can be created inline with the right permission.
2. PO statuses: draft, sent, partial, received, cancelled.
3. Receive the PO (in full or in part). The system:
   - posts a PO receipt into the chosen section;
   - updates each item's weighted average cost;
   - raises what is owed to the supplier;
   - records the supplier price history;
   - writes a journal voucher.
4. Pay the supplier (section 8.5). Payments against a PO make it Unpaid, Partial or Paid.
5. Purchasing, Purchase Returns: return goods against a receipt. Settle it as a credit note (lowers the balance) or a
   cash refund (money into an account).

Other screens: Goods received (receipts without a PO), Purchase Price History (flags "wrong unit" when a purchase is
20 times off the usual price, and "valued below what you pay" when the booked cost is under 80 percent of the paid
price), Payables aging, Purchases report, and Inventory, Demand (reorder suggestions: buy or transfer).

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
- Prep batch: Inventory, Production. A sub-recipe (for example a sauce) is produced in a quantity. The system takes
  the ingredients out of the section and puts the output item in at the batch cost. After that the output is deducted
  like any item. Inventory Reports, Prep Batches lists the batches.

### 6.7 Costing and valuation

- Cost is the weighted average, updated on each receipt.
- Food cost percent is recipe cost over the selling price before tax. It shows red above the target in Inventory
  Settings. Inventory, Food cost and the Product Analysis view show it per product and per order type.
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
- Fields that help find a person: phone, khata number, roll number, room, guardian phone, group. A guardian phone may
  be shared by several customers.
- Old balance from a paper register: one opening entry per customer, with a reason.
- Add charge / credit: a correction up or down, with a reason. It needs `khata.adjust` or a manager PIN.
- Entries are insert-only. A mistake is reversed with a new entry. Both stay on the ledger.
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
| Customer spend, order count and loyalty points (all go to the host) | The name on each receipt line |

A refund of a share goes back to that person's account, up to what their share put there.

### 7.5 Payments from customers

1. The cashier (Receive payment on the till) or an admin user (Customers, Customer Payments) records money received
   from a customer: amount, method, reference. It needs `khata.collect`.
2. The system lowers the balance, posts the money to the method's account and writes a journal voucher.
3. The customer gets a WhatsApp balance message when auto-send is on.

Money can also be paid back to a customer (direction "paid").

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

A nightly job rebuilds every stored balance from the ledger.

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

### 8.2 Shifts

1. Open: the cashier opens a shift on the till's Shift screen with the opening cash. One open shift per cashier. The
   float comes out of the branch's safe.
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

With the payroll module on, a cashier who is an employee enrolled for fingerprint attendance must check in before
closing the shift.

The Shift screen also shows "Waiters today": each waiter's orders, sales and open bills.

### 8.3 Day close

1. Finance, Day close shows the day's state: open shifts, open orders, sales, discounts, tax, refunds, each drawer's
   count.
2. Lock the day. It needs every shift closed and no open order, unless forced. It needs `shifts.any` or a reports
   permission.
3. A locked day refuses new payments, refunds, voids, stock documents, supplier payments and khata corrections dated to
   it.
4. A manager can reopen the day with a reason.

Day-End Settlement (Reports, Cashier Till Report) settles every closed, unsettled shift of a day into company cash in
one go. Open tills block it unless forced. The Cashier Till Report shows "In tills now".

### 8.4 Expenses

- Admin, Expenses: record an expense with category, subcategory, amount, method or account, note and an optional
  receipt photo. Export CSV and PDF.
- On the till: Shift screen, pay-out from the drawer. Settings, Security & Cash can set a PIN for expenses and reports
  on the till.
- An expense posts money out of its account and writes a journal voucher. A voided expense is reversed.
- Sources: admin, till, payroll sync (salaries, wages, advances) and rider float spend.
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
| Trial Balance | Debits and credits per account. It must balance |
| Reports, Financial Reports | Profit and loss |
| Tax invoices | Invoices sent to the tax authority and the queue |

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

Settings, Audit Logs lists every create, update and delete with the user, time, before and after.

Staff, Commissions: rules that pay a commission per order taker or waiter. An order-taker commission credits the
waiter picked on the order, else whoever punched it.

### 9.2 Attendance

The payroll module is off by default (Settings, Modules).

Screens: Payroll, Fingerprint Attendance, with tabs Today, Sessions, Scan Log, Ledger (month grid), Enrolled,
Reports, Leave, Holidays, Employee Rules and Defaults.

1. An employee is enrolled with a fingerprint id.
2. A scan (from a reader, a kiosk tap or a manual mark) checks the employee in. A second scan checks out. A second
   tap inside the checkout gap shows "Already marked".
3. The status is decided at check-in from the minutes after shift start: present, late, half day or absent.
4. A job every 30 minutes closes yesterday's open rows as missing punches. A missing punch earns no overtime.
5. Days without a scan are filled as weekly off, holiday or approved leave by name, and otherwise absent when the rule
   says so.

Rules (Defaults, and per employee): a master switch, shift start, thresholds for late, half day and absent, overtime,
weekly offs, free allowances, penalties (fine, lose the day's pay, both or none) and a fine cap. With the master
switch off every scan is Present. When no rule exists the branch's business-day start is the shift start.

Leave requests are paid, unpaid or sick, and are approved or rejected.

### 9.3 Payroll

Employees (Payroll, Employees) have a department, designation, CNIC, salary components and a pay frequency: monthly,
weekly or daily.

Monthly run (Payroll, Run Payroll):

1. Generate the run for a month, for one branch or all branches. One payslip per employee and month.
2. Each payslip holds: base pay (pro-rated for joiners and leavers), salary components, absence deduction (calendar
   days or a fixed 26), late fines, tips and commissions, advance recovery and canteen meals.
3. The run saves a snapshot of the rules it used. Later rule changes never move a paid month.
4. Approve the run, then pay it from an account. Paying records salary expenses, closes the advances recovered and
   settles the canteen meals on each worker's account.
5. A run can be cancelled before it is paid. That releases its advance reservations.

Run statuses: generated, approved, paid, cancelled.

Daily and weekly wages (Payroll, Pay Wages):

1. The screen lists daily and weekly employees with what is due.
2. Days worked come from attendance. The manager can change the days and the amount.
3. A daily wage pays the days worked. A weekly wage also pays the weekly off, holidays and approved paid leave.
4. Paying records a Wages expense from the drawer or an account, can recover advances, and messages the employee.
5. A wage payment can be voided with a reason. It needs `wages.pay` or `payroll.manage`.

Other screens: Overview, Ledger, Reports, Settings, Employee Statement (earned, paid, advances, balance; can be sent
on WhatsApp).

### 9.4 Advances

1. Payroll, Salary Advances: record a request for an employee.
2. A manager approves or rejects it.
3. Paying an approved advance records an expense from the drawer or company cash.
4. The next payroll run, or a wage payment, recovers it. When nothing is outstanding the advance is repaid.

Statuses: pending, approved, rejected, paid, repaid.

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

### 10.2 At the kiosk and counter

1. The worker puts a finger on the reader. The reader types an id and Enter, like a keyboard. A card reader works the
   same way. With `canteen.manual_lookup` on, staff can find a worker by name, phone or CNIC.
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
- Daily and weekly wage earners keep their balance on the account for the statement.

### 10.4 Reports, offline and business day

- Canteen, Today: live counts and each dish against the planned quantity. Canteen, Reports: by day, session, dish,
  department and worker, with CSV and PDF.
- Offline the kiosk still identifies workers, applies the "already taken" rule against what it holds, prints the token
  and queues the claim. On reconnect the server judges each meal at the kiosk's scan time and refuses a second helping
  or a scan older than 72 hours. Two offline kiosks cannot see each other's claims until one syncs. The counter needs
  the connection.
- A session that opens between midnight and the day end belongs to the previous business day.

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
| Loyalty points | Settings, Loyalty Points | Points are earned when an order is paid, per rupees spent. A named customer redeems points as a discount before payment, above a minimum and up to a percent of the bill. Redemption options: a fixed amount, a percent, or a free item. Off by default | Reports, Loyalty Points Report |
| Vouchers | Settings, Vouchers | Batches with a value (fixed or percent), a minimum spend and an expiry. Personal codes belong to one customer. A public code works for anyone until it expires or hits its limit. The cashier types the code on the payment screen | Reports, Voucher Performance |
| Membership cards | Settings, Membership Cards | Card types (percent or fixed). A customer holds a card that is live, suspended or cancelled. The till applies a live card's discount by itself | Reports, Membership Card Report |
| Regular discounts | Settings, Regular Discounts | Recency tiers: a customer who ordered within N days gets the tier's discount. The smallest window wins. A blocked list excludes customers. Applied automatically when the customer is set | Reports, Regular Discount Report |
| Promotions | Products, Promotions | Percent, fixed, happy hour or coupon, on the order, a category or a product, with date and time rules and a unit limit that shows Sold Out | Reports, Sales Reports |
| Deals | Products, Deals & Offers | A combo of fixed items sold as one line at one price | Reports, Product & Deal Reports |

Rules:

- A voucher never counts against the cashier's discount limit.
- Removing a voucher discount, or voiding its order, gives the voucher back.
- Points spent on a voided order go back to whoever spent them. Points are earned once per order, even if it is
  reopened and paid again.
- Loyalty, spend and order counts follow the order's own customer, not each payer of a split bill.
- A customer who never ordered gets no regular discount. Online orders get none.
- Birthday offers: a one-use coupon sent by WhatsApp on the customer's birthday, to customers who opted in.
- Customers, Campaigns sends WhatsApp campaigns to customers. The till's Campaign tab sends vouchers.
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
  staff member can write to EasAlpha. Managers approve support
  logins.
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
source, rider, date and sort.

### 12.3 Report conventions

Every report uses one frame (`easalpha-web/src/components/admin/report-shell.tsx`).

| Convention | Rule |
|---|---|
| Date range | One picker with presets: Today, Yesterday, Last 7 days, Last 30 days, This month, or custom dates |
| Default | Today, meaning the branch's current business day, not the calendar date |
| Business day | Every figure is grouped by business day. A sale at 01:30 belongs to the previous day |
| Revenue | Counts completed orders only. Open orders are shown separately |
| Export CSV | Built from the rows on screen |
| Export PDF | Built in the browser from the same rows (`easalpha-web/src/lib/pdf.ts`): band with the business and title, the period and filters, a striped table, totals, page numbers |
| Refresh | A button on every report |
| Permissions | A report shows only what the session may see: all, the branch, or the user's own shift or deliveries |
| Totals and paging | Worked out on the server |

Only customer bills are rendered as PDF on the server, so they can be attached on WhatsApp and printed in bulk.

Two rules worth knowing when reading reports:

- Payment totals by method count payment lines. A bill split three ways is three payments and one order.
- The Order Taker report credits the waiter picked on the order, else whoever punched it. The Cashier and Cashier Till
  reports credit whoever rang the order up.

Reports, Scheduled reports sends chosen reports by WhatsApp or email on a schedule. The AI reports (AI Pricing
Analysis, AI Stock Forecast) are advisory. A rules engine builds them daily. No language model is called today.

---

## 13. Offline

The detail is in `ARCHITECTURE.md`. In short:

What the cashier can keep doing with no connection:

- Take, hold, send and edit orders. The till has the menu, customers, staff and discount tiers saved locally.
- Take payment by cash, card and khata. Wallet, bank and QR methods need the connection.
- Scan barcodes, pick a waiter, split a bill between saved customers.
- Print receipts and slips from the till's own copy.
- Open and close a shift, record cash movements, receive a khata payment, void and refund.

What needs the connection: adding a new customer in the split panel, staff meal approval, accepting online and QR
orders, the canteen counter.

How it works:

1. Every till action is saved on the device first, then pushed to the server in order.
2. An order made offline gets a label with the till's code, for example `T1-059`.
3. On reconnect the queue pushes by itself. Each record carries its own id, so a retry is recorded once.
4. The server applies the same rules as online: customer required, waiter required, limits, locked days.
5. A record the server refuses moves to the Needs attention list (till: Attention tab; admin: Settings, Needs
   attention). The cashier fixes it and retries.

Differences from online:

- A sale already happened, so the server does not undo it. A khata sale over the limit stands and is written to the
  audit log. A non-cash payment above what the server asks for is taken at the amount due.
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
| Discount limit | A limit per role (Cashier 10 percent). Above it a manager PIN, both names saved | Discounts are the easiest way to lose money |
| Vouchers | Do not count against the discount limit | Their value was fixed when the batch was made |
| Credit limit | A khata sale that would exceed the limit is refused online. Offline it stands and is logged | An offline sale already happened |
| Credit hold | No new khata sales while a bill is overdue past `khata.credit_hold_days` | The owner decides how long to wait |
| Walk-in customer | Exactly one per business. No khata | Anonymous sales need one bucket, and credit needs a name |
| Split bill | A split changes who pays. It never multiplies the order | Stock, tickets and revenue are per order |
| Split spend and points | The host gets the whole bill's spend and points | Kept simple until the owner decides otherwise |
| Reopen | Needs `REOPEN_ORDER`. The order must be paid again through the payment screen | An edited bill must match its money |
| Overpaid after edit | Completion is refused until the excess is refunded | No unexplained money in the takings |
| Delivered | A rider marking Delivered does not close the order | The cashier holds the cash record |
| Cash on delivery | Counted once, as the order's cash payment | Till and settlement must not both count it |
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
| Modules | Customer accounts, payroll and canteen are off until the owner switches them on. Off never deletes records | A small shop should not see screens it does not use |
| Canteen meal | One meal per worker per session, by a unique index | "I never ate" is settled by the record |
| Night canteen session | Belongs to the business day it opened | It is one meal on one plan |
| Online customer | A storefront phone number never attaches to a till customer | A phone typed on a website is not proof of identity |
| Guest rounds | A guest never sends a waiter's unsent order to the kitchen | The waiter decides when the table's order goes |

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
4. Waiter: switch Waiter required on for walk-in, try to send without one, pick one, check the kitchen card, the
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
