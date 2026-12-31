# EasAlpha: Architecture

State of the system on 29 Dec 2026. This file replaces the older technology, database, design system, offline, desktop, mobile, decisions and API reference documents. Every fact here was checked against the code. Where an old plan was never built, it is left out or marked as not built.

Contents:

1. What the system is
2. Apps and surfaces
3. Stack and versions
4. Repository layout
5. How a request flows
6. Tenancy and Row-Level Security
7. Auth, roles and permissions
8. Data model
9. API conventions and endpoint groups
10. Real-time updates
11. Offline behaviour and sync on the till
12. Printing
13. The desktop app
14. Background jobs
15. Integrations
16. Design system
17. Deploy, CI and tests
18. How to add an admin page or a report
19. Things that look built but are not

---

## 1. What the system is

EasAlpha is a cloud restaurant POS for many restaurants on one installation. One Rails API serves every screen. One Next.js app holds every screen: the public site, the admin panel, the till, the kitchen display, the rider app, the customer storefront and the super admin panel. An Electron shell wraps the till on a PC and adds direct receipt printing. A small Node service sends WhatsApp messages from a phone the owner links by QR code. All data lives in one PostgreSQL database.

```
 Browser or Electron shell
   public site, /admin, /pos, /kitchen, /token, /queue, /rider, /canteen, /store/<slug>, /super
        |  HTTPS, JSON, Bearer token            |  WebSocket /cable
        v                                       v
   Rails API (Puma)  /api/v1  ------------  Action Cable (Solid Cable)
        |                    \
        |                     Solid Queue worker (same code, "jobs" container)
        v                          |
   PostgreSQL 16                   +--> WhatsApp gateway (Node, Baileys) or Meta Cloud API
   business_id on every row        +--> tax authority adapter (FBR, provincial, or sandbox)
   Row-Level Security              +--> web push (VAPID), SMTP mail
```

---

## 2. Apps and surfaces

All of these are routes in `easalpha-web/src/app`.

| Surface | Route | Who uses it | Sign-in | Notes |
|---|---|---|---|---|
| Public site | `/`, `/features`, `/pricing`, `/guides`, many SEO pages | Visitors | None | Server-rendered. Signup at `/signup`, login at `/login`. |
| Admin panel | `/admin/...` | Owner, manager, accountant | Email or phone and password, or OTP | 178 pages under `src/app/(admin)/admin`. Online only. |
| Till (POS) | `/pos`, `/pos/home`, `/pos/orders`, `/pos/shift`, `/pos/attention` | Cashier, waiter, manager | Paired device, then a PIN | Works offline. Installable (PWA). Simple mode (`pos.simple_mode`) starts at `/pos/home`. |
| Kitchen display | `/kitchen` | Kitchen staff | POS session, device token or admin session | Live over Action Cable. |
| Token screen | `/token` | Customers at the counter | Same gate as the kitchen | Shows "order ready" with a sound. |
| Queue screen | `/queue` | Kitchen and counter | Same gate as the kitchen | List of orders in progress. |
| Rider app | `/rider`, `/rider/pair`, `/rider/pin` | Rider | Phone paired as a device of kind `rider`, then the rider's PIN | Installable. Status taps are kept in an outbox and sent when the signal returns. |
| Canteen kiosk | `/canteen`, `/canteen/serve` | Factory workers, counter staff | Same gate as the kitchen | Module `modules.canteen`. Fingerprint or manual lookup, meal claims, token slips. |
| Storefront | `/store/<slug>` | The restaurant's customers | None, phone at checkout | Menu, cart, order tracking. Installable per restaurant. |
| QR table ordering | `/q/<token>` | Guests at a table | None | Orders land in the same pending queue as storefront orders. |
| Public bill | `/bill/<token>` | Khata customers | Signed link | The bill is rebuilt from the ledger each time. |
| Set up this device | `/setup` | Owner or manager, once per machine | Admin login | Chooses what the machine is (till, tablet, kitchen, token screen, rider phone) and pairs it. |
| Super panel | `/super/...` | EasAlpha staff | Own login and own token | Businesses, support inbox, invoices, feature flags, platform settings, EasAlpha's own WhatsApp phone for login codes. |
| Desktop app | Electron, loads `/setup` | Till PCs | Same as the till | See section 13. |

There are no native mobile apps. The rider app, the waiter tablet and the customer app are installable web pages.

---

## 3. Stack and versions

| Part | Choice | Where the version is set |
|---|---|---|
| API | Ruby 3.3.4, Rails 8.1.4 (API mode), Puma 8 | `easalpha-api/.ruby-version`, `easalpha-api/Gemfile.lock` |
| Database | PostgreSQL 16 | `deploy/docker-compose.yml` |
| Jobs | Solid Queue 1.7 | `easalpha-api/config/recurring.yml` |
| WebSockets | Action Cable on Solid Cable (production), async (development) | `easalpha-api/config/cable.yml` |
| Auth | Own JWT login (`jwt` gem, HS256), `bcrypt` for passwords and PINs | `easalpha-api/app/services/auth` |
| Rate limits | `rack-attack` | `easalpha-api/config/initializers/rack_attack.rb` |
| Server PDFs | Prawn 2.5 (customer bills only) | `easalpha-api/app/services/customers/bill_pdf.rb` |
| Errors | Sentry on the API (`sentry-ruby`, `sentry-rails`) | `easalpha-api/config/initializers/sentry.rb` |
| Web app | Next.js 15.5 (App Router), React 19.1, TypeScript 5 | `easalpha-web/package.json` |
| Styling | Tailwind CSS 4, tokens as CSS variables | `easalpha-web/src/app/globals.css` |
| Data fetching | TanStack Query 5 | `easalpha-web/src/components/admin/crud.tsx` |
| Client state | Zustand 5 (persisted stores) | `easalpha-web/src/store` |
| Local database on the till | Dexie 4 (IndexedDB) | `easalpha-web/src/lib/db.ts` |
| Forms and validation | Zod 3 | |
| Charts | Recharts 3, wrapped | `easalpha-web/src/components/charts` |
| Browser PDFs | jsPDF 4 and jspdf-autotable 5 | `easalpha-web/src/lib/pdf.ts` |
| Icons | lucide-react | |
| Desktop | Electron 33, electron-builder 25, electron-updater 6.6 | `easalpha-desktop/package.json` (app version 0.7.0) |
| WhatsApp gateway | Node 20+, Express 4, Baileys 7 (release candidate) | `easalpha-whatsapp/package.json` |
| Package managers | pnpm 10 (web, desktop), npm (WhatsApp), Bundler (API) | |

Notes on the Gemfile:

- `pundit` is in the Gemfile but no policy classes exist. Permission checks are done in controllers with `require_permission!` (section 7).
- `solid_cache` is installed and configured in `config/cache.yml`, but production does not use it. The line in `config/environments/production.rb` is commented out after a failed deploy on 29 Oct 2026. Do not switch it on without preparing the cache database first.

---

## 4. Repository layout

```
easalpha/
  easalpha-api/          Rails API, jobs, channels
  easalpha-web/          Next.js app: every screen
  easalpha-desktop/      Electron shell for the till
  easalpha-whatsapp/     WhatsApp gateway (server.js starts it; gateway.js holds the sessions and routes)
  deploy/                Docker Compose files, Caddy configs, backup script
  scripts/               Dev scripts, screenshot and walk-through scripts
  docs/                  Documentation
  .github/workflows/     ci, images, deploy, desktop
```

### `easalpha-api`

| Path | Holds |
|---|---|
| `app/controllers/api/v1/` | One controller per resource group. All inherit `base_controller.rb`. `super/` holds the super admin controllers. |
| `app/controllers/api/errors.rb` | The error classes (`BadRequest`, `Unauthorized`, `Forbidden`, `NotFound`, `Conflict`, `Unprocessable`, `ReadOnly`). |
| `app/models/` | Active Record models. `concerns/tenanted.rb` and `concerns/audited.rb` are included by every business-owned model. |
| `app/models/permission.rb` | The permission registry. `permission_preset.rb` and `role_template.rb` sit beside it. |
| `app/services/` | Business logic by area: `orders`, `payments`, `stock`, `purchasing`, `finance`, `customers`, `payroll`, `canteen`, `reports`, `sync`, `tax`, `whatsapp`, `aggregators`, `billing`, `auth`, `tenancy`, `settings`. |
| `app/services/*_serializers.rb` | JSON shapes. Plain modules, no serializer gem. |
| `app/services/settings/registry.rb` | Every settings key, its type, default and label. |
| `app/jobs/` | Solid Queue jobs. |
| `app/channels/` | `orders_channel.rb`, `kitchen_channel.rb`, `tokens_channel.rb`. |
| `config/routes.rb` | All routes, under `/api/v1`. |
| `config/recurring.yml` | The job schedule. |
| `db/schema.rb`, `db/migrate/` | Schema. `db/queue_schema.rb`, `cable_schema.rb` and `cache_schema.rb` are the Solid schemas. |
| `lib/easalpha/rls.rb` | Row-Level Security policies and the `easalpha_app` database role. |
| `lib/easalpha/triggers.rb` | Database triggers that `schema.rb` cannot carry (insert-only ledgers). |
| `lib/tasks/` | `rls.rake` (`db:rls`), `demo.rake`, `finance.rake`, `audit.rake`, `orders_repair.rake`. |
| `bin/start` | Container start: `bin/start api` or `bin/start jobs`. |
| `spec/` | RSpec: `requests`, `models`, `services`, `jobs`, `channels`. |

### `easalpha-web/src`

| Path | Holds |
|---|---|
| `app/` | Routes. `(admin)/admin` is the admin panel. `pos`, `kitchen`, `token`, `queue`, `rider`, `canteen`, `store/[slug]`, `q/[token]`, `bill/[token]`, `setup`, `super` are the other apps. The rest are public pages. |
| `app/globals.css` | Theme tokens and the few global classes. |
| `components/ui/` | Shared primitives: button, input, badge, card, dialog, sheet, table, tabs, menu, pin pad, toast, misc. Import from `@/components/ui`. |
| `components/admin/` | Admin building blocks: `page.tsx`, `crud.tsx`, `report-shell.tsx`, `report-sections.tsx`, `settings-shell.tsx`, `settings-screen.tsx`, `sidebar.tsx`, `nav.ts`, plus feature components and `*-helpers.ts` files with their tests. |
| `components/pos/` | Till screens: `pos-root.tsx`, `shell.tsx`, `item-grid.tsx`, `order-panel.tsx`, `payment-dialog.tsx`, `split-bill.tsx`, `orders-list.tsx`, `simple-sell.tsx`, `sync-badge.tsx`. |
| `components/charts/` | `charts.tsx` (DonutChart, TrendChart, BarsChart, Breakdown) and the series palette. |
| `components/site/`, `store/`, `rider/`, `canteen/`, `kitchen/`, `super/`, `setup/`, `qr/` | Components for each surface. |
| `lib/api.ts` | The one fetch wrapper. Picks the token by route, refreshes it, raises `ApiError`. |
| `lib/db.ts`, `lib/sync.ts`, `lib/sync-sign.ts` | The till's local database and offline queue. |
| `lib/print.ts`, `lib/receipt-format.ts`, `lib/order-slip.ts`, `lib/z-report-rows.ts` | Printing. |
| `lib/pdf.ts`, `lib/csv.ts` | Report exports. |
| `lib/money.ts`, `lib/dates.ts`, `lib/units.ts` | The one formatter for money, dates and quantities. |
| `lib/pricing.ts`, `lib/pos-*.ts` | Till pricing, discounts, split bill, approval rules. |
| `lib/cable.ts` | Action Cable client. |
| `lib/types*.ts` | Hand-written TypeScript types for API answers. |
| `store/` | Zustand stores: `auth.ts` (admin session), `device.ts` (paired device and POS session), `cart.ts`, `catalog.ts`, `customers.ts`, `staff.ts`, `sync.ts`, `theme.ts`, `toast.ts`, `super.ts`. |
| `middleware.ts` | Sets `Cache-Control: private, no-store` on `/admin`, `/super`, `/pos`, `/login`. |
| `public/sw.js` | Service worker: app shell cache, menu photo cache, push notifications. |
| `public/manifest.json`, `manifest-rider.json` | PWA manifests for the till and the rider app. |

`easalpha-web/next.config.ts` holds the redirects from old admin paths, the security headers and the `/stats` rewrite to the analytics container. It must never import from `src/`.

---

## 5. How a request flows

Example: the admin opens the Expenses page.

1. The page is a client component. It calls `useList("expenses", "/expenses")` from `components/admin/crud.tsx`, which calls `api()` in `lib/api.ts`.
2. `api()` picks the token for the area. Routes under `/pos` use the POS session or device token from `store/device.ts`. Kitchen, token, queue and canteen screens use a POS session, else a device token, else the admin session. Everything else uses the admin session from `store/auth.ts`. It sends `Authorization: Bearer <token>` and, for the admin, `X-Branch-Id`.
3. If the access token has expired, `api()` refreshes it once and retries. Tabs share the new pair through the storage event.
4. `Rack::Attack` applies the rate limits. CORS allows only `CORS_ORIGINS`.
5. `Api::V1::BaseController#tenant_scope` (an `around_action`) decodes the token, loads the membership, user, business, device and branch, and runs the action inside `Tenancy::Context.with(business, ...)`.
6. `Tenancy::Context.with` sets `Current.business` and the PostgreSQL session variable `app.current_business_id`.
7. The controller's `before_action` guards run: `authenticate!`, `require_permission!(...)`, sometimes `require_module!`, `read_only_guard!`, `day_lock_guard!`.
8. The action reads or writes through models. Each `Tenanted` model adds `WHERE business_id = ...` by default scope. PostgreSQL applies the Row-Level Security policy as a second check.
9. Writes on tenanted models record an `audit_logs` row through the `Audited` concern. Money and stock changes also write ledger rows and a journal voucher.
10. The action renders JSON through a serializer module. Order changes are broadcast on Action Cable (`Realtime.order_changed`).
11. On the client, TanStack Query caches the answer. A mutation hook (`useSave`, `useRemove`, `useAction`) invalidates the listed query keys and shows a toast.

Environment variables the browser needs are baked in at build time: `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_CABLE_URL`.

---

## 6. Tenancy and Row-Level Security

The tenant is a **business**. A business has one or more **branches**. Every business-owned table has `business_id uuid not null`. Branch-level tables also have `branch_id`.

There are two walls.

**Wall 1: application scoping.** `app/models/concerns/tenanted.rb`:

- Adds a default scope `where(business_id: Current.business_id)`.
- Raises `Tenanted::NoTenantError` if a tenanted model is queried with no business and outside an `unscoped` block.
- Fills `business_id` on create and refuses a row whose `business_id` differs from the current business.

The current business always comes from the token, never from a URL or a form field.

**Wall 2: Row-Level Security.** `lib/easalpha/rls.rb`:

- `EasAlpha::Rls.apply!(tables)` enables and forces RLS on a table and creates the policy `tenant_isolation`. The policy passes when `business_id` equals `app.current_business_id`, or when `app.rls_bypass` is `on`.
- `Tenancy::Context.with` sets `app.current_business_id` for the block and restores the outer state after.
- `Tenancy::Context.unscoped { }` sets the bypass flag. It is used for logins that look up memberships, the super admin, jobs and seeds.
- `whatsapp_templates` has a second, read-only policy so every business can read the shared rows that have no business.
- A background job starts with no business set, so under the policies it sees no rows of any table with `business_id`. A job that reads such rows opens `Tenancy::Context.unscoped`, finds the business and continues inside `Tenancy::Context.with(business)` (`WhatsappDeliveryJob`). `CampaignSendJob` and `PreorderDueJob` do the same through `ApplicationJob#within_business`: the first reads its campaign unscoped and sends inside the campaign's business, the second reads unscoped which businesses have a pre-order due and then works inside each. Their specs run them as the app role (`spec/requests/api/v1/campaign_sending_spec.rb`, `spec/jobs/preorder_due_job_spec.rb`). A row that belongs to no business (a login code in `whatsapp_messages`) is written through `EasAlpha::Rls.as_platform`.
- A mail is built in the job worker, with no business set. So a mailer takes plain values, never a tenanted record: `AccountMailer.invitation` gets the email, the names and the link, which `StaffInvitation#deliver!` reads while the business is set.
- Active Record's `unscoped` drops the default scope but not the policy. A read across businesses made while one business is signed in goes through `EasAlpha::Rls.as_platform`: `Membership.all_for_user` reads a person's memberships, roles and businesses this way for the list of businesses and `POST /auth/switch`.
- The specs apply the policies to the same tables as `db:rls`. They run as the database owner, which ignores policies, so a spec that must see what a job worker sees wraps its code in `as_app_role` (`spec/support/rls_helpers.rb`).
- `bin/rails db:rls` re-applies the policies to every table that has `business_id`, except `audit_logs` and `feature_flags`. `bin/start api` runs it at every start.
- A new table gets its policy in the migration: `EasAlpha::Rls.apply!(%w[my_table])`.

RLS only binds when the API connects as the `easalpha_app` role. A superuser ignores policies. `bin/start` switches to that role when `EASALPHA_APP_DB_PASSWORD` is set. If it is not set in production, the start prints a warning and `GET /api/v1/health` answers `"rls": false`.

Other rules:

- Primary keys are UUIDs, so ids in URLs cannot be guessed.
- A member may be limited to some branches (the branch limit, below).
- Tests run unscoped by default. A spec can switch strict mode on with `Tenancy::Context.default_allow_unscoped = false`.
- Jobs must wrap their work in `Tenancy::Context.with(business)` per business.

Platform tables have no `business_id` and no RLS: `plans`, `platform_settings`, `super_admins`, `users`, and the Solid Queue and Active Storage tables.

**The branch limit.** A member works at all branches or at a list of them (`Membership#branch_allowed?`). The limit is checked in two places, with two codes.

| Check | Where | Answer |
|---|---|---|
| The branch the request works at | `resolve_branch` in the base controller. The branch comes from `X-Branch-Id`, else the token, else the device. An admin session that names no branch and whose token branch is not the member's moves to `Membership#home_branch` (the main branch, or the member's first open branch). A till never moves | `branch.not_allowed` (403) with `details.branch_id`, the branch refused |
| An order or a purchasing record of another branch, opened by id | `OrderBranchGuard`, `PurchasingBranchGuard`, the kitchen controller and `Sync::Push` | `branch.not_allowed` (403) with no `details` |
| Another record of another branch, opened by id: stock sections and documents, payment accounts and expenses, report schedules | `StockBranchGuard`, `CashBranchGuard`, and the stock document, stock section, payment account and report schedule controllers | `branch.record_not_allowed` (403) |

What the admin does with each (`easalpha-web/src/lib/api.ts`): on `branch.not_allowed` it lets go of the branch picked in the top bar only when `details.branch_id` is the branch the request sent. It then asks again only for a read. A refused write is not sent again; the message says "You are now at <branch>: check and save again." A `branch.not_allowed` without `details`, and every `branch.record_not_allowed`, is shown as an ordinary refusal and moves nobody.

---

## 7. Auth, roles and permissions

### Tokens

All tokens are JWTs signed with HS256 and the Rails `secret_key_base` (`app/services/auth/token_service.rb`).

| Token (`typ`) | Lifetime | Carries | Used by |
|---|---|---|---|
| `access` | 15 minutes | user, membership, business, branch, device, app, the granted permission codes | Admin, till after PIN, rider app |
| `device` | 365 days | device, business, branch | A paired machine before anyone enters a PIN |
| `super` | 8 hours | super admin id | `/super` |
| support (an `access` token with `sup`) | Until the support session ends | The owner's membership, marked as support | EasAlpha staff inside a business: opened at once from the owner panel (4 hours), or a request its owner approved (1 hour) |

Refresh tokens are rows in `refresh_tokens`, valid 30 days by default. A refresh token is spent when used and a new pair is issued.

The access token carries the permission codes. So a permission change applies at the next refresh or sign-in, within 15 minutes.

### Ways to sign in

| Flow | Endpoint | Notes |
|---|---|---|
| Signup | `POST /auth/signup` | Creates the business, the owner and the role templates. |
| Password login | `POST /auth/login` | Email or phone. |
| OTP | `POST /auth/otp/request`, `/auth/otp/verify` | A one-time code to the phone (`otp_codes`). Email codes use `email_codes`. The code goes out only through EasAlpha's own sender (section 15); in production, with no such sender, the request answers 409 `otp.unavailable`. |
| Switch business | `POST /auth/switch` | A user can be a member of several businesses. |
| Pair a device | `POST /devices/pair` (six-digit code) or `POST /devices/register` (a signed-in manager on `/setup`) | Returns the device token. |
| PIN login on a device | `POST /devices/pin_login` | Four-digit PIN. Five wrong tries lock that device for 15 minutes. `Auth::PinThrottle` also keeps a slow count (20 wrong PINs in an hour lock for 15 minutes, and a right PIN does not clear it) and counts the PINs a member who is not an owner tries to set (30 in an hour, `pin.set_locked`, 429). A manager approval and an attendance PIN are counted per member. The counters live in `Rails.cache`. |
| Staff invitation | `/invitations/...` | A person proves their phone or email before being linked. |
| Super admin | `POST /super/login` | Separate table `super_admins`. |

### Roles and permissions

- A **user** is a person. A **membership** links a user to a business with a role, a PIN and a status.
- A **role** belongs to a business. Seven role templates are seeded per business (`app/models/role_template.rb`): Owner, Manager, Cashier, Waiter, Kitchen, Rider, Accountant. The Owner role always holds every permission and cannot be edited.
- A membership is in role mode until its grants are edited. Then it is in custom mode and `user_permissions` is the whole truth (`Membership#granted_codes`).
- Three presets fill the per-user editor: Cashier, Supervisor, Manager (`app/models/permission_preset.rb`). A preset is a shortcut, not a role.

The registry in `app/models/permission.rb` is the only source of valid codes. It holds two families:

| Family | Form | Example | Role |
|---|---|---|---|
| EasAlpha codes | dotted | `orders.void`, `stock.actions`, `finance.view`, `app.admin` | What most controllers check. |
| SPEC codes | UPPER_SNAKE | `REOPEN_ORDER`, `PO_CREATE`, `PAYROLL` | Shown in the permission editor by module. Each implies a set of EasAlpha codes. |

`Permission.expand` turns granted codes into the effective set, including implied codes. A few SPEC codes are never implied in reverse and must be granted directly (for example `REOPEN_ORDER`, `DELETE_ORDER_ITEM`, `PLACE_UNPAID_DIRECT`).

Each SPEC code has a surface: `software` (the till on a non-tablet device), `app` (a device paired as a tablet) or `both`. Admin requests ignore the surface.

### Guards in controllers

All in `app/controllers/api/v1/base_controller.rb`:

| Guard | Does |
|---|---|
| `authenticate!` | Needs an active membership. |
| `authenticate_device!` | Needs a paired device. |
| `authenticate_super!` | Needs a super admin token. |
| `require_permission!(*codes)` | Passes if the member holds any one of the codes. Else `permission.denied` (403). |
| `require_app!(app)` | Needs `app.<name>`. |
| `require_module!(name)` | The owner must have switched the module on, else `module.disabled` (403). |
| `require_approval!(permission)` | Passes if the member holds the permission, or if a manager's PIN is sent as `approver_pin` with the code listed in `approval_codes`. Else `approval.required` (403) naming the codes. |
| `read_only_default!` | Runs for every controller. When the business is read-only (the subscription lapsed) every request that is not a GET or HEAD is refused, unless the controller and action are named in `READ_ONLY_OPEN`. That list keeps open: `auth`, `me`, `invitations`, `billing`, `push` and `support_sessions` whole; reading and clearing notifications; pairing a device, PIN login, heartbeat and removing a device; deactivating a member, ending a session and cancelling an invitation; unlinking WhatsApp; a reprint; a tax invoice retry; and the POSTs that only read. A new write endpoint is closed without anyone remembering it. |
| `read_only_guard!` | The same refusal as one line in a controller. Older controllers still call it; it runs beside the default. |
| `refuse_support!` | Refuses sign-in, staff, device and billing changes from a support session. |
| `guard_escalation!(codes)` | Nobody grants a permission they do not hold. Restriction codes are not access and are not counted. Else `permission.escalation` (403). |
| `guard_member!(member)` | Nobody changes a member who holds more than they do: role, permissions, branches, PIN, sessions, active or not. Only an owner changes an owner. Everyone may change themselves. Else `staff.higher_access` (403). |
| `day_lock_guard!(day)` | Refuses changes to a locked business day. |
| Record-level branch guards | The concerns `OrderBranchGuard`, `PurchasingBranchGuard`, `StockBranchGuard` and `CashBranchGuard` refuse a record of a branch the member does not work at (section 6, the branch limit). A controller that loads a branch-owned record by id includes the one for its records. |

Two rules that sit in single controllers:

- Stock documents take their permission from the document's kind (`permission_for_kind!` in `stock_documents_controller.rb`): waste needs `stock.actions` or `stock.waste`; a count needs `stock.actions` or `stock.count`, or an open counting session for a till user; every other kind needs `stock.view`, `stock.actions` or `PURCHASE_ORDERS` to draft and submit, and `stock.actions` to post. A create that posts in the same request is a posting. For a saved document the kind is read from the document the address names, never from a field of the request. The kinds in `NOT_BY_HAND` (`po_receipt`, `supplier_return`, `production`) are written only by Purchasing and Production; by hand they answer `stock.kind_not_manual` (409).
- Notifications are read by audience (`Notification.visible_to`). The kinds in `Notification::MONEY_KINDS` (`daily_summary`, `scheduled_report`, `cash_short`, `big_void`, `rider_short`, `offline_price_lower`) are listed only for members who hold one of `Push::Notifier::MANAGER_CODES` (`settings.manage`, `reports.view_all`, `staff.manage`, `finance.view`). A notification addressed to one user is always that user's. Every other kind is shown to everyone.
- The queue of online and QR orders (`qr_orders_controller.rb`) and `OrdersChannel` ask for `orders.create` alone. Their answers carry guests' phone numbers and addresses, so `kitchen.view` does not open them. The kitchen display's own answer (`KitchenController#orders`) leaves the customer's name and phone out, and leaves out the lines of a guest round that waits for the cashier (`Qr::Ordering.waiting_round`, while the order's `qr_status` is `pending`); every other line that is not cancelled is listed.

Modules the owner switches on (settings keys): `modules.customer_accounts`, `modules.payroll`, `modules.canteen`.

### Rate limits

`config/initializers/rack_attack.rb` throttles auth by IP and by email, OTP by phone, pairing by IP, public endpoints by IP, QR endpoints by table, and the whole API at 600 requests a minute per IP. The OTP limit is 5 requests in 10 minutes per phone, counted on the normalised number, so every spelling of one number shares one count.

---

## 8. Data model

`db/schema.rb` defines about 150 application tables (170 with the Solid Queue and Active Storage tables). This section names the main tables by group and how they relate. Read `db/schema.rb` for columns.

### Conventions

| Topic | Rule |
|---|---|
| Keys | `uuid` primary keys. Records made on a till get their id on the device. |
| Money | `bigint` in the smallest unit. Column names end in `_minor`. Never floats. The currency is on the business. |
| Quantities | `numeric(20,9)` in the item's base unit. Convert only at the edges. |
| Time | Stored in UTC. Shown in the branch time zone. |
| Business day | Each branch has a start and end time (default 06:01 to 02:01). Orders, shifts and ledger rows store `business_day`. An order at 01:30 belongs to the previous day. Use `branch.business_day_for(time)` and `today` in controllers, never `Date.current`. |
| Deleting | Nothing financial is deleted. Void, refund or reverse. Menu items, staff, customers and suppliers are archived with `archived_at`. |
| Snapshots | Order items keep the name, price, tax and recipe cost at the time of sale. A line also keeps the product's own discount in two columns, `order_items.product_discount_type` and `product_discount_value`, set when the line is created (`OrderItem#keep_product_discount`). `Orders::Pricing` reads the line's copy, so a discount changed on the product later does not move a bill. A line from before the columns existed has none and reads the product's. Only a change of order type prices the lines again and takes the product's discount of that day. |
| Insert-only ledgers | Triggers in `lib/easalpha/triggers.rb` block update and delete on `stock_ledger_entries`, `customer_adjustments` and `audit_logs`. A correction is a new reversing row. |
| Audit | The `Audited` concern writes `audit_logs` for create, update and delete on tenanted models, except caches, tokens and similar noise. Controllers add rows with `audit!` for actions such as voids and approvals. |
| Document numbers | `document_counters` gives per-business numbers such as `GRN-000023`. |
| Settings | Table `settings`: one row per branch and key, typed, with a version the till compares. Keys and defaults are in `app/services/settings/registry.rb`. Some older values still live in `businesses.settings` (jsonb), for example the Foodpanda settings. |

### Groups

| Group | Main tables | How they relate |
|---|---|---|
| Platform | `businesses`, `branches`, `users`, `memberships`, `roles`, `role_permissions`, `user_permissions`, `devices`, `refresh_tokens`, `otp_codes`, `email_codes`, `staff_invitations`, `plans`, `subscriptions`, `invoices`, `payments_received`, `feature_flags`, `platform_settings`, `super_admins`, `support_sessions`, `support_requests`, `settings`, `setup_checklist_items` | A business has branches, memberships, roles and devices. A membership joins a user to a business with one role. A device belongs to one branch. |
| Menu | `menus`, `categories`, `products`, `product_variants`, `product_prices`, `product_barcodes`, `modifier_groups`, `modifiers`, `product_modifier_groups`, `deals`, `deal_items`, `promotions`, `quick_add_items`, `stations`, `selling_areas`, `units` | Menu, then category, then product, then variants. Products link to modifier groups. A product or category routes to a kitchen station. Prices can differ by order type and branch. |
| Dine-in | `floors`, `dining_tables`, `reservations`, `table_requests` | A table belongs to a floor and a branch and carries a QR token. |
| Orders | `orders`, `order_items`, `order_item_modifiers`, `order_status_events`, `order_events`, `discounts_applied`, `payments`, `refunds`, `voids`, `order_serials`, `kitchen_tickets`, `receipt_events`, `reviews` | An order has items, payments and a story (`order_events`). `order_serials` gives the short daily number per branch. |
| Delivery | `riders`, `deliveries`, `delivery_status_events`, `delivery_zones`, `rider_cash_movements`, `rider_settlements` | A delivery order has one delivery row and one rider. Rider cash is a small ledger. |
| Money | `shifts`, `cash_movements`, `day_closes`, `day_end_settlements`, `payment_methods`, `payment_accounts`, `account_entries`, `tax_rates`, `tax_invoices`, `expenses`, `expense_categories`, `overheads`, `commission_rules` | A payment belongs to an order and a shift and lands in a payment account. Every movement on an account is an `account_entries` row. |
| Double entry | `gl_accounts`, `journal_entries`, `journal_lines`, `fixed_assets` | Built beside the operational ledgers. Each payment-account entry, goods receipt, supplier payment and stock movement posts one balanced voucher through `Finance::Journal`. |
| Stock | `stock_items`, `stock_sections`, `stock_levels`, `stock_documents`, `stock_document_lines`, `stock_ledger_entries`, `unit_conversions`, `recipes`, `recipe_lines`, `production_batches`, `packaging_rules`, `order_type_consumables`, `inventory_settings`, `deduction_audits`, `safety_net_runs` | Every quantity change is a `stock_ledger_entries` row. `stock_levels` is a cache of the ledger per section and item. Documents (receive, transfer, waste, count and others) post ledger rows. Recipes link a product or variant to stock items. |
| Purchasing | `suppliers`, `purchasers`, `purchase_orders`, `purchase_order_lines`, `goods_receipts`, `goods_receipt_lines`, `purchase_returns`, `purchase_return_lines`, `supplier_payments`, `supplier_adjustments`, `supplier_price_history` | A purchase order has receipts. A receipt posts a stock document and raises the supplier balance. |
| Customers | `customers`, `customer_groups`, `customer_addresses`, `customer_payments`, `customer_adjustments`, `bill_runs`, `loyalty_transactions`, `loyalty_redemption_options`, `regular_discount_tiers`, `voucher_batches`, `vouchers`, `voucher_attempts`, `membership_card_types`, `membership_cards`, `campaigns` | Khata is the customer's account: orders on account raise the balance, `customer_payments` lower it, `customer_adjustments` correct it. |
| People | `employees`, `departments`, `salary_components`, `employee_salary_components`, `attendances`, `attendance_scans`, `attendance_rules`, `leave_requests`, `holidays`, `payroll_runs`, `payslips`, `advances`, `wage_payments` | An employee may link to a user. A payroll run has one payslip per employee and stores the settings it used. |
| Canteen | `meal_sessions`, `meal_plans`, `meal_plan_items`, `meal_claims` | A session (breakfast, lunch) has a daily plan. A worker's claim goes on their customer account. |
| Online | `website_configs`, `aggregator_events` | One website config per business. Aggregator events make webhook ingestion idempotent. |
| System | `audit_logs`, `notifications`, `push_subscriptions`, `vapid_keypairs`, `whatsapp_templates`, `whatsapp_messages`, `import_jobs`, `sync_batches`, `sync_rejections`, `report_schedules`, `ai_insights`, `checklist_templates`, `checklist_runs` | |

### Order life cycle

Values from `app/models/order.rb`:

| Field | Values |
|---|---|
| `order_type` | `dine_in`, `takeaway`, `delivery`, `walk_in` |
| `source` | `till`, `qr`, `online`, `app`, `phone`, `foodpanda`, `kiosk` |
| `status` | `draft`, `held`, `placed`, `preparing`, `ready`, `served`, `dispatched`, `paid`, `closed`, `voided`, `refunded` |
| Open statuses | `draft`, `held`, `placed`, `preparing`, `ready`, `served`, `dispatched` |

Status changes go through `app/services/orders/transitions.rb`. Pricing is in `orders/pricing.rb` and rounding in `orders/rounding.rb`. The order story is built by `orders/story.rb`.

Stock is deducted once, when the order is completed (`app/services/stock/deduction.rb`). A unique index on live sale and packaging rows stops a second deduction. `StockSafetyNetJob` runs every 10 minutes and deducts any completed order whose stock never moved. It leaves alone the orders sold while "Deduct stock on sale" was off (`Stock::SafetyNet::SOLD_SWITCHED_OFF`); Retry on Deduction Health still deducts one such order on purpose. A void or full refund returns the stock or records waste, by setting. An order voided after it was cooked, before it took any stock, writes what its recipes use as waste (`Stock::VoidWaste`); lines that never reached the kitchen are not counted.

The discount limit is settled at payment as well as when a discount is added: `Orders::DiscountLimit.settle!` runs in `Payments::Processor` and in `Transitions.close!` (`FLOWS.md` 2.7).

**Guest orders.** `Storefront::Ordering.place!` and `Qr::Ordering.place!` (a table's first order and every later round) pass the guest's lines to `Orders::GuestMenu.check!` before `Orders::Builder` builds anything. The till does not call it. A product or deal the business does not have is left to the builder, which answers not found. The check refuses with 422:

| Code | When |
|---|---|
| `product.not_online` | A product whose own, category's or menu's `show_online` is off, or whose category or menu is archived; a deal whose `show_online` is off |
| `product.not_now` | Only with `hours: true`: a product whose menu is not `available_at?` the current time. `Qr::Ordering.place!` passes `hours: true` when the branch's cashier accept is off, because the order then goes to the kitchen with no cashier in between. The storefront does not pass it (`PLAN.md` D41) |
| `product.size_required` | A line that names a variant which is not one of the product's own, or names none for a product whose base price is 0 (a dish priced only by its sizes). A product with variants and a base price of its own is still taken with no variant, at the base price (decision D49) |

The two guest menus list the same things: `StorefrontController#show` and `Qr::Ordering.menu` take the menus that are shown online and available now, their categories, and the `Product.live` products of those categories; the QR menu lists only deals with `show_online` on. The storefront answer carries, for every product and variant, `prices: { delivery, takeaway }` from `Product#price_for` at the branch, the call the order is charged by (`price_minor` stays the base price), and its reviews leave out the source `qr`, which is private feedback.

A round's note (`Qr::Ordering.add_round!`) is written onto the round's new lines, and an order that had no `qr_guest_token` gets one, so a guest whose round went onto a waiter's order can follow it. `POST /tables/:id/merge` sends the absorbed order's unsent lines to the kitchen through `Orders::Transitions.after_edit!` when the order that takes them was already sent; a guest round on the absorbed order that waits for the cashier is not sent.

**The Orders list and its export.** `Orders::ListFilters` holds the filters of the Orders screen: `apply` (status, payment status and method, order type, source, rider, table, waiter) and `search` (the search box; a receipt number lifts the date range). `OrdersController#index` and `ExportsController#csv_orders` both call it, so the export holds the rows the list shows. A new filter goes there, not into either controller.

**Ledger checks.** `Finance::Ledger.internal_methods` is the one definition of the payment methods that move no money besides khata (marked internal, and not of the khata kind: the canteen's company subsidy, the payroll salary deduction). `Finance::Ledger.integrity`, `Finance::Ledger.reconciliation` and `Finance::AccountLedger.pos_paid_orders` leave their payments and refunds out as they leave out khata, because neither has a row in a payment account.

---

## 9. API conventions and endpoint groups

### Conventions

| Topic | Rule |
|---|---|
| Base path | `/api/v1`. About 780 routes in `config/routes.rb`. Run `bin/rails routes` for the list. |
| Format | JSON, snake_case. Money as integers in minor units. Stock quantities as decimal strings in base units. Times in ISO 8601 UTC. |
| Auth | `Authorization: Bearer <token>`. `X-Branch-Id` picks the branch for an admin session. |
| Errors | `{"error": {"code": "orders.already_paid", "message": "...", "details": {}}}` with status 400, 401, 403, 404, 409, 422 or 429. Raise `Api::Errors::*` from anywhere. |
| Validation errors | `validation_failed` (422) with the model's errors in `details`. |
| Duplicate id | `conflict` (409). Tills create records with their own UUID, so a repeat is safe. |
| Pagination | Cursor based: `?cursor=&limit=` (default 50, max 200). Answers are `{data, next_cursor}`. Use `paginate(scope)` and `render_page`. |
| Date ranges | `?from=YYYY-MM-DD&to=YYYY-MM-DD`. The `range` helper defaults to the current business month. |
| Language | Error messages come back in Urdu when the client sends `Accept-Language: ur` or `X-Locale: ur`. |
| Request id | Every answer carries `X-Request-Id`. |
| Health | `GET /api/v1/health` reports the database and whether RLS binds. |
| Exports | Reports are JSON. CSV and PDF are built in the browser. `lib/csv.ts` writes a text cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return with a leading apostrophe, as the server's exports do. The API serves CSV for the kinds of `GET /exports/:kind.csv` (`ExportsController::KINDS`: orders, order items, payments, menu, customers, staff, audit logs, stock and purchasing lists) and PDF only for customer bills. The orders file is written by business day and serial and carries `tax_in_prices`, `delivery_charge`, `tip`, `rounding`, `refunded` and `staff_meal`, so it adds up to the reports (`FLOWS.md` 12.3). It takes the filters and the search of the Orders screen through `Orders::ListFilters` (section 8); with none sent it is every order of the range. |
| Uploads | `POST /uploads`, `GET /uploads/:id`. Active Storage on local disk (the `storage` volume). |

### Endpoint groups

| Group | Path prefixes | Covers |
|---|---|---|
| Identity | `auth`, `me`, `invitations`, `business`, `branches`, `staff`, `roles`, `devices`, `settings`, `onboarding`, `setup_checklist` | Login, profile, staff, roles and grants, pairing, the settings store. |
| Catalog | `menus`, `categories`, `products`, `modifier_groups`, `deals`, `promotions`, `quick_add_items`, `stations`, `selling_areas`, `units`, `unit_conversions`, `tax_rates`, `menu`, `catalog`, `uploads` | Menu editing, import and export, and the one `catalog` call the till loads. |
| Orders and till | `orders`, `payments`, `shifts`, `day_close`, `day_end_settlements`, `tables`, `reservations`, `kitchen`, `qr_orders`, `sync` | Order actions (send, hold, pay, void, refund, reopen, split), shifts, tables, the kitchen queue, pending online orders, sync. |
| Delivery | `riders`, `deliveries`, `delivery_zones`, `rider` | Assignment, status, rider cash and the rider app's own calls. |
| Inventory | `stock_items`, `stock_sections`, `stock_documents`, `stock`, `recipes`, `production_batches`, `packaging_rules`, `inventory_settings`, `inventory_reports` | Items, documents, ledger, recipes, demand, deduction health. |
| Purchasing | `suppliers`, `supplier_ledger`, `supplier_payments`, `purchasers`, `purchase_orders`, `goods_receipts`, `purchase_returns`, `purchasing` | Purchase orders, receipts, returns, supplier ledger and price history. |
| Customers | `customers`, `customer_groups`, `customer_payments`, `customer_adjustments`, `customer_bills`, `bill_runs`, `loyalty`, `regular_discount_tiers`, `voucher_batches`, `vouchers`, `membership_cards`, `membership_card_types`, `reviews`, `feedback`, `campaigns` | Khata, bills, loyalty, vouchers, marketing. |
| Finance | `finance`, `payment_accounts`, `payment_methods`, `expenses`, `overheads`, `commission_rules`, `tax_invoices`, `integrations` | Accounts, transfers, chart of accounts, journal, statements, fixed assets, Foodpanda settings. |
| People | `employees`, `attendance`, `payroll`, `wages`, `canteen` | Employees, scans, rules, payroll runs, wages, the canteen module. |
| Reports | `reports`, `report_schedules`, `exports`, `audit_logs` | The sales reports, `reports/arfapos/:report` for the report catalogue, dashboards, scheduled reports. |
| Messaging | `whatsapp`, `notifications`, `push` | Link a phone, templates, send logs, in-app notifications, push subscriptions. |
| Account | `billing`, `support_requests`, `support_sessions`, `platform`, `website_config` | Plan and invoices, help box, support access, website builder. |
| Public | `public`, `qr`, `webhooks` | Storefront, QR ordering, public bills and feedback, webhooks for WhatsApp, Foodpanda and Paddle. No login. Stricter rate limits. |
| Super | `super` | EasAlpha's own panel. |

---

## 10. Real-time updates

Action Cable is mounted at `/cable`. The client is `easalpha-web/src/lib/cable.ts`.

| Channel | Stream | Message | Listeners |
|---|---|---|---|
| `OrdersChannel` | `orders:<business>:<branch>` | The changed order's summary | Till, admin orders |
| `KitchenChannel` | `kitchen:<business>:<branch>` | A refresh signal | Kitchen display, queue |
| `TokensChannel` | `tokens:<business>:<branch>` | Order ready, with its serial | Token screen |

The connection takes the same JWT as the API (`?token=` or the header). Channels check the subscriber's rights again when they subscribe and every minute after, so a removed device loses its socket. Broadcasts are sent from `app/services/realtime.rb`. A failed broadcast is logged and never fails the request.

In production the messages pass through the table `solid_cable_messages` in the cable database (`config/cable.yml`). A new server gets the table from `db/cable_schema.rb`, an existing one from the migration in `db/cable_migrate`; `bin/start` runs both paths through `db:prepare` and then grants the table to the app role. Every screen that listens also asks again on a timer (the kitchen display and token screen every 5 seconds, the till every 10), so a broken socket shows as slower updates, not as missing ones.

Browser push uses Web Push with VAPID keys (`app/services/push/notifier.rb`, `PushDeliveryJob`, table `push_subscriptions`). The service worker shows the notification. The desktop app has no push service, so its Push switch is not shown.

The page a notification opens is worked out when it is read, by `Notification#admin_path`. The feed (`Serializers.notification`, field `link`) and the push (`Push::Notifier.from_notification`) both carry that path. The stored `link` stays as its source wrote it, because the stock alerts find their earlier rows by it, so rows stored earlier open the right page too. `Notification::ADMIN_PAGES` maps the stored links that are no admin page:

| Stored link | Opens |
|---|---|
| `/settings/support` | `/admin/support` |
| `/settings/billing` | `/admin/settings/plan` |
| `/tables/<id>` | `/admin/orders/qr` |
| `/riders/<id>` | `/admin/riders/manage/<id>` |
| `/money/shifts/<id>` | `/admin/finance/shifts/<id>` |
| `/orders/<id>` | `/admin/orders/qr` for the kinds `qr_order` and `online_order`, else `/admin/orders?order=<id>`, which the Orders page reads to open that order's panel |

A link that already starts with `/admin` is kept, and any other gets `/admin` in front. A new notification either stores a link that is a real admin path after `/admin`, or gets a row in `ADMIN_PAGES`.

---

## 11. Offline behaviour and sync on the till

Principle: the till never stops. Every action is saved on the device first and sent to the server when it can be.

### What is stored on the device

| Store | Where | Holds |
|---|---|---|
| App shell | Service worker cache (`public/sw.js`) | The pages `/pos`, `/pos/home`, `/pos/pin`, `/pos/orders`, `/pos/shift`, `/pos/attention`, `/kitchen`, `/token`, `/rider`. Also the newest 800 menu photos. |
| Local database | IndexedDB through Dexie (`lib/db.ts`) | Tables `kv`, `orders`, `queue`, `attention`, `customers`. |
| Catalog, staff, settings | Zustand stores, persisted | Menu, prices, tax, staff with PIN checks, tables, settings. Loaded from `GET /sync/changes`. |
| Device and session | `store/device.ts` | The device token and the signed-in member's session. |
| Backup file (desktop app 0.7.0 and later) | `backup/` in the Electron user-data folder (`easalpha-desktop/src/backup.ts`) | A second copy of every queued record until the server has it, and the orders of each closed shift. Kept 7 days. |

### The backup file

The queue is in the browser's storage. That survives closing the app and the computer, but not "Clear browsing data", a broken profile or a re-install. On the desktop app the till also writes to the computer's disk (`lib/till-backup.ts` through `window.easalphaDesktop`):

1. Every record put in the queue, or changed while it waits, is appended to `backup/queue-<date>.jsonl` and flushed to the disk before the sale is shown as saved. The line carries the business id and a copy number (`backup_v`).
2. When the server accepts the record (or answers duplicate), or a manager dismisses it on the Attention page, a `done` line naming that copy is appended. A copy made later (the order was changed while it was being sent) stays waiting.
3. When the till starts, `restoreFromBackup` asks the file for the records of this business that are still waiting. One that is neither in the queue nor on the Attention page goes back into the queue and is sent. The server takes a record it already has as a duplicate, so a record sent twice changes nothing. A till paired to another business gets nothing.
4. When a shift is closed, with or without internet, the till's copies of the shift's orders are written to `backup/shift-<date>-<time>-<id>.json` and a `.csv` for a spreadsheet, with the Z report when the server gave one and the list of records not yet on the server.
5. Files older than 7 days are deleted at start and every 6 hours. A record still waiting in an old file is first written into today's file, so it is never deleted. In the files of earlier days a sent record loses the key that signed it.

A till in a plain browser, or on an older desktop app, has no backup file and sells as before. Every till asks the browser to keep its storage (`navigator.storage.persist()`), so it is not deleted when the disk runs low.

### The queue

`lib/sync.ts` holds the loop.

1. An action (order, order update, payment, void, shift open, shift close, cash movement, meal claim, customer payment) is written to `orders` and to `queue` at once. The screen does not wait. A refund is made online only; the server still accepts a queued `refund` record.
2. The loop sends queued records to `POST /sync/push` in the order they were made, with backoff on failure. Nothing made after a record that is still waiting is sent before it (`planBatch`), unless the server has refused that record `STUCK_AFTER` (5) times. An order goes before its update, and both before a payment or void of that order.
3. Each record carries its own UUID. The server answers per record: `accepted`, `duplicate` or `rejected` with a code. Accepted and duplicate records leave the queue.
4. A rejected record moves to the Needs attention list (`/pos/attention`, table `attention`; on the server `sync_rejections`). It is never dropped silently. A manager resolves it.
5. After a push the till pulls `GET /sync/changes` for menu, staff, tables and settings changed in the admin. A change to a product's sizes, order-type prices or modifier groups, to a group's extras or to a deal's items touches the parent row, so the feed carries it. Each till also reads the whole catalogue once (`CATALOG_WHOLE` in `lib/sync.ts`); raising that number makes every till read it whole once more. `GET /sync/customers` fills the offline customer list for khata.
6. Each batch is recorded in `sync_batches`.

A failed push is sorted into three kinds (`pushFailure` in `lib/sync.ts`):

| Kind | When | Effect |
|---|---|---|
| `down` | No answer, or the gateway's 502, 503, 504 and 520 to 530 while the server restarts | A failed connection. Not counted against the record. When the server answers again the waits end at once (`releaseWaits`) |
| `record` | The application refused the push (400 to 500, except the three below) | Counted on each record (`server_errors`). A record refused goes alone the next time, so the others in its batch get through |
| `wait` | 401, 408, 429 or anything else | Counted against nobody. The records keep their place |

Shifts and the queue (`lib/pos-actions.ts`): while a `shift_open` record is still in the queue, a sale is queued behind it, also with the connection back (`shiftOpenWaiting`). Closing a shift pushes the queue first, for up to `QUEUE_WAIT_MS` (8 seconds), and is queued behind whatever is still waiting.

What a queued order or order update carries besides its lines:

| Field | Meaning |
|---|---|
| `client_seq` | The till's number for this version of the record. The server records it with the order (`AppliedSubmission`) and applies each version once. A number it has not seen is a newer version |
| `removed_line_ids` | The lines the cashier took off. An update that carries the list cancels only those lines. A line the till never held, such as a round a waiter's tablet added meanwhile, stays. An update without the list (an older till) cancels the lines it leaves out as before, except where it names none of the order's lines, and except a line added after the update was made, allowing `CLOCK_SKEW` for the till's clock |
| `unit_price_minor`, `tax_rate`, `tax_inclusive` per line, `price_minor` per modifier | What the till charged (see `Orders::TillPrices` below) |
| `till_total_minor` | The total the till showed when it took the payment that settled the order |

A till from before 29 Dec 2026 sends none of these. Its records are priced from the menu and applied as before.

Records are signed by the member who made them (`lib/sync-sign.ts`, `app/services/sync/signature.rb`). An unsigned record that names another member is refused as `actor.unsigned`. A record counts as made inside a session when its time is no later than the session's end plus `Sync::Signature::CLOCK_SKEW` (5 minutes), so a till clock a little ahead does not strand a record.

Reachability: `navigator.onLine` is not trusted alone. After a network failure the till treats itself as offline for 30 seconds (`UNREACHABLE_FOR_MS`) so a payment does not wait on a timeout. The sync badge (`components/pos/sync-badge.tsx`) shows the state and the pending count.

### Rules when offline

| Situation | Rule |
|---|---|
| Price changed in admin while offline | The order keeps the price the till had, within a bound (`Orders::TillPrices`). `Sync::Push` hands the till's figures to `Orders::Builder` for the replay; the online endpoints never take a price from the client. A figure of the till's stands only when the menu row it is read from was changed since `OFFLINE_FOR` (24 hours) before the record was made: the product, its size and order-type prices, or the deal for a price; the extra or its group for an extra's price; the product, the deal, any tax rate or the `tax.enabled` setting for the tax. On a row nobody changed the line is priced from the menu. An open item and a manager's price override are not menu prices and are handled as online. |
| A till price that was kept | Audit action `offline_price_kept` on the order, with the menu's and the till's figure per line and the cashier's name. A figure kept below the menu's also creates the notification `offline_price_lower`, one of the money kinds (section 7). |
| Till total differs | When `till_total_minor` is 100 minor units or more away from the stored total, audit action `offline_total_differs` with both totals. The order is not changed to fit. |
| Order cancelled on the till | The record is placed, so it has its serial and takes its payments, but with no kitchen ticket (`place_from_till!`, `kitchen: false`). An order that holds money is not voided: the record is rejected with `order.paid` and the payments stay on the open order. |
| Extras on an offline order | An extra switched off since the till's last sync is kept on a staff line. An extra from a group the product is not linked to is rejected (`modifier.unavailable`). |
| Branch limit | A record for an order of a branch the member does not work at is rejected with `branch.not_allowed`. |
| Same record sent twice | The second copy returns the first result. |
| Manager approval | PINs are checked against the cached staff list. The server checks again on sync. |
| Barcodes and customer search | Matched from the local catalog and the local customer table. |
| Order number | The till gives a till serial. The server gives the branch serial when the order arrives. |
| Stock | Never blocks a sale. Deducted on the server at completion. |
| Tax invoice | Requested on the server after sync. |
| Online, QR and aggregator orders | Wait on the server and arrive when the till reconnects. |
| Logging out with unsynced records | The till warns first (`confirmDiscardUnsynced`). |

The rider app has its own small outbox in localStorage (`components/rider/outbox.ts`). The admin panel is online only.

---

## 12. Printing

The till builds a print job as a list of lines (`PrintLine[]` in `lib/print.ts`): text with alignment, bold and size, QR code, barcode, feed, divider, cut and drawer kick. The same job goes down one of three paths.

| Path (`via`) | When | Can cut and open the drawer |
|---|---|---|
| `desktop` | The page runs inside the desktop app (`window.easalphaDesktop` exists) | Yes |
| `server` | A browser or tablet till with a print server set (`pos.print_server.ip`, port 9977, token) | Yes |
| `browser` | Neither | No. The lines go to the browser's print dialog as fixed-width text. |

Facts:

- Paper is 58 mm (32 characters) or 80 mm (48 characters).
- Job roles are `receipt`, `kitchen` and `report`. The desktop picks the printer by id, else by role.
- Receipt content is formatted in `lib/receipt-format.ts`, kitchen slips in `lib/order-slip.ts`, the Z report in `lib/z-report-rows.ts`. Receipt branding comes from settings (`app/services/receipts/branding.rb`).
- A failed print shows a toast for 4 seconds in plain words (`toastPrintFailed`).
- Reprints and prints are logged in `receipt_events`.
- The receipt carries a Code 128 barcode of the order number.

---

## 13. The desktop app

`easalpha-desktop` is an Electron shell around the web till. It holds no business logic. It adds what a browser cannot do.

| File | Role |
|---|---|
| `src/main.ts` | Main process: window, menu, IPC, startup. Opens `<webUrl>/setup`, which forwards a set-up machine to its screen. Keeps the window inside the web app, opens the screen again when it crashes or hangs, keeps the display awake while the till is open, and titles the window "<business> - EasAlpha POS". The menu row is hidden on Windows and Linux until Alt is pressed. |
| `src/guard.ts` | Pure rules: which page is the web app (the whole origin, never the start of the address), where a link may go, the window title, the "This computer" line of About, what to do after a crash. |
| `src/preload.ts` | Exposes `window.easalphaDesktop` (`version`, `listPrinters`, `print`, `openPrinterSettings`, `printServer`, the `backup*` calls, `setBusinessName`, `shiftClosed`) with context isolation on. |
| `src/escpos.ts` | Pure ESC/POS encoder from `PrintLine[]` to bytes. |
| `src/printers.ts` | Printer choice, dispatch, test print. |
| `src/transports/` | `network` (raw TCP, port 9100), `system` and `raw` (a driver page, or raw bytes, through the OS print queue). The direct USB transport was removed in 0.7.0: its native module was never in the installer, so it never printed. A USB printer is installed in the operating system and added as a printer of this computer. |
| `src/printServer.ts` | HTTP print server on the LAN for tablets. `/health` is open. `/printers` and `/print` need the install's token as a Bearer header. |
| `src/updater.ts`, `src/updateCheck.ts` | Updates. Checks after start and every 4 hours. Windows and the AppImage download in the background and install on quit; the cashier is asked once when the download is ready and again when a shift is closed ("Update now?"). macOS and the `.deb` cannot install an update themselves: they read the feed's version and say "A new version is ready", with a button to the Download page, at start, at shift close and from the menu. |
| `src/log.ts` | `logs/app.log` in the user-data folder (512 KB, one older file kept): start, crashes, refused bridge calls, update and print-fallback events. About shows its path. |
| `src/settings.ts` | `settings.json` in the Electron user-data folder: `webUrl`, printers, `kiosk`, `fullScreen`, `updateUrl`. |
| `src/backup.ts` | The till's backup files in `backup/` of the user-data folder: unsent records, closed shifts, 7 days kept (section 11). Menu: EasAlpha, Backup folder. |
| `ui/settings.html`, `ui/offline.html` | The printer settings window and the "Cannot reach the server" page. |

Builds: `pnpm dist:win` (NSIS, one installer holding the x64 and the ia32 app, which installs the one the computer needs), `pnpm dist:linux` (AppImage and deb, x64), `pnpm dist:mac` (dmg and zip, Intel and Apple Silicon). The `desktop` workflow builds on every change to the folder and publishes installers on a `v*` tag. The Download page serves the files from `deploy/downloads/`. Windows NSIS and Linux AppImage update themselves. The deb and unsigned macOS builds do not; they tell the cashier to download the new version.

**Who may use the bridge (0.7.0).** The preload puts `window.easalphaDesktop` on whatever page the window shows, so the main process checks every call: it must come from the top page of the till's window, and that page's origin must equal the configured `webUrl` (`https://easalpha.com`, or the address a developer or a self-hosted shop set; an `http` setting also accepts the same host over `https`). Any other page is refused and the refusal is logged. The Printers window's calls are answered only for its own file. `will-navigate` and `will-redirect` keep the window on that origin: another web site opens in the computer's browser, a file or script address goes nowhere. Before 0.7.0 the checks compared the start of the address, so `https://easalpha.com.evil.test` passed.

The web side of the two new calls is `easalpha-web/src/lib/desktop-shell.ts`: it tells the app the paired business's name, and `closeShift` calls `tellDesktopShiftClosed()` after the shift backup, online and offline. A browser till or an older app has neither call.

Electron stays over Tauri because the printing path and the updater are built and proven on a client's machine.

Not built yet (planned for 0.7.0): start with Windows and a tray icon, a print job log on disk, shipping the web shell inside the installer.

---

## 14. Background jobs

Solid Queue runs in its own container (`bin/start jobs`). Queues: `default`, `tax`, `messages`. The schedule is `config/recurring.yml`.

| Job | Schedule (production) | Does |
|---|---|---|
| `StockSafetyNetJob` | Every 10 minutes | Deducts stock for completed orders whose deduction was lost. Not for orders sold while "Deduct stock on sale" was off. |
| `TaxQueueSweepJob` | Every 5 minutes | Retries queued tax invoices through `TaxInvoiceSyncJob`. |
| `AttendanceAutoCloseJob` | Every 30 minutes | Closes the open attendance rows of days that have ended as missing punches, each at the end of its own business day. |
| `CanteenPlansRollJob` | Every 15 minutes | Publishes each session's latest meal plan on a day that has none. |
| `RecalculateBalancesJob` | Daily 04:30 PKT | Rebuilds cached balances from the ledgers. |
| `AiInsightsJob` | Daily 05:00 PKT | Stores pricing and stock suggestions in `ai_insights`. |
| `BirthdayOffersJob` | Daily 09:00 PKT | Birthday coupons and their messages, one job per business (`Loyalty.birthday_offers!`). The coupon code is `BDAY`, the four-digit year, day and month, then the khata number; a code that already exists is not made again, so a second run on one day sends nothing. |
| `MonthlyBillsJob` | Daily 09:30 PKT | Sends khata bills when a business's bill day arrives. |
| `OverdueRemindersJob` | Daily 10:00 PKT | Khata reminders. Sends nothing until the owner sets `khata.overdue.remind_after_days`. |
| `DailySummaryFanoutJob` | Daily 23:00 PKT | One `DailySummaryJob` per business: the owner's sales summary. |
| `CampaignSweepJob` | Every 5 minutes | Starts a `CampaignSendJob` for each scheduled campaign that is due. A campaign that cannot go out because WhatsApp is not connected stays scheduled and is tried again by the next sweep (section 15). |
| `ReportScheduleSweepJob` | Every 15 minutes | Sends scheduled reports (`ReportScheduleJob`). |
| `ReservationReminderJob` | Every 15 minutes | Reservation reminders. |
| `PreorderDueJob` | Every 10 minutes | Announces each pre-order that is due, once (`preorder_notified_at`): a `preorder_due` notification and a refresh of the order on the screens. It takes open orders and orders further on that the kitchen still has lines to make (`Order.open.or(Order.in_kitchen)`), so a pre-order paid in full is announced too, due from two hours ahead back to twelve hours ago (`PAST`). The lower end keeps a run from announcing old orders. |

Jobs enqueued on demand: `WhatsappDeliveryJob`, `PushDeliveryJob`, `TaxInvoiceSyncJob`, `CampaignSendJob`, `ReportScheduleJob`, `DailySummaryJob`.

`BillingLifecycleJob` is in no schedule. `config/recurring.yml` has no entry for it, so nothing reminds, invoices, starts grace or makes a business read-only by itself. Switching it on is the owner's decision (`PLAN.md` D27), because the first run acts on every trial and paid period that ran out while nothing was running. Until then it runs from the super panel: Invoices, "Run billing lifecycle" (`POST /super/billing/run_lifecycle`), which answers 200 with `{ failed: [...] }`, the businesses whose step failed. One business's failure is logged and the rest still run. Each business's step is one transaction.

What a run does per business (`Billing::Lifecycle`):

| Status | Step |
|---|---|
| `trial` | Reminders at 7, 3 and 1 days left, one message when several fall due together. After the last day a trial with no paid plan becomes read-only, but never sooner than `NOTICE_DAYS` (7) after its first reminder. A trial that ended with no reminder, or whose last reminder is older than `WARNING_STANDS_DAYS` (14), is told now and has 7 days from that message |
| `active` | When the paid period has ended: with no unpaid invoice for the renewal, one is issued for the subscription's own plan, cycle and tills, and an open choice of another plan that is past its due date is voided. With one, the owners are told and grace starts for `GRACE_DAYS` (7). An invoice issued today is overdue from tomorrow, so a second run on the same day does not start grace |
| `grace` | After the grace end the business becomes read-only |
| `read_only` | After `DATA_RETENTION_DAYS` (60) one warning notification. Nothing is deleted by the code |

A payment the owner reported and EasAlpha has not confirmed yet holds read-only off for `REPORTED_HOLD_DAYS` (3) after the day it was reported, for a trial and for grace alike.

Mail goes through Action Mailer over SMTP (`AccountMailer`, `ReportMailer`, `WelcomeMailer`).

---

## 15. Integrations

| Integration | State in code | Where |
|---|---|---|
| WhatsApp by QR code | Built. The owner links a phone in Settings, WhatsApp. One WhatsApp Web session per business in the gateway, and one named `platform` for EasAlpha's own phone, linked in the super panel. The gateway reports delivered, read and STOP to `POST /webhooks/whatsapp_gateway`. | `easalpha-whatsapp/gateway.js`; `app/services/whatsapp/gateway.rb` |
| WhatsApp Cloud API (Meta) | Built as the second provider (`whatsapp.provider` = `cloud`). Needs `WHATSAPP_ACCESS_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID`. Delivery status arrives at `POST /webhooks/whatsapp`. | `app/services/whatsapp/provider.rb`, `sender.rb` |
| Tax e-invoicing | Adapter pattern. `Tax::Adapter.for(branch)` picks FBR or a provincial adapter (PRA, SRB, KPRA, BRA) only when the branch has a token and `TAX_<AUTHORITY>_URL` is set. Otherwise the sandbox adapter answers, so a business can trade before approval. Invoices are rows in `tax_invoices`, retried by the tax jobs. | `app/services/tax/` |
| Foodpanda | Inbound webhook only: `POST /webhooks/foodpanda/:slug`, checked with an HMAC secret per business. An event becomes a delivery order with source `foodpanda` and its commission. `aggregator_events` stops duplicates. Off by default. There is no outbound call to Foodpanda. | `app/services/aggregators/foodpanda.rb` |
| Subscription billing | Plans, subscriptions and invoices are built. Owners report a manual payment and the super admin confirms it. A Paddle webhook endpoint exists at `POST /webhooks/paddle`. The rules are below the table. | `app/services/billing/`, `billing_webhooks_controller.rb` |
| Web push | Built, VAPID. | `app/services/push/` |
| AI insights | A rules engine, not an LLM. Stores suggestions daily. | `app/services/ai/insights.rb` |
| Analytics | Self-hosted Umami, proxied at `/stats`, public site only. | `deploy/docker-compose.yml`, `next.config.ts` |
| Error tracking | Sentry on the API when `SENTRY_DSN` is set. | `config/initializers/sentry.rb` |

Subscription billing rules (`Billing::Issuer`, `Billing::Lifecycle`):

- An invoice carries what it sells. Its first line holds `plan_code`, `cycle` and `tills`, and confirming it activates exactly that (`Issuer.sold_by`), whatever the owner chose in the dialog afterwards. An invoice from before 29 Dec 2026 names no plan and stands for the subscription's.
- Choosing a plan again voids the open invoices before it (`issue_choice!`). An invoice the owner reported as paid is never voided this way. Confirming one invoice voids the others still open for that subscription.
- An invoice is confirmed once. A second confirm answers `invoice.already_paid` (409); a voided invoice answers `invoice.void` (409). The payment is recorded once in `payments_received`.
- The plan a business is on, paid again while its period still runs, is added to the end of that period. A change of plan in mid-period starts a full period on the day of payment; what the unused days are worth is not decided (`PLAN.md` D29).
- Paddle: only `transaction.completed` gives a period, one per transaction. `Issuer.paddle_paid!` records the transaction id in `payments_received` (method `paddle`) with the business's row locked, so the same event delivered again gives nothing. The subscription events (`created`, `activated`, `updated`, `past_due`) only link the Paddle subscription. A subscription reported `past_due` starts grace once (`Lifecycle.payment_failed!`), and `subscription.canceled` marks the subscription cancelled.

How a WhatsApp message is sent:

1. Code calls `Whatsapp::Sender.deliver`, which writes a `whatsapp_messages` row and enqueues `WhatsappDeliveryJob`. Inside a database transaction the job is enqueued after the commit, so a fault in the queue cannot fail the sale or payment that made the message, and a rollback enqueues nothing. With a provider that can send, the row is `queued`. Without one it is `logged` (stored only, never sent), and a person pressing Send on a statement, a bulk send or a campaign gets `whatsapp.not_connected`. A caller that hands many messages over at once passes `enqueue: false` and puts the jobs on the queue itself (a campaign, below).
2. A provider can send when the business uses the Meta Cloud API and its credentials are set, or when its phone is linked and connected, or reconnecting by itself (`Whatsapp::Gateway.usable?`). A linked phone that WhatsApp has stopped (it refused the number, or another connection took the link over) cannot send until someone presses Connect again, so it does not count.
3. The job reads the row, enters the business and calls `POST /sessions/:business_id/send` on the gateway with the shared `WHATSAPP_GATEWAY_TOKEN` and the row's id as `key`. A PDF bill is rebuilt from the ledger and attached, only for the customer the message is for.
4. When the gateway answers `retryable: true` (the phone is reconnecting), or does not answer (it is restarting, or the answer timed out), the job tries again, six times over about sixteen minutes, and the row says "Waiting to send" meanwhile. The gateway sends one message for one `key`, so a try repeated after a lost answer does not reach the customer twice. Any other refusal marks the row `failed` with the reason. The Meta Cloud API has no such key: there a request that was never delivered to Meta is tried again, and one that left without an answer is marked `failed` and says that it may have been sent.
5. The gateway later reports `delivered` and `read`, which move the row forward only, or `failed` with the reason when WhatsApp refused the message after taking it (a number it has restricted from writing to new people).

Login and invitation codes belong to no business (`business_id` is null). They go through the Meta Cloud API when it is set up, otherwise through the gateway session `platform`. They never go through a business's phone: whoever holds the sending phone reads the code, so a business could add someone's number as staff and sign in as them. A code older than its lifetime is not sent.

Bulk sends and campaigns from a linked phone are paced. Each message is scheduled a random number of seconds after the one before it, between `whatsapp.advanced.min_delay_seconds` and `max_delay_seconds` (`Whatsapp::Pacing`). The Meta Cloud API paces itself, so there they leave at once.

How a campaign is sent (`Campaigns::Sender.send!`):

1. `Whatsapp::Provider.require_live!` comes first. With no provider that can send it raises `whatsapp.not_connected` (409) and nothing is changed, so a campaign never reads Sent while no message can leave. `POST /campaigns` with `send_now` runs in one transaction, so a refused send saves no campaign either; `POST /campaigns/:id/send` leaves a saved one as it was.
2. The send runs inside `campaign.with_lock`: one transaction that holds the campaign's row. The status is checked again once the row is held, and only `draft` and `scheduled` are accepted (`campaign.status`, 409). A second send waits for the row, finds the campaign sent and stops. The status `sending` exists only inside that transaction.
3. For each customer of the segment who can be reached, `Whatsapp::Sender.deliver(..., live: true, enqueue: false)` writes the message and a `WhatsappDeliveryJob` is built with its paced wait. `ActiveJob.perform_all_later` then hands all the jobs to the queue inside the same transaction, and a job the queue did not take fails the send. The messages, their jobs and the status `sent` are therefore saved together or not at all. This relies on the queue's tables being in the main database, as they are today; `Whatsapp::Sender#enqueue` says what changes if the queue moves to its own database.
4. `CampaignSendJob` sends only a campaign that is still `scheduled` and due. A `campaign.status` refusal means another job sent it and is ignored. On `whatsapp.not_connected` the campaign stays scheduled for the next sweep, and the job creates one notification of kind `campaign_not_sent` per campaign.
5. `Campaigns::Segments.customers` picks the top N of `top_spenders` by id in a subquery, so the scope carries no order or limit of its own and `find_each` walks exactly those N. `Segments.audience` counts how many of them can be reached, as the sender does.

Manual Send and Bulk Send refuse a template that needs a variable they cannot fill (`whatsapp.template_variables`), and a shared template that is a notice for owners and staff, such as a code, an alert or a billing notice (`whatsapp.template_not_for_customers`, the list is `WhatsappTemplate::OWNER_NOTICES`). The screens offer only the templates that pass both. Business templates override the shared templates by name.

A customer who answers STOP is opted out at the business whose phone they wrote to (`whatsapp_opt_in` false, `opted_out_at` set). Campaigns, birthday offers and bulk sends skip them. Receipts and account notices still go out.

The gateway keeps its sessions in the `wasessions` volume, so a restart does not need a new scan. Its session states, reconnect waits and endpoints are in `easalpha-whatsapp/README.md`.

---

## 16. Design system

### Scheme

Two colours carry the product. All tokens are CSS variables in `easalpha-web/src/app/globals.css`, mapped to Tailwind classes in the `@theme inline` block.

| Role | Token | Light value | Use |
|---|---|---|---|
| Structure | `--primary` | `#10294d` navy | Links, focus rings, selected tabs, switches that are on. |
| Band | `--band` | `linear-gradient(135deg, #0b1f3a, #0f766e)` navy into teal | Page headers, hero summary tiles, dialog heads, drawer heads, the till bar, kitchen and rider heads. |
| Band, vertical | `--band-v` | Navy at the top, teal at the foot | The admin sidebar (`.bg-sidebar`). |
| Band, deep | `--band-deep` | Navy into a darker teal | Public site dark sections, so orange headings keep 4.5:1. |
| The one action | `--cta` | `#c2410c` orange | Pay, Save, Complete, Add to order, Log in. The Button `primary` variant. |
| Brand mark | `--brand-orange` | `#ff7a1a` | Icons, charts, accents. Never under white text (2.61:1). |
| Sidebar active | `--sidebar-active-bg` | `#0f6b66` teal | The active sidebar item. |
| Status | `--success`, `--warning`, `--danger`, `--info` | Green, amber, red, teal-blue | Each has `-fg`, `-soft` and `-ink` variants for filled, tinted and text use. |
| Surfaces | `--bg-page`, `--bg-card`, `--bg-muted`, `--bg-high` | `#f4f7fb`, white, `#ecf1f8`, white | Page, card, container, dialog. |
| Text | `--text-primary`, `--text-secondary`, `--text-muted`, `--heading` | | Tailwind: `text-fg`, `text-fg-secondary`, `text-fg-muted`, `text-heading`. |
| Tables | `--table-head`, `--table-zebra`, `--table-hover` | | Head row, even rows, hover. |
| Till | `--pos-bar`, `--pos-panel`, `--pos-tile` | | Top bar, cart panel, product tiles. |
| Charts | `--chart-1` to `--chart-8` | Navy, orange, teal, yellow, magenta, green, violet, red | Assigned in this fixed order. |
| Shape | `--radius` 8 px, `--radius-lg` 12 px, `--shadow-card`, `--shadow-pop` | | |

Rules:

- Use token classes (`bg-primary`, `text-danger`, `bg-card`, `border-border`). Never raw hex in components.
- One orange action per screen.
- Colour never carries meaning alone. A status has a word or an icon beside it.
- Every text pair meets WCAG AA (4.5:1). `src/lib/contrast.test.ts` checks the pairs and `pnpm audit:contrast` checks pages.
- Dark mode is a second set of token values, chosen by `data-theme` on the root (`store/theme.ts`, `ThemeToggle`). Light is the default on every computer; "System" follows the computer.
- Layout and density follow Material Design 3, compact.

### Type

| Use | Font | Notes |
|---|---|---|
| UI | Inter, loaded by `next/font` in `src/app/layout.tsx` | Variable font, self-hosted, so tills render it offline. Base 14 px in the admin, 16 px on the till (`.till`). |
| Numbers | Inter with tabular figures | Class `.tabular`. |
| Codes and ids | Roboto Mono (`@fontsource/roboto-mono`) | `font-mono`. |

Formats come from one place: `formatMoney` in `lib/money.ts` (for example `Rs 1,487,366`), `formatDate` and `formatDateTime` in `lib/dates.ts` (for example `7 Oct 2026, 12:59 pm`), `formatQty` and `lib/units.ts` for quantities.

### Shared components

| Component | File | Notes |
|---|---|---|
| `Button` | `components/ui/button.tsx` | Variants include `primary` (orange), `outline`, `success-outline`, `danger-outline`. Has `loading`. |
| `Input`, `Select`, money input, date input, tag input | `components/ui/input.tsx`, `tag-input.tsx` | |
| `Badge` | `components/ui/badge.tsx` | Tinted chips for status, payment, role, source. |
| `Card`, `CardHeader`, `CardTitle`, `CardBody`, `SummaryCard` | `components/ui/card.tsx` | Summary tiles, including the hero tile on the band. |
| `Dialog` | `components/ui/dialog.tsx` | Opens with the band head, an orange rule and a close pill. Destructive confirms use a red band. |
| `Sheet` | `components/ui/sheet.tsx` | Right-hand drawer with the band head. |
| `Table`, `THead`, `TBody`, `TR`, `TH`, `TD`, `EmptyRow` | `components/ui/table.tsx` | Sticky first column, optional sticky last, zebra rows, `right` for numbers. |
| `Tabs`, `Menu` | `components/ui/tabs.tsx`, `menu.tsx` | |
| `Keypad`, PIN pad | `components/ui/pin-pad.tsx` | Used by the till, kitchen gate and approvals. |
| `Loading`, `Spinner`, `ErrorState`, `EmptyState`, `KeyValue`, `Stat`, `ThemeToggle` | `components/ui/misc.tsx` | |
| Toasts | `components/ui/toast.tsx`, `store/toast.ts` | Top right, 2 seconds for success and 4 for errors, with a close button, plain words. |
| Manager approval dialog | `components/approval.tsx` | Shows what is being approved and sends `approval_codes`. |
| Charts | `components/charts/charts.tsx` | `DonutChart`, `TrendChart`, `BarsChart`, `Breakdown`. Never import Recharts in a page. |

Admin building blocks are listed in section 18.

### Public site

Sections take a tone class from `globals.css`: `.sec-white`, `.sec-tint`, `.sec-teal`, `.sec-sand`, each with its own background pattern. Inner-page banners have six looks with patterns `.hero-pat-dots`, `.hero-pat-grid`, `.hero-pat-stripes`, `.hero-pat-stars`. Motion (`.reveal`, `.marquee`) stops for reduced motion. Components are in `components/site/`.

---

## 17. Deploy, CI and tests

### Services

`deploy/docker-compose.yml` runs the whole stack.

| Service | Image or build | Role |
|---|---|---|
| `db` | `postgres:16` | The database. Volume `pgdata`. |
| `volume-owner` | `alpine` | Runs once at each start to fix volume ownership. |
| `api` | `easalpha-api` | `bin/start api`: migrate, seed, apply RLS, then Puma on 3001. |
| `jobs` | `easalpha-api` | `bin/start jobs`: the Solid Queue worker. |
| `web` | `easalpha-web` | Next.js on 3000. Serves installers from `deploy/downloads` at `/downloads`. |
| `whatsapp` | `easalpha-whatsapp` | The gateway on 3010, inside the Docker network only. |
| `backup` | `postgres:16` | Nightly dump of the database, uploads and WhatsApp sessions (`deploy/backup.sh`). |
| `umami`, `umami-db-init` | Umami 3.4 | Public site analytics at `/stats`. |

Overlays: `docker-compose.images.yml` (prebuilt images), `docker-compose.tunnel.yml` (Cloudflare Tunnel and Caddy, used in production), `docker-compose.caddy.yml`, `docker-compose.proxy.yml`. Secrets come from `.env` on the server and are never in the repository. Server setup and the runbook are in `docs/OPERATIONS.md`.

### CI

| Workflow | Runs |
|---|---|
| `ci.yml` | API: RSpec, RuboCop, Brakeman. Web: lint, typecheck, Vitest. Desktop: tests. WhatsApp gateway: tests. |
| `images.yml` | Builds and pushes container images after CI passes on main. |
| `deploy.yml` | Deploys the images to the server when the deploy secrets are set. |
| `desktop.yml` | Builds installers. Publishes on a `v*` tag. |

### Tests

| Where | Tool | Command |
|---|---|---|
| `easalpha-api/spec` | RSpec, FactoryBot, shoulda-matchers | `bundle exec rspec` |
| `easalpha-web/src/**/*.test.ts(x)` | Vitest, Testing Library, jsdom | `pnpm test` |
| `easalpha-desktop/src/*.test.ts` | `node:test` | `pnpm test` |
| `easalpha-whatsapp/*.test.js` | `node:test`, with a stand-in for WhatsApp | `npm test` |
| `scripts/*.mjs` | Browser walk-through and screenshot scripts | Run by hand against a running stack. |

Local stack: `scripts/dev-up.sh` and `scripts/dev-down.sh`.

---

## 18. How to add an admin page or a report

### A. The API side

1. **Migration.** Give the table `id: :uuid`, `business_id uuid not null`, and `branch_id` if it is branch-level. Money columns are `bigint` ending in `_minor`. End the migration with `EasAlpha::Rls.apply!(%w[your_table])`.
2. **Model.** `include Tenanted`. That gives the tenant scope and the audit log.
3. **Permission.** Reuse an existing code if one fits. A new code goes in `app/models/permission.rb`, and into the role templates that should hold it.
4. **Controller.** In `app/controllers/api/v1/`, inherit `BaseController`:

   ```ruby
   class ThingsController < BaseController
     before_action :authenticate!
     before_action -> { require_permission!("settings.manage") }

     def index
       rows, cursor = paginate(Thing.all)
       render_page(rows, cursor) { |t| ThingSerializers.row(t) }
     end
   end
   ```

   Raise `Api::Errors::Conflict.new("thing.code", "Plain words")` for business errors. Use `today` for the business day and `range` for `from` and `to`.
5. **Serializer.** A plain module in `app/services/` (see `delivery_serializers.rb`).
6. **Route.** Add it in `config/routes.rb` inside `namespace :v1`.
7. **Spec.** A request spec with the happy path, a permission denial and another business's row.

For a report, put the query in `app/services/reports/` and add the action to `reports_controller.rb`. Catalogue reports go through `GET /reports/arfapos/:report` (`app/services/reports/arfapos.rb`). A report takes its sales, income and refunds from `Reports::Revenue`, the one revenue rule: sold orders only, less refunds on the day of the refund. Profit and margin are worked on income before tax and tips, and cost of goods is read from the stock ledger rows that still stand (not reversed, not reversals), as `Reports::Arfapos.stock_used` and the Orders COGS rows of `financial` do.

### B. The web side: a list page

1. Create `src/app/(admin)/admin/<group>/<name>/page.tsx` with `"use client"`.
2. Add the type to `src/lib/types.ts` (or the matching `types-*.ts`).
3. Build the page from the shared pieces:

   | Need | Use | From |
   |---|---|---|
   | Title band with actions | `PageHeader` | `@/components/admin/page` |
   | Filter row | `FilterBar`, `SearchInput`, `DateRangePicker` | `@/components/admin/page` |
   | Today as the business day | `useBusinessToday` | `@/components/admin/page` |
   | Summary tiles | `Cards` (alias `StatGrid`) with `SummaryCard` | `@/components/admin/page`, `@/components/ui` |
   | Load a list | `useList(key, path, query)` | `@/components/admin/crud` |
   | Paged list | `usePagedList` with `LoadMore` | `@/lib/hooks`, `@/components/admin/page` |
   | Save, delete, other actions | `useSave`, `useRemove`, `useAction` | `@/components/admin/crud` |
   | Table | `Table`, `THead`, `TBody`, `TR`, `TH`, `TD`, `EmptyRow` | `@/components/ui` |
   | Form in a dialog or drawer | `Dialog`, `Sheet`, `Input`, `Select`, `Button` | `@/components/ui` |
   | Loading, error, empty | `Loading`, `ErrorState`, `EmptyState` | `@/components/ui` |
   | No access or read-only | `no-access.tsx`, `read-only.tsx` | `@/components/admin` |
   | Money and dates | `formatMoney`, `formatDate`, `formatDateTime` | `@/lib/money`, `@/lib/dates` |

4. Add the page to the sidebar in `src/components/admin/nav.ts`. Set `perms` to the codes the API asks for. Set `module` if the page belongs to a switchable module. `nav-access.test.ts` holds the same table, so update it too.
5. Add a test next to the page or its helpers. Keep pure logic in a `*-helpers.ts` file so it can be tested without rendering.

### C. The web side: a report

Use `ReportShell` from `@/components/admin/report-shell`. It draws the header, the date range, the filters, Refresh, and the Export CSV and Export PDF buttons.

```tsx
const today = useBusinessToday();
const [range, setRange] = useState<DateRange>({ from: today, to: today });
const q = useReport<MyReport>("my_report", range);   // GET /reports/my_report?from=&to=

<ReportShell icon={Ticket} title="My Report" description="One line."
  range={range} onRange={setRange}
  loading={q.isLoading} error={q.isError} onRetry={() => q.refetch()}
  onRefresh={() => q.refetch()} refreshing={q.isFetching}
  exportData={{ name: "my-report", columns: COLUMNS, rows: exportRows(q.data), footer: totals }}>
  ...cards, charts, table...
</ReportShell>
```

- `exportData` is a `ReportExport`: `name`, `columns` (`PdfColumn[]`), `rows`, and optional `footer`, `sections`, `landscape`, `subtitle`. The same rows feed both files, so CSV and PDF always match.
- `useArfa(name, range, query)` reads a catalogue report from `/reports/arfapos/<name>`.
- The PDF is drawn by `exportTablePdf` in `lib/pdf.ts`: the band with the business and title, the period in a tinted box, a striped table with a navy head, totals as a Summary of tiles, and a foot with the print time and page number. Do not build a PDF any other way. Text that Helvetica cannot print (Urdu) becomes `[Urdu]`.
- CSV comes from `downloadCsv` in `lib/csv.ts`.
- Charts come from `@/components/charts/charts`. Ready-made sections for the sales reports are in `components/admin/report-sections.tsx`.
- Add the report to `nav.ts` under Reports.

### D. A settings screen

Add the key to `app/services/settings/registry.rb` with its group, screen, type, default and label. `SettingsGroupPage` and `SettingsScreenCard` in `components/admin/settings-screen.tsx` then draw the control from the key's type. Add a menu entry in `components/admin/settings-shell.tsx` if it is a new screen. A key that nothing reads yet is listed in `STORED_ONLY` so the screen says so. A string key whose value the API masks is drawn as a password field; `SECRET_SUFFIXES` in `settings-screen.tsx` names them (`.access_code`, `.bearer_token`, `.access_token`) and must hold only keys the API really masks. `pos.print_server.token` is not masked, because tablets read it, so it is an ordinary text field.

---

## 19. Things that look built but are not

Older documents described these as planned. They are not in the code today.

| Item | State |
|---|---|
| Native mobile apps (React Native) | Not built. All apps are installable web pages. |
| Tauri desktop app, local SQLite on the till | Not built. The desktop is Electron and the till's data is in IndexedDB. |
| Local LAN hub so tills and the kitchen talk without internet | Not built. The kitchen ticket printer is the fallback. |
| S3 storage | Not used. Uploads are on local disk through Active Storage. |
| Kamal or AWS hosting | Not used. Production is Docker Compose behind a Cloudflare Tunnel. |
| Sidekiq and Redis | Not used. Solid Queue and Solid Cable run on PostgreSQL. |
| OpenAPI spec and generated TypeScript types | Not built. Types in `src/lib/types*.ts` are written by hand. |
| Pundit policies | Not used, though the gem is installed. |
| Solid Cache in production | Configured but switched off. |
| Urdu screens | Not built. The `store.language` key is stored only. API error messages do have Urdu text. |
| LLM behind the AI reports | Not built. A rules engine fills `ai_insights`. |
| Promotions applied by themselves | Not built. A promotion reaches an order only when the cashier types its coupon code; one saved without a code is applied to nothing (`PLAN.md` D23). |
| Billing lifecycle on a schedule | Not switched on. `BillingLifecycleJob` is in no schedule and runs only from the super panel (section 14). |
| Outbound Foodpanda API, QuickBooks, Xero, card terminal link | Not built. |
| Fingerprint device SDK | Not built. The canteen kiosk matches the id a reader types, as a keyboard would, against hashed ids (`components/canteen/fingerprint.ts`). |
| Desktop auto start with Windows, tray icon, print job log | Not built. Desktop 0.7.0 added an app log (`logs/app.log`), not a log of print jobs. |
