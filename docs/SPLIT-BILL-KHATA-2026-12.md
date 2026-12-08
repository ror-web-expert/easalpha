# Split bill on several accounts (8 Dec 2026)

One bill, several people: a table of students in a canteen or hostel mess, colleagues in a hotel restaurant. The till
takes the order as one bill and the payment as one part per person. A khata part goes on that person's own account,
with that person's credit limit and credit hold; a cash or card part just says who paid it. Each person's ledger lists
only their share, the receipt prints each name, and a refund of a share goes back to the account it came from.

Requested by the owner on 8 Dec 2026 ("when a group order they just give the name or phone number... total amount
split on all customers or students... sometimes equally, sometimes one or two people pay and others say add in
khata"). Built the same day; not yet committed (another change, the waiter on every order, is in the same tree).

## How the cashier uses it

1. Take the order as usual, with or without a customer (the "host"). Payment (F8).
2. Open **Split the bill**. The host, if any, is person 1. Add each person by name, phone, khata or roll number; a new
   person is added with a name and phone on the spot (online only).
3. **Equal shares** divides the bill in whole rupees and puts the odd rupees on person 1; **Type each part** lets the
   cashier type the parts. Each person gets a method: Cash, Card, wallets, Khata. A khata row shows what the person owes,
   their limit and what this part leaves them owing.
4. **Take N parts** puts the parts on the payment screen as splits ("Khata · Hamza Khan Rs 526"); **Finish** takes them.
5. One friend only: pick Khata, then **Someone else's account** puts just that part on the friend's account without
   changing the order's customer; the next part is back on the host.

The receipt prints each part with the payer's name and, for a split, an ON ACCOUNT block: each account, its share and
its balance after this sale. An ordinary account sale still prints the single "Account balance" row.

Settings, Point of Sale, Payment Screen: **pos.payment.split_bill** (on by default) hides the section when off.

## Rules the ledger follows

- A payment line may carry `customer_id`. The processor charges that person's khata (limit, hold, walk-in and
  deactivated checks are theirs); nothing named means the order's customer, as before. Every payment stores its payer;
  older rows already held the order's customer.
- The whole payment is one transaction: if one person is over their limit (online), nobody is charged and the error
  names the person. Offline, the till refuses a khata part over the saved limit before it is taken, as it did already.
- The ledger reads charges by the payer on the payment and refunds by the customer on the refund (new column
  `refunds.customer_id`, backfilled with the order's customer for every older account refund). A charge entry carries
  `payers` (how many people paid a share) and `order_total_minor` (the whole bill); the admin ledger shows "Split 4 ways".
- A refund to khata on a split order names whose account (`customer_id`). Rules: a sharer gets back at most what their
  share put on their account, less what already went back; the order's own customer may also take a money sale back as
  store credit (unchanged); with no customer on the order and several accounts, the server asks ("say whose account").
  The admin order drawer and the till's Orders screen show a **Credit to** choice when the bill is on more than one account.
- The order's customer stays locked once *their own* account carries a share; shares on other people's accounts do not
  pin the host, so the host can still be set or changed.
- Order stats (orders count, net spent) belong to the host only. GET /orders?customer_id= also returns the group orders
  a person paid a share of.
- WhatsApp: each khata payer gets the per-sale message with their own share (setting khata.notify_each_sale), including
  a student's guardian through the usual account phones.
- Nightly balance rebuild and all reports: unchanged, since they already summed payment lines by customer and method.
- The canteen (worker share on khata, company share on the internal method) is unchanged: it never names a payer.

## What stays per order and what is per person

A split changes who pays; it never multiplies the order. Checked on 8 Dec 2026 after the user asked about stock:

- **Stock** moves once per order, at completion, guarded by `orders.stock_deducted_at` and a unique index on the sale
  rows (`Stock::Deduction`). One Coke on a bill split three ways leaves the shelf once; the same bill pushed from the
  offline queue, or pushed twice by a retrying till, still once. A refund of one person's share returns no stock; stock
  comes back (or is wasted) only when the whole order is refunded, as before. Proven in `split_khata_spec.rb`
  ("deducts stock once ...").
- **Kitchen tickets, order counts, revenue, tax, the sales journal and commissions** are per order and read the order,
  not its payments.
- **Payment totals by method, day end, Z report, cashier till and the catalogue payments report** sum payment lines, so
  a split shows its cash part under cash and each khata part under khata; "payments" counts there count lines, so a
  three-way bill is three payments and one order.
- **Khata ledgers and balances** are per person, each with only their own share (the point of the feature).
- **Order lists** include the bills a person only shared: the till and admin order filters by customer, and the
  Orders tab on the admin customer page (`GET /customers/:id/orders`), whose count is the list's length.
- **Customer spend, orders count, last order and loyalty points** still belong to the order's own customer (the host):
  the host's `net_spent_minor` and points count the whole bill, the sharers get none, and a refund of a sharer's part
  lowers the host's spend. Unchanged from before the feature, and left so on purpose until the user decides whether
  spend and points should follow each payer's share instead (see Open points).

## Offline

Queued payments carry `customer_id` (order records and payment records alike, and when a stored order is sent again).
The server applies the limit checks at replay as it did for one customer. The offline receipt prints the names and the
accounts from the till's saved customers; each person's saved balance is bumped by their own share.

## What changed

API: `payments/processor.rb` (payer_for, handle_khata! per person, per-payer notify), `payments/refunder.rb`
(khata_customer!, refund.customer_id), `customers/ledger.rb`, `customers/notify.rb`, `receipts/builder.rb` (payments
with payer, khata.accounts), `payment_serializers.rb`, `payments_controller.rb` and `sync/push.rb` (customer_id on
refunds), `orders/builder.rb` (lock_customer!), `orders_controller.rb` (customer_id filter), `settings/registry.rb`
(pos.payment.split_bill), `demo/rich_seed.rb` (one dine-in order in five with an account customer is split),
migration `20261208090000_add_customer_to_refunds`, spec `split_khata_spec.rb` (8 examples), two older specs loosened
to `include` on the receipt's khata block.

Web: `lib/pos-split.ts` (pure split rules, tested), `components/pos/split-bill.tsx` (the panel), `payment-dialog.tsx`
(payer on a part, Split the bill section), `pos-actions.ts` (payer through online, offline and queued paths; local
receipt; refundOrder customer_id), `sync.ts`, `db.ts`, `types.ts`, `receipt-format.ts` (paymentLineLabel,
khataAccountLines), `receipt.tsx`, `print.ts`, admin `order-drawer.tsx` (Paid by column, Credit to), till
`pos/orders/page.tsx` (Credit to), `customer-accounts-helpers.ts` (Split N ways), `help-faq.ts`.

## Tests and manual checks (8 Dec 2026)

- API: `split_khata_spec.rb` 9 examples green (the ninth proves stock moves once per split order); the whole suite (883 examples) green once two older expectations
  learned the new `pos.payment.split_bill` switch and the receipt's optional refund `payer`. A refund row carries
  `payer` only when it credited a sharer other than the order's customer, so ordinary receipts keep their old shape.
- Web: `pos-split.test.ts` 9, `split-bill.test.tsx` 4, `payment-dialog-split.test.tsx` 3, `receipt-format-split.test.ts`
  2; the whole vitest suite green after three older expectations learned about the new section and fields.
- Manual, on the local stack with the Demo Cafe (scripts/split-bill-manual.mjs, split-bill-offline.mjs,
  split-bill-admin.mjs; re-run 8 Dec 2026 evening with screenshots in tmp/split-bill-walk/, which git ignores):
  - Online: Rs 1,578 between three people, Rs 526 each; Bilal cash, Hamza khata, Usman khata over his Rs 200 limit →
    "Split Test Usman would exceed the credit limit of Rs 200", nobody charged; Usman's part taken in cash; order paid;
    Hamza's ledger shows one charge of Rs 526 ("Split 2 ways", whole bill Rs 1,578), Bilal and Usman nothing.
  - Refunds: Rs 527 to Hamza refused (refund.too_much, Rs 526 left); Rs 1 to Usman refused (no part on his account);
    Rs 50 to Hamza accepted, his balance Rs 476, Bilal unchanged; the receipt lists the refund with his name.
  - Admin: the customer page ledger reads "Split 2 ways · 2x Chicken Tikka, 1x Seekh Kabab"; the order drawer's
    Payments tab has a Paid by column; the refund dialog offers Credit to only when more than one account carries the bill.
  - Offline: the till offline, Rs 557 between two saved customers (Rs 279 and Rs 278), receipt from the till's copy
    with both names and the ON ACCOUNT block; back online the queue synced the order with both payers and Hamza's
    account rose by exactly his Rs 278.
  - Balances::Rebuild.customers! on the demo business after all of this: 0 customers touched (cache equals ledger).

## Open points

- Spend and loyalty follow the order's customer, not each payer: on a split the host is credited the whole bill in
  `orders_count`, `net_spent_minor`, the Customers report and loyalty points, and the sharers nothing. If the user wants
  per-person spend, `update_customer_stats!` and `Loyalty.earn!` would take each captured payment's `customer_id` and
  amount, and the refunder would lower the credited person's spend; about a day's work with the report and offline
  regular-discount rules to check.

- A cash part added from the ordinary draft line (not the split panel) names nobody; only the panel and khata parts
  carry a person. The receipt then prints a plain "Cash" line for it.
- Equal shares in whole rupees leave the odd rupees on person 1 (the host). Owners who want them elsewhere can type
  the parts.
- Commit and deploy are with the owner; the waiter-on-every-order change in the same working tree is committed
  separately by its own session (see docs/WAITER-ORDERS-PLAN-2026-12.md).
