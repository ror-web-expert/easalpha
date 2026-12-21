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

In simple mode the Unpaid tile always **places** the order and keeps it open (Preparing · Unpaid; Take payment and Complete live on the Orders screen), a fresh order and items added to a running one alike. Classic mode is untouched when the switch is off.

### Changes asked for by the owner (22 Dec 2026)

These go past the screen designs, on the owner's instructions:

- **Unpaid after adding items.** An order placed "Unpaid, pay later", then reopened for more items and placed unpaid again, used to be completed and read Paid. Unpaid now always keeps the order open, and a completed order reads Paid only when its money is in (`statusBadge` in `simple-chrome.tsx`).
- **Home, Active orders.** Five rows in view; more scroll under a sticky header, with a scrollbar that always shows. A row opens that order on the Orders screen.
- **Home, Quick actions.** The first row holds the order states a cashier checks all day, each with its count: Preparing, Unpaid (with the amount due), Paid and Waiters. They open Orders on that state (`/pos/orders?show=preparing|unpaid|paid`) or the new Waiters page (`/pos/waiters`: each waiter's open orders, amount and completed orders; a tap opens their orders). The rules live in `src/lib/order-views.ts`, so a count on Home is always the number Orders lists. Reports and More (the admin panel) are gone from the till. Expenses is now **Shift & cash**: it is the till's only way to its shift (pay-outs, cash count, closing).
- **Orders, state filter.** Open, Preparing, Unpaid, Paid, All. Paid leaves out an order completed unpaid, and the waiter filter works on every state.
- **Waiter and customer popups.** They keep the navy-band look (`Dialog tone="navy"`): waiters as avatar cards with the chosen one marked; the customer as a profile card (orders, balance, last order) with Use this customer, Repeat last order and Receive payment.
- **Messages.** They sit top right, under the bar. An error stays 10 seconds with a countdown bar and a close button, and the pointer over a message holds it. A failed print says what to do in plain words (`explainPrintError` in `src/lib/print.ts`); on the desktop app it has an **Open Printers** button. The confirmation page says "Order slip not printed" when the slip failed.
- **Screens opened from Home.** Rider orders, QR orders, Marketing, Shift & cash and Needs attention carry the simple navy bar with their own name and a **Home** button (`PosShell` in simple mode), not the classic tab bar. The kitchen display, opened on a till, has a **Home** button too (a kitchen screen has none).
- **Reload.** The desktop app's Reload (0.6.2) reloads the page that is open. Older apps open `/setup` on Reload, and `/setup` brings the till back to the page it left (noted in session storage as the page unloads, `src/lib/till-entry.ts`). A launch, like a PIN, opens the simple till on Home.
