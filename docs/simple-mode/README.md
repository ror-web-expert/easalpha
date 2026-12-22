# EasAlpha Simple mode: handoff pack

Everything needed to build the ArfaPOS-style till in EasAlpha: the plan, the 8 screen designs and the colours.

Made on 21 Dec 2026. Nothing in this pack is built into EasAlpha yet.

## What is inside

| File or folder | What it is |
| --- | --- |
| `PLAN.md` | Review of ArfaPOS and EasAlpha, match table, 8-phase plan, slip steps, open items |
| `screens/` | The 8 screens as HTML and PNG. Open an HTML file in a browser and click through |
| `tokens.css` | Colours, corner sizes and text sizes used in the screens |
| `compare/` | 8 pictures: ArfaPOS (client's video) beside EasAlpha today |

## The screens

| # | File | Screen |
| --- | --- | --- |
| 1 | `screens/01-home.html` | Home: New Order tile, Active orders, Quick actions |
| 2 | `screens/02-menu-and-cart.html` | Menu with categories, Favourites first, cart on the right |
| 3 | `screens/03-choose-size.html` | Size step with extras and kitchen note |
| 4 | `screens/04-payment.html` | Discount, Service charge, payment tiles, Unpaid |
| 5 | `screens/05-order-confirmed.html` | Token number and the print buttons |
| 6 | `screens/06-orders-and-add-items.html` | Order list and detail, Add items, add-on marked |
| 7 | `screens/07-slips.html` | Order slip, Add-on slip, Payment slip |
| 8 | `screens/08-customer-in-cart.html` | Customer search inside the cart |

Click path in the browser: Home, New Order, Zinger Burger, Add to order, Order & Pay, Place order, View order.

## How to use it in VS Code

1. Unzip this folder.
2. Copy it into the EasAlpha project, for example as `docs/simple-mode/`.
3. Open the project in VS Code.
4. Open any file in `screens/` in a browser to see the design.
5. In Claude Code (or another AI assistant in VS Code), give one phase at a time. Start with the first prompt below.

## Prompts, one phase at a time

Change `docs/simple-mode/` if you put the folder somewhere else.

**First, before any code change**

```
Read docs/simple-mode/PLAN.md and docs/simple-mode/README.md.
Then find the code for: the till Sell screen (the /pos route), the cart, the payment dialog,
the Orders page, and printing (kitchen ticket, bill).
List the files. Tell me what the till prints today and whether items can be added to a
running order. Suggest how to add a "Simple mode" switch per restaurant.
Do not change any code yet.
```

**Phase 1: colours and photo menu**

```
Build phase 1 from docs/simple-mode/PLAN.md behind the Simple mode switch.
Follow docs/simple-mode/screens/02-menu-and-cart.html for layout and
docs/simple-mode/tokens.css for colours.
Show the item photo on each tile. If an item has no photo, show its category colour tile.
Favourites come first, then every category on one scrolling page.
```

**Phase 2: home screen**

```
Build phase 2 (Home) to match docs/simple-mode/screens/01-home.html.
After the PIN the cashier lands on Home. New Order opens the menu.
Active orders uses the existing open orders data. Add a setting: start screen Home or Menu.
```

**Phase 3: order slip, add-on slip, payment slip**

```
Build phase 3 to match docs/simple-mode/screens/07-slips.html and the
"Order slip and add-on items" section of PLAN.md.
1. A slip prints by itself when an order is placed.
2. From Orders, "Add items" adds to the same running order and prints an add-on slip
   with only the new items and the same token number.
3. When the order is paid and completed, a payment slip prints with every item.
Reuse the existing printing code. Show me the plan before you write it.
```

**Phase 4: cart and customer**

```
Build phase 4 to match docs/simple-mode/screens/08-customer-in-cart.html.
Customer search sits inside the cart, with no popup. Matches show phone and unpaid balance.
After picking, the cart shows the customer, the balance and the last order.
Add a confirm or undo to the New button so a cart is not lost by one tap.
```

**Phase 5: payment and finish**

```
Build phase 5 to match docs/simple-mode/screens/04-payment.html and 05-order-confirmed.html.
Add Discount and Service charge rows and an "Unpaid, pay later" tile.
Keep the existing cash keys, split bill, loyalty and tip. Show cash keys when Cash is picked.
```

**Phase 6: orders screen**

```
Build phase 6 to match docs/simple-mode/screens/06-orders-and-add-items.html.
List and detail on one screen. Filters for type, date, cashier and waiter.
Orders from earlier days must be reachable with the date filter.
```

**Phase 7: other ArfaPOS screens**

Not ready to build. Kitchen Display, Expenses, Reports, Riders Orders, Marketing and Web Orders need a video or screenshots from ArfaPOS first.

**Phase 8: move and switch**

Import the client's items with photos and customers with balances, run both systems side by side, then switch.

## Rules for the build

- Layout and flow follow ArfaPOS.
- Colours, name and logo stay EasAlpha's. See `tokens.css`.
- Simple mode is a switch per restaurant. Other restaurants keep the current till.
- EasAlpha's extras stay: item extras, kitchen notes, cash keys, bill preview.

## Read this before trusting the screens

- The HTML files are a picture of the design, not app code. They use inline styles and fixed sample data. Rebuild them as components in the app's own framework.
- Food pictures are simple drawings. Real item photos replace them.
- The orange "E" block is a placeholder, not the real logo.
- Items and prices come from the Demo Cafe menu. Customers, phone numbers, tokens and cash amounts are made-up samples.
- Not yet checked on the live till: what EasAlpha prints today, and whether items can be added to a running order. The first prompt above asks for this.

## Build state (22 Dec 2026)

All eight screens are built behind the per-restaurant switch `pos.simple_mode`, exactly as `screens/*.html` draw them — every screen is a full page with its own navy header, no popups:

- **01 Home** — `src/app/pos/home/page.tsx`: the PIN lands here; New Order tile, Active orders table, Quick actions.
- **02 Menu and cart** — `src/components/pos/simple-sell.tsx`: category rail with photos and counts, one scrolling page, one search box (name, barcode or item code), the cart aside with the customer search inside it (08), Note / Table / Waiter row, "Order & Pay Rs X" and "Hold order (F4)".
- **03 Choose size** — `src/components/pos/modifier-sheet.tsx` (`simple`): a full page with size tiles, extras, kitchen note, quantity and "Add to order · Rs X"; Esc / arrows / Enter work.
- **04 Payment** — `src/components/pos/payment-dialog.tsx` (`SimplePayPage`): Discount / Service charge / Tip rows with Add, the method tile grid with icons, the navy-clock "Unpaid, pay later" tile, cash keys under Cash, Split payment, and the Order summary aside with "Place order · Rs X".
- **05 Order confirmed** — `src/components/pos/simple-confirmed.tsx`: green check, TOKEN NUMBER block, facts rows, New order / View order / Customer receipt / Print slip again / Go to Home. The payment slip prints by itself on completion.
- **06 Orders and add items** — `src/app/pos/orders/page.tsx` (simple branch): list and detail on one screen; filters for type, date, state, cashier and waiter; Add items, Print order/add-on slip, Print bill, Take payment (straight to the payment page), Complete, Refund, Reopen, Void; the items table with Added times and Add-on rows; Order history.
- **07 Slips** — `src/lib/print.ts`: order slip, add-on slip (same token, only the new items) and payment slip, printed by themselves when a printer is reachable.
- **08 Customer in cart** — `src/components/pos/customer-search.tsx` (`simple`): results with initials, phone and the Due badge; "Add new customer".

In simple mode the Unpaid tile always **places** the order and keeps it open (Preparing · Unpaid; Take payment and Complete live on the Orders screen), a fresh order and items added to a running one alike. With the switch off the classic till keeps its own screens and its own Unpaid; the restyled waiter and customer popups and the messages below are the same on both.

### Changes asked for by the owner (22 Dec 2026)

These go past the screen designs, on the owner's instructions:

- **Unpaid after adding items.** An order placed "Unpaid, pay later", then reopened for more items and placed unpaid again, used to be completed and read Paid. Unpaid now always keeps the order open, and a completed order reads Paid only when its money is in (`statusBadge` in `simple-chrome.tsx`).
- **Home, Active orders.** Five rows in view; more scroll under a sticky header, with a scrollbar that always shows. A row opens that order on the Orders screen.
- **Home, Quick actions.** The first row holds the order states a cashier checks all day, each with its count: Preparing, Unpaid (with the amount due), Paid and Waiters. They open Orders on that state (`/pos/orders?show=preparing|unpaid|paid`) or the new Waiters page (`/pos/waiters`: each waiter's open orders, amount and completed orders; a tap opens their orders). The rules live in `src/lib/order-views.ts`, so a count on Home is always the number Orders lists. Reports and More (the admin panel) are gone from the till. Expenses is now **Shift & cash**: it is the till's only way to its shift (pay-outs, cash count, closing).
- **Orders, state filter.** Open, Preparing, Unpaid, Paid, All. Paid leaves out an order completed unpaid, and the waiter filter works on every state.
- **Waiter and customer popups.** They keep the navy-band look (`Dialog tone="navy"`), on the classic till too: waiters as avatar cards with the chosen one marked; the customer as a profile card (orders, balance, last order) with Use this customer, Repeat last order and Receive payment.
- **Messages.** They sit top right, under the bar. An error stays 10 seconds with a countdown bar and a close button, and the pointer over a message holds it. A failed print says what to do in plain words (`explainPrintError` in `src/lib/print.ts`); on the desktop app it has an **Open Printers** button. The confirmation page says "Order slip not printed" when the slip failed.
- **Screens opened from Home.** Rider orders, QR orders, Marketing, Shift & cash and Needs attention carry the simple navy bar with their own name and a **Home** button (`PosShell` in simple mode), not the classic tab bar. The kitchen display, opened on a till, has a **Home** button too (a kitchen screen has none).
- **Reload.** The desktop app's Reload (0.6.2) reloads the page that is open. Older apps open `/setup` on Reload, and `/setup` brings the till back to the page it left (noted in session storage as the page unloads, `src/lib/till-entry.ts`). A launch, like a PIN, opens the simple till on Home.

### Review fixes (22 Dec 2026)

A review of the changes above found these, now fixed:

- **What a kitchen slip prints** (`src/lib/order-slip.ts`). New is each line the kitchen has not had, and the extra on a sent line whose quantity went up (each line keeps `sent_quantity`). An add-on slip says how many items the order has in all. On the confirmation page, Print slip again reprints the add-on slip, not the whole order.
- **A save with no slip.** A save can send new lines to the kitchen with no slip: the discount check on an order with a customer, a reopened order's save, the payment page's save, a tax choice, a voucher or a waiter change. After every save, online or offline, the till notes, for each kind of item that save sent, how much of it the kitchen had on paper and how much the save sent (`saveOrder` in `src/lib/pos-actions.ts`, kept in the browser per order by `src/lib/held-slips.ts`). The next slip prints what the order has beyond that paper:
  - an item lowered after the save prints as it is now;
  - an item taken off after the save does not print;
  - no more than this till's saves sent, plus what it adds itself: items another till added and printed are not printed again;
  - a line's notes edited after the save take its share of the note with them, so it still prints, under its new notes;
  - the note survives the lock screen, Home, Orders and opening another order;
  - the note goes once the slip has printed (or after two days). A slip that fails to print keeps it for the order's next slip; Print slip again on the confirmation page clears it once it prints. A slip printed again from Orders or from the receipt also prints what the note holds, then clears it; if that print fails, the note stays;
  - a waiter or charge change saves the order and then takes the lines as the till now holds them, so what that save sent counts as sent. Before, the next save noted those items again, and once Orders had printed them the till's next slip printed them again. An item added or a line changed while that save ran stays for the next save, and each product's own discount stays on its lines.
- **Offline, the kitchen's share is kept.** An order placed or paid offline stores its lines as sent, so items added later print as an add-on, not as a whole new ORDER SLIP.
- **Lines keep the till's id.** A new line goes to the server with the till's own id for it (the server keeps it as `client_line_id`). An order made offline and edited after it syncs then keeps its lines; the server no longer cancels them and adds them again. Classic Unpaid on such an order saves the added items first; before, it dropped them.
- **Another size or other extras make a new line.** The server changes only the quantity, notes and price of a line it has, so a line edited to another size kept the old size and price. It now goes as a new line: the old one is taken off (with the usual check for a sent item) and the kitchen gets the new one.
  - The kitchen slip prints the new line with `Instead of: 1 Pizza (Small)` under it, as an ADD-ON SLIP (even when it is the order's only line), and its footer counts it as `Changed`, not `Added`. Before, a kitchen working from slips made both.
  - The note keeps what a line replaced (which line, its kind, how much is on paper, its name), so `Instead of` still prints when a save comes between the change and the slip: the size changed again after the save (Small to Large, saved, then Medium prints `1 Pizza (Medium)` / `Instead of: 1 Pizza (Small)`), only part of the line on paper (a raised Small, saved, then made Large says `Instead of` only what is on paper), a slip printed again from Orders after the change's slip failed, and a line's notes edited after the save. Each replaced line is said once a slip.
  - Set back after a save to the size the kitchen has on paper, the line prints nothing new: the kitchen has it already.
  - Changed lines of one size share what the kitchen has of it on paper: the slip says `Instead of` no more than it has, and an item of that size still on the order is still made. Before, two changed lines each took the whole paper ("Instead of 2" of 1 on paper), and the one left was never made. Paper a save gave to an `Instead of` leaves that size's note, so a line of the old size added later prints.
  - The slip prints one row per kind of item. What a row that prints nothing replaced (a line the kitchen's paper already covers, or a changed line then taken off the order) is still said: it takes the place of a new item of its size, else it goes under a row of the same product, or the first row. Before, the kitchen made the old item as well.
  - `src/lib/slip-stories.test.ts` plays 3,000 random cashier stories (sizes changed and set back, saves with no slip, failed slips, items lowered and taken off) against a paper kitchen that does what each slip says: the kitchen is never short of an item the order has, and makes no more than the cashier took off.
  - The new line takes the menu's price, tax and extras prices, as the server prices it.
  - Changed back to the size and extras it had, the line is the old one again, with the name and tax the order has, at the price of the order's type now (the server prices it so when it saves): nothing is taken off or sent twice. After a save took the old line off, the server adds it back once (it never matches a cancelled line), not on every later save.
  - A discount on the old line leaves with it, on the till as on the server (which leaves out a discount whose line is off the order). Before, the till still took it off, showed less than the server's total and stopped the payment. Changed back, the line has it again.
  - The item sheet keeps a line's size and extras unless the cashier changes them. A size renamed or re-priced in the menu since then no longer turns the line into a new one. A line that stays the same item keeps its name, price, tax and extras as the order has them (the server changes none of them), also after No Tax.
- **A note taken off a line** is cleared on the server too. Before, the server kept the old note.
- **A tax choice saves the order first**, as a discount does, so items added since the order was opened stay on it. The order keeps its customer, address and delivery zone.
- **Offline saves keep the status.** Placing an order that is ready, served or dispatched leaves its status as it is. A draft from the server placed offline is queued as placed, so the server places it (and the kitchen gets it) when the till is back online. A later save online places it too, if the server still has it as a draft or held.
- **Preparing** also counts an order paid at once while the kitchen is still cooking it, and a ready order with items added since: the server's `cooking` flag on the order summary (`OrderSerializers.cooking?`). The server sets it only:
  - where a kitchen screen bumps orders: at least half of the branch's last 30 orders that reached the kitchen in the past week were bumped, leaving out the last hour's (and a pre-order until an hour after it was due). A shop with no kitchen screen never bumps, its lines stay sent, and every paid order would otherwise count as cooking. One stray Bump from a till does not count, and khata charges and canteen meals, which never reach the kitchen, do not count against it. Where the branch has stations, the orders with a station's line are weighed;
  - while a kitchen screen shows the order: from yesterday on, and a pre-order from two hours before it is due;
  - where the branch has stations, for a line with a station (any station, also an archived one or one another branch set on the menu). A bottled drink with no station shows on no station's screen, unless the branch's orders of such lines alone were mostly bumped (at least 3), on an "All stations" screen.
- **Home and Waiters** show the till's copy at once, then the server's.
- **Amounts** show in the business's currency.
- **Popups and side sheets:**
  - readable in the dark theme;
  - Esc closes only the top one, and not while a field is using Esc (the admin page search too);
  - they take the focus and give it back when they close, also when a search box inside took it (`src/components/ui/modal-focus.ts`). A field that takes the focus as a popup opens keeps it, also in development mode;
  - the simple till's payment page and size page take the focus from the menu search behind them, so Esc, the arrows and Enter work there; the order confirmed page takes it on New order. They are named for screen readers, and the menu behind them is inert, so Tab, F2 or a scanner cannot reach it;
  - a code scanned while the size page waits for a size adds nothing: its Enter (or the late Enter of the scan that opened the page) is not taken as the cashier's, and the till says "Scan not added. Choose a size for this item first, then scan again." Before, the item went to the kitchen in the size picked by default and the scanned item was lost. A size page the cashier opened takes a quick Enter as usual: only one a scan opened waits out that scan's late Enter;
  - a popup that opens as another closes (the receipt after Pay) gives the focus back where the first one would have;
  - screen readers read their title.
- **Initials** on avatars skip emoji (Ali 😀 is A), from one shared helper on every screen.
- **Printer messages** fit the error:
  - the printer refused the job: check the printer itself;
  - the computer that prints did not answer: check it is on with the EasAlpha app open, and if it is, open the till from its usual web address. A browser sees a refused web address only as no answer, so the message names both.
- **Messages:** one pushed out of view by newer ones keeps its time and countdown.
