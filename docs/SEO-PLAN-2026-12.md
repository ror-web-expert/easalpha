# EasAlpha SEO plan (5 Dec 2026)

Goal: rank easalpha.com for restaurant POS searches in Pakistan **and** internationally, for every kind of food
business, not only "restaurant POS Pakistan".

## 1. Where the site stands today (measured live, 5 Dec 2026)

| Area | State |
|---|---|
| Technical SEO | Strong. Lighthouse SEO 100 on every public page, canonical + Open Graph per page, sitemap, robots, JSON-LD (Organization, WebSite, SoftwareApplication, FAQPage, BreadcrumbList), www to apex redirect, fast pages. |
| Indexable pages | **14** in the sitemap, of which only **5** target a search topic (the guides). |
| Content depth | Homepage ~1,630 words, guides ~1,250 to 1,390, features ~990, pricing ~640, guides hub ~320, contact ~160. |
| Search Console | Not verified yet: `GOOGLE_SITE_VERIFICATION` in `src/app/layout.tsx` is still empty. Without it we cannot see real queries. |
| Keyword coverage | Pakistan topics only (FBR, offline, KDS, inventory, Pakistan). **Nothing** for restaurant types (cafe, fast food, bakery, canteen, pizza, cloud kitchen), cities, provinces, features like QR ordering, delivery, khata, accounting, payroll, or comparisons. |
| International | Pricing has USD and the product takes any currency, but no page speaks to a buyer outside Pakistan. |
| Small defects | `/canteen` (the staff kiosk app) is crawlable; every sitemap entry says "modified now" on each build, which Google learns to ignore. |

## 2. What the competition does

**Pakistan.** The results for "best POS software in Pakistan" are almost all **comparison posts written by other POS
vendors** (MintPOS, Amal ERP, Elo ERP, Granet Pro, itKINS, softwares.com.pk). Foodnerd, Granet Pro, CORN POS, Oscar POS,
MezbanPOS and Candela come up most. They win with: one long "best X in Pakistan 2026" article, a price page in rupees,
city pages (Lahore, Karachi, Islamabad), and FBR/PRA pages. EasAlpha appears in none of those lists.

**International.** Toast, Square, Lightspeed, Clover and TouchBistro rank through: one page per restaurant type
(cafe, bar, pizza, QSR, fine dining, bakery, food truck), one page per feature, "X vs Y" and "X alternatives" pages,
pricing and hardware pages, and a large blog. Toast alone ranks its own "Toast competitors" and "Square alternatives"
posts.

**What we have that they cannot copy easily:** offline-first till, FBR/PRA in the till, khata, canteen with
fingerprint and payroll deduction, double-entry accounts and payroll in the same product, Rs 2,500 / $19 entry price.
Every new page should lead with one of these.

## 3. Keyword map (one main query per page, so pages never compete with each other)

Search volumes need Google Keyword Planner or Search Console; the list below is chosen from what competitors rank for
and what the product does. Mark real volumes here once Search Console is verified.

| Page | Main query | Supporting queries | Market |
|---|---|---|---|
| `/` | restaurant POS system | restaurant POS software, POS for restaurants | Both |
| `/restaurant-pos-pakistan` | restaurant POS Pakistan | restaurant software Pakistan, restaurant management software Pakistan | PK |
| `/fbr-pos-integration` | FBR POS integration | FBR integrated POS software, FBR POS system | PK |
| `/offline-pos-system` | offline POS system | POS that works without internet | Both |
| `/kitchen-display-system` | kitchen display system | KDS for restaurants | Both |
| `/restaurant-inventory-software` | restaurant inventory software | recipe costing software, food cost software | Both |
| **New** `/cafe-pos-system` | cafe POS system | coffee shop POS, POS for cafe | Both |
| **New** `/fast-food-pos-system` | fast food POS system | QSR POS, burger shop POS, takeaway POS | Both |
| **New** `/bakery-pos-system` | bakery POS system | bakery software, sweets shop POS, bakery billing software | Both |
| **New** `/canteen-management-system` | canteen management system | factory canteen software, cafeteria management system, fingerprint canteen | Both |
| Phase 2 `/pos-software-price-pakistan` | POS software price in Pakistan | restaurant POS cost, POS monthly fee | PK |
| Phase 2 `/best-restaurant-pos-pakistan` | best restaurant POS in Pakistan | best POS software Pakistan 2026 | PK |
| Phase 2 `/pra-pos-integration`, `/srb-pos-integration`, `/kpra-pos-integration` | PRA / SRB / KPRA POS integration | Punjab / Sindh / KP restaurant tax invoice | PK |
| Phase 2 `/restaurant-pos-lahore`, `-karachi`, `-islamabad` (+ Rawalpindi, Faisalabad, Peshawar, Multan) | restaurant POS Lahore, etc. | POS software Karachi, etc. | PK |
| Phase 3 `/qr-menu-ordering` | QR code menu ordering | table ordering system, QR menu | Both |
| Phase 3 `/restaurant-delivery-software` | restaurant delivery management | rider app, delivery tracking | Both |
| Phase 3 `/customer-khata-app` | khata app for restaurant | udhaar, customer credit, digital khata | PK |
| Phase 3 `/restaurant-accounting-software` | restaurant accounting software | restaurant P&L, double entry | Both |
| Phase 3 `/restaurant-payroll-software` | restaurant payroll and attendance | staff attendance fingerprint | Both |
| Phase 3 `/whatsapp-receipts`, `/multi-branch-restaurant-pos`, `/table-management-system` | as named | reservations, floor plan | Both |
| Phase 4 `/pizza-pos-system`, `/fine-dining-pos`, `/cloud-kitchen-pos`, `/food-court-pos`, `/bbq-restaurant-pos`, `/juice-shop-pos`, `/hotel-restaurant-pos` | as named | | Both |
| Phase 5 `/toast-alternative`, `/square-for-restaurants-alternative`, `/loyverse-alternative`, `/vs/...` | X alternative | X vs EasAlpha | Intl |

## 4. Rules for every new page

1. **True facts only.** Each claim checked against the code or `docs/01-features.md`. Nothing marked Later
   (self-order kiosk, multi-brand cloud kitchen, waitlist, corporate accounts) is claimed as available.
2. **1,200 to 1,800 visible words**, one H1 with the main query, H2s that answer real questions, a 5 to 7 question
   FAQ (FAQPage JSON-LD), breadcrumb JSON-LD, title under 60 characters, description 140 to 160.
3. **Internal links**: from the footer, the hub, the homepage, three related pages, and in-body links to features,
   pricing, download and the closest guide.
4. **Both markets in one page**: prices shown as Rs and $, tax written as "FBR/PRA in Pakistan, VAT or sales tax
   elsewhere", no rupee-only wording in international pages.
5. **Comparison pages** name competitors only with facts taken from their own site, dated, and re-checked each
   quarter. (The `/arfapos-alternative` page was removed on 17 Oct 2026; a decision is needed before naming
   competitors again, see section 6.)

## 5. Phases

| Phase | Work | Status |
|---|---|---|
| **1** | Technical fixes (robots `/canteen`, real sitemap dates); guide groups; footer, hub and homepage; cafe, fast food, bakery and canteen pages | **Live 5 Dec 2026 (d6329ba)** |
| **2** | Pakistan: POS price guide, best restaurant POS in Pakistan (six local systems, facts from their own sites), Lahore (PRA), Karachi (SRB), Islamabad (ICT, with Rawalpindi under PRA), Peshawar (KPRA). Separate PRA/SRB/KPRA pages were dropped: the provincial connections reuse the FBR adapter and stay in sandbox until a restaurant's credentials are set, so the province detail lives on the city pages | **Done 6 Dec 2026** |
| **3** | Features: QR ordering, delivery and riders, khata, WhatsApp, accounting, payroll, multi-branch, tables and reservations | **Done 6 Dec 2026** |
| **4** | Types: pizza, fine dining, cloud kitchen, BBQ and desi, juice and ice cream. Food court and hotel were dropped (no multi-vendor till, no room charge) | **Done 6 Dec 2026** |
| **5** | Toast, Square for Restaurants and Loyverse alternatives (sources listed and dated on each page), food cost formula, how to choose a POS, and `/ur/restaurant-pos-pakistan` with hreflang both ways. A blog section and more Urdu pages wait for a native reviewer | **Done 6 Dec 2026** |
| Ongoing | Search Console + Bing Webmaster, Google Business Profile for the Gulberg office, listings on Capterra, G2, GetApp and Software Advice, outreach to the Pakistani "best POS" list authors, customer reviews, a monthly Search Console review; re-check competitor facts and provincial tax rates every quarter | Owner |

### Product gaps found while writing (6 Dec 2026)

Pages say plainly what is missing; these are product decisions, not copy:
- Table move, merge and assign waiter, fingerprint attendance scanning, and branch-specific prices exist in the API with no screen; inter-branch stock transfers are not offered (sections are per branch).
- Saving a product in the admin may drop existing branch prices (the form does not send `branch_id`).
- "WhatsApp from your own number" is listed as Business-only but every plan can link its own number; monthly message allowances are counted but not enforced; the receipt message links to `/r/<order>`, which has no page.
- No push alert exists for a till that stays offline; the claim was removed from the homepage, features page and offline guide.
- Split payment exists; splitting one bill by item does not.

## 6. Decisions for the owner

1. **Name competitors?** "Best restaurant POS in Pakistan" and "Toast alternative" pages rank best when they name
   real products. Yes means we write them with dated, sourced facts; No means criteria-only comparisons.
2. **Search Console**: paste the verification value so we can measure.
3. **Urdu pages**: worth it for Pakistan (low competition), needs a native reader to check the copy.
4. **Gulf markets** (UAE, Saudi): not targeted until ZATCA / UAE e-invoicing exists; pages would have to say so.
