# Waiter on every order: plan (8 Dec 2026)

Owner's ask, 8 Dec 2026: when any order is punched (walk-in and takeaway included), the till must ask for the
waiter. The order goes to the kitchen under that waiter's name. When the guest asks for more, the cashier finds the
waiter's open order, adds the items and sends again. When the guest is done, the waiter collects the money and brings
it to the till, which takes the payment and completes the order. At day end the owner sees, per waiter, how many
orders they took and for how much.

Terms: the SPEC calls these people **Order Takers** (Staff → Order Takers, the "Order Taker" settings card, the Order
Takers report). The built-in **Waiter** role is an order taker (`Membership.staff_type_for`). Admin screens keep the
SPEC names; the till says "Waiter", which is what a restaurant says.

## 1. What the app does today (read 8 Dec 2026)

The owner is right: **the till never asks for a waiter.** The pieces exist on the server but nothing on a screen uses
them.

| Area | State | Where |
|---|---|---|
| Order column | `orders.waiter_membership_id` exists (also on `dining_tables`). | `db/schema.rb` |
| Who sets it | Only `POST /tables/:id/assign_waiter`, and **no screen calls it** (the table picker has no waiter). | `tables_controller.rb:112`, `components/pos/dialogs.tsx:109` |
| Who an order is credited to | `taken_by_membership_id` = the person signed in on the till with their PIN. With one cashier punching for the floor, every order is "taken by" the cashier. | `orders/builder.rb:16` |
| Till payload | `waiter_membership_id` is not permitted online, not in the offline push (create or update), not in the cart, not in the local order, not in the sync update field list. | `orders_controller.rb:415`, `sync/push.rb:171` and `:241`, `store/cart.ts`, `lib/db.ts:10`, `lib/pos-actions.ts:286`, `lib/sync.ts:383` |
| Required rule | Customer Required exists per order type (till check plus server check at place). Nothing like it for a waiter. | `lib/pos-rules.ts:29`, `orders/transitions.rb:283`, `settings/registry.rb:52` |
| Order Takers report | Groups by `taken_by_membership_id`, so today it shows the cashier. Columns: orders, revenue, average; date range defaults to the last 7 days; no per-day rows. | `reports/sales.rb:72`, `admin/reports/order-takers/page.tsx` |
| Commissions | The "waiter" rule reads `waiter_membership_id`, so it pays nobody today. "order_taker" reads `taken_by`. | `reports/commissions.rb:6` |
| Cashier Till, My Till | Both count orders by `taken_by` (who rang up). Correct as they are: they answer who handled the till. | `reports/cashier_till.rb:11`, `shifts/day_end.rb:37` |
| Orders screen (till) | Search matches serial, table and customer only; cards show no staff name. | `app/pos/orders/page.tsx:124` |
| Kitchen ticket and KDS | Carry serial, order type and table code; no waiter. | `kitchen/tickets.rb:11`, `app/kitchen/page.tsx:141` |
| Receipt | One line, "Cashier": completed_by or taken_by. | `receipts/builder.rb:19`, `lib/print.ts:174` |
| Staff list on the till | The sync pull already sends every branch member (id, name, role, status) and the web **ignores it**. Pairing also returns who can sign in. | `sync/changes.rb:42`, `devices_controller.rb:127` |
| Settings card | "Order Taker" has one key: print through the desktop. | `settings/registry.rb:51` |
| Spec and docs | SPEC: "Floor staff who punch walk-in orders; tracked for daily performance" and the report "Orders punched per order taker". `docs/01-features.md` P12 claims waiter sales and a daily report are done; they are not usable without this work. | `docs/SPEC.md:129`, `:876` |

## 2. The flow we build

1. **Punch.** Cashier adds items, picks the order type (walk-in, takeaway, dine-in, delivery). A **Waiter** button
   sits beside Customer and Table in the order panel (F6). It opens a picker of the branch's active order takers:
   big tiles, a search box, the last-used names first. Nothing is saved until Send, Hold, Pay or Place unpaid, and
   each of those stops with "Waiter required: pick one (F6)" when the setting demands it for that order type, the
   same way Customer Required does today.
2. **Kitchen.** Send (F5) places the order. The kitchen ticket and the KDS card show the waiter's name, so the
   kitchen calls the right person when the food is up.
3. **Add more.** Orders → Open tab gets a row of **waiter chips** ("Usman 3", "Zeeshan 1") above the cards; tapping
   one shows that waiter's open orders; the search box also matches the waiter's name; each card shows the name.
   Open → add items → Send: the server sends a "changed" ticket with only the new lines, as it does today.
4. **Pay.** The waiter brings the money. Cashier opens the order (from the chips or the search), Pay (F8), takes the
   payment; the receipt prints **Waiter: Usman** and **Cashier: Ayesha**. The payment is received by the cashier (as
   now), so the Cashier Till report keeps answering who holds the cash, and the waiter report answers who sold.
5. **Day end.** Shift screen: a **Waiters today** card (orders, sales, open bills per waiter) so the cashier knows
   which waiter still has an unpaid bill out before closing. Admin: the Order Takers report by waiter, with per-day
   rows and export.
6. **Table orders.** Picking a waiter on a dine-in order also sets the table's waiter; opening a table's running order
   pre-fills its waiter. Moving the order to another waiter uses the same picker and is written in the order's story.
7. **Waiter with a tablet.** If the signed-in user is an order taker (a waiter on a tablet), the waiter field
   fills with them; they can change it.

## 3. Decisions for the owner (recommendation first)

| # | Question | Recommendation | Alternative |
|---|---|---|---|
| D1 | Required on which order types? | Four settings under the "Order Taker" card, like Customer Required: `pos.order_taker.required.{dine_in,takeaway,walk_in,delivery}`. **Default off** for existing businesses (nothing changes for clients who did not ask); switched **on for all four** for this client and for Demo Cafe. | One switch for all types. Simpler, but a delivery-only branch would be forced to pick a waiter on rider orders. |
| D2 | Who is in the picker? | Active members with staff type **Order Taker** allowed at this branch (Staff → Order Takers; the Waiter role lands there). Cashiers and managers are not listed, so the report stays clean. | Setting to include cashiers, for a counter where the cashier also serves. Can be added later. |
| D3 | What does the Order Takers report count? | **The waiter when one was picked, else who punched** (`COALESCE(waiter_membership_id, taken_by_membership_id)`). Matches the SPEC wording and the owner's ask; the cashier only appears on orders with no waiter. Cashier Till and My Till keep `taken_by` (who rang up). The commission rule "order_taker" follows the same rule; "waiter" stays strict. | A separate "Waiters" report beside Order Takers. Two reports for one question. |
| D4 | Remember the last waiter for the next order? | **No.** Required means a conscious pick per order; mis-crediting is what we are trying to stop. The picker lists the last-used names first, so a pick is one tap. | Keep the last waiter until F1 (new order) is pressed twice. |
| D5 | Can the waiter be changed after sending? | **Yes**, with `orders.create` (any till user), written to the order's story ("Waiter changed from A to B by C"). Changing it after payment follows the reopen rules. | Manager PIN to change a waiter. Slows the floor for little gain. |
| D6 | Orders from QR, website, Foodpanda, app? | **Not required** (no waiter took them), like Customer Required. The cashier may pick one when accepting, and that order then counts for the waiter. | Required at accept time. |
| D7 | Orders queued offline without a waiter (setting turned on while the till was offline)? | The server refuses them at push with `order_taker.required`, as it refuses a missing customer; the till lists them under Attention and the cashier picks a waiter and retries. Consistent with the customer rule. | Accept and flag. Breaks the rule for the day's report. |

## 4. Build plan

### Phase A: server (Rails API)

| Step | Change | Files |
|---|---|---|
| A1 | Settings: four booleans under "Order Taker", default false, with the client text "A waiter (order taker) must be picked on walk-in orders" and so on. Add `staff_type` to the staff payload the pull sends, so the till can pick order takers out of it. | `services/settings/registry.rb`, `services/sync/changes.rb` |
| A2 | Permit `waiter_membership_id` online (create and update) and in the push (`apply_order`, `apply_order_update`). Builder checks it names an active member of this business allowed at the branch; a deactivated or foreign id is `order_taker.unknown` (422). | `orders_controller.rb:415`, `sync/push.rb:171, :241`, `orders/builder.rb` |
| A3 | `Transitions.require_order_taker!(order)` beside `require_customer!`: for source till and app, raise `order_taker.required` when the type's setting is on and the order has no waiter. Called from `place!`, and from `close!` for Direct Unpaid Orders. | `orders/transitions.rb:283` |
| A4 | Serializers: `waiter_membership_id` and `waiter_name` in `summary` (so the Orders screen, the live feed and the kitchen have it). Preload the membership to avoid N+1 (`includes(waiter_membership: :user)`). | `services/order_serializers.rb`, `orders_controller.rb#index`, `channels/orders_channel.rb` |
| A5 | Orders index: `waiter_membership_id` filter and `q` matching the waiter's name. | `orders_controller.rb#index` |
| A6 | Kitchen tickets: `waiter_name` column (migration) filled at create, so a printed ticket and the KDS card carry it without a join. | `kitchen/tickets.rb`, migration |
| A7 | Receipt: `waiter` beside `cashier`. | `receipts/builder.rb:19` |
| A8 | Story: an "order_taker_changed" entry with both names when the waiter changes on a saved order. | `orders/story.rb` |
| A9 | Tables: placing a dine-in order with a waiter sets the table's `waiter_membership_id` (in `assign_table!`); `assign_waiter` keeps working the other way. | `orders/builder.rb`, `tables_controller.rb:112` |
| A10 | Reports (D3): `Sales#order_takers` groups by the coalesced key; rows gain `items`, `open_orders`, `open_minor` (unpaid bills out right now), `voids`, `average_minor`. New `GET /reports/order_takers/daily?from&to` → `[{ day, membership_id, name, orders, revenue_minor }]` for the per-day table. Commissions "order_taker" uses the same key. Index on `orders (branch_id, business_day, waiter_membership_id)`. | `reports/sales.rb:72`, `reports/revenue.rb`, `reports/commissions.rb:6`, `reports_controller.rb`, `routes.rb`, migration |
| A11 | Till summary for the Shift screen: `GET /shifts/waiters_today` (or a field on `my_till`) → per waiter: orders, sales, open bills count and amount, for today. Permission: `orders.create`. | `shifts/day_end.rb#my_till`, `shifts_controller.rb` |
| A12 | Demo seed: give every dine-in, walk-in and takeaway order one of the two seeded waiters, so Demo Cafe's report and commissions show numbers on day one. | `services/demo/rich_seed.rb:723` |

### Phase B: till (web POS)

| Step | Change | Files |
|---|---|---|
| B1 | Keep the pull's staff list: a `staff` table in the till database, replaced on each pull (deactivated members dropped). `useStaffStore` exposes `orderTakers(branchId)`. | `lib/db.ts`, `lib/sync.ts:498`, new `store/staff.ts` |
| B2 | Rules: `orderTakerRequired(settings, orderType)` beside `customerRequired`; `orderTakerOptions(staff, session)` (active order takers, last-used first, the signed-in order taker pre-selected). Vitest for both. | `lib/pos-rules.ts` |
| B3 | Cart: `waiter_id`, `waiter_name`. Local order: the same two fields. Mapping in `cartToLocal`, `serverToLocal`, `localToCart`, `orderInput`, the queued `order_update`, and `UPDATE_FIELDS`. | `store/cart.ts`, `lib/db.ts`, `lib/pos-actions.ts:118, :152, :208, :286, :359`, `lib/sync.ts:383` |
| B4 | Sell screen: Waiter button in the order panel header (name when picked, "Waiter" when not, red outline when required and empty), F6 opens the picker, `ensureOrderTaker()` runs in `send`, `hold`, `openPay` and `placeUnpaid` after `ensureCustomer()`. New order (F1) clears it (D4). | `components/pos/order-panel.tsx`, `app/pos/page.tsx:216, :262, :425` |
| B5 | `WaiterPicker` dialog: M3 tiles (name, role), search box, "No waiter" only when the setting is off for this type, offline-safe (reads the staff store). | `components/pos/dialogs.tsx` |
| B6 | Table flow: opening a table's running order pre-fills its waiter; picking a waiter on a dine-in cart shows on the table tile after refresh. | `app/pos/page.tsx:209` |
| B7 | Orders screen: waiter chips above the Open tab, `q` matches `waiter_name`, each card shows the name; the `/orders` refresh keeps the field. | `app/pos/orders/page.tsx:124, :210` |
| B8 | Receipt and print: "Waiter" row on the screen receipt, the 58/80 mm print and the bill preview. KOT print adds the name under the table line. KDS card: a badge with the waiter's name. | `components/pos/receipt.tsx:91`, `lib/print.ts:174`, `lib/bill.ts`, `app/kitchen/page.tsx:141` |
| B9 | Shift screen: "Waiters today" card from A11 when online; offline, the same figures from the local orders of the day. | `app/pos/shift/page.tsx:201` |
| B10 | Attention screen: the `order_taker.required` rejection reads "Pick a waiter and try again" and opens the order in Sell. | `app/pos/attention/page.tsx` |

### Phase C: admin

| Step | Change | Files |
|---|---|---|
| C1 | Order Takers report: range defaults to **today**; cards: order takers, orders, value, open bills; table: Staff, Orders, Items, Sales, Average, Open bills, Voids; a second table "By day" (staff × day) from A10; both in the CSV and PDF export. Description reads "Orders per waiter / order taker: the waiter picked on the order, else who punched it." | `admin/reports/order-takers/page.tsx`, `components/admin/report-sections.tsx:101` |
| C2 | Settings → Point of Sale: the four switches render from the registry (no page change); the card description explains D1. | `settings/registry.rb` |
| C3 | Admin Orders page: waiter in the order dialog header and in the story. | `admin/orders/page.tsx` |
| C4 | Staff → Order Takers description: "Floor staff who take orders; picked on the till when an order is punched; tracked daily in Reports → Order Takers." | `admin/staff/order-takers/page.tsx` |

### Phase D: docs, demo, release

- `docs/DECISIONS.md`: one row per decision in section 3 as the owner settles them.
- `docs/01-features.md` P12 and `docs/TESTING-GUIDE.md`: the flow in section 2 as a test script.
- Demo Cafe: switch the four settings on, reseed (A12), check the report shows Usman Tariq and Zeeshan Haider.
- Desktop app: no change needed (it wraps the web POS); the KOT line is a print-format change only.
- Deploy: push to `main` auto-deploys; migrations (A6, A10) run on deploy.

## 5. Edge cases covered

- **Offline till.** The picker reads the cached staff list; the required check runs on the till; the server
  re-checks at push (D7). A waiter deactivated while the till was offline is refused as `order_taker.unknown` and
  shows in Attention.
- **Two tills.** Till A punches under Usman, till B adds items later: the order's waiter is on the server row, so
  B's chips show it after its next pull or refresh.
- **Held orders.** Hold (F4) also requires the waiter when the setting is on, so a recalled order carries it.
- **Reopened orders.** Waiter kept; a change follows the reopen PIN rules already in place.
- **Voids and refunds.** The report's Voids column counts the waiter's voided orders; refunds come off their revenue
  on the refund's day, by the one revenue rule.
- **Staff meals.** No sale, so not in revenue; counted in Orders only if the owner wants (default: excluded, as the
  Order Takers report does today).
- **Merged tables.** Each order keeps its own waiter; the merged bill lists both if they differ.
- **Guest orders (QR, web, Foodpanda).** Never required (D6); the cashier's pick at accept time counts.

## 6. Tests

- API request specs: create and update with a waiter (online and push); `order_taker.required` per type and per
  source; `order_taker.unknown`; serializer fields; kitchen ticket name; receipt line; story entry; table waiter on
  place; reports (coalesce, open bills, daily rows, commissions); waiters_today.
- Web vitest: `orderTakerRequired`, `orderTakerOptions`, picker (search, pre-select, offline), `ensureOrderTaker` in
  the sell page test, mapping round trip (cart → local → payload → server → local), Orders screen chips and search,
  receipt rows, shift card.
- Screen walk on Demo Cafe in Chrome and the desktop app: the whole flow in section 2 twice (dine-in with a table,
  walk-in without), with the KOT and the receipt printed on the text-mode driver.

## 7. Effort

| Phase | Days |
|---|---|
| A server | 2 |
| B till | 2.5 |
| C admin | 1 |
| D docs, demo, screen walk | 0.5 |
| **Total** | **6 days** |

## 8. Later, not in this plan

- Waiter cash hand-over as a record (the waiter "settles" with the cashier and signs), with a shortfall per waiter.
- Tip split per waiter from card tips.
- Floor sections: a waiter owns tables 1 to 6, and new orders on those tables default to them.
- Per-waiter targets and a leaderboard on the dashboard.
