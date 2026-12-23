# ARFAPOS admin panel reference spec

Read on 23 Dec 2026, view only. One section per admin page. Use it as the target structure for the EasAlpha admin panel.
Paths are under /admin. "Cards" are the summary tiles at the top of a page. Table headings are listed in their on-screen order.


## Dashboard

### Dashboard Overview
- Path: /
- Purpose: Home screen. One date picker drives every card and chart.
- Cards: Total Products | Total Revenue (completed orders) | Incl. Open Orders (revenue + still open) | Total Orders | Total Customers | Expenses | low stock badge in the header
- Filters and tabs: Date picker (Today by default) | Refresh
- Widgets: Sales Trend (revenue by hour, line) | Orders by hour (bars) | Products by Category (donut) | Order Status Distribution (donut) | Expenses by category | Top Selling Products (rank, sold, revenue)
- Note: The top cards were still loading when the screenshot was taken, so the pictures show the charts.


## Orders

### Orders Management
- Path: /orders
- Purpose: All orders with three layouts: cards, table and chart.
- Cards: Total Orders | Orders Value | Open | Completed
- Filters and tabs: Search (serial, order no, table, customer name or phone) | Order type (Walk-in, Takeaway, Delivery) | Status (Open, Pending, Preparing, Ready, Collected from kitchen, Dispatched, Completed, Cancelled) | Payment method (every account, On Khata, Complimentary, Unpaid) | Source (Online Orders, Website, Mobile App, Counter POS) | Rider | Date | Sort (newest, oldest, serial, amount)
- Buttons: Mark All Completed | Export CSV | Sync Complimentary to Expenses | Refresh | View order | Delete order
- Orders table: ORDER | CUSTOMER | TYPE | DATE & TIME | PAYMENT | STATUS | AMOUNT | ACTIONS

### Order details (side drawer)
- Path: /orders (click an order)
- Purpose: Opens from the right when an order is clicked. Header shows serial, order number, date and status.
- Cards: Order Type | Payment | Total
- Filters and tabs: Tabs: Order Details | Cost Analysis | Payments
- Buttons: Complete Order | Cancel | Record Payment | Refresh
- Order Details tab: Order Items (name, size, qty x price, line total) | Special Instructions | Payment Summary (Subtotal, Total)
- Cost Analysis tab: Cost data, shown only for completed orders
- Payments tab: Payment Status | Order Total | Payment Method | list of recorded payments


## Products

### Menus
- Path: /products/menus
- Purpose: Several menus (for example default and Ramadan menus), each with a switch to show it on the website and app.
- Buttons: Add Menu | Edit | Delete | Show on website & app toggle
- Menu card: Name | Hidden online badge | Created date | Category count

### Product Catalog
- Path: /products/catalog
- Purpose: Menu items by category with photo cards, favourites and arrange mode.
- Filters and tabs: Menu selector | Search products or categories | Category chips with counts | Favorites | All Products | Grid or list view
- Buttons: Section Recipes | Download Menu | Import JSON | Add Category | Arrange | Add Product | Edit | Delete
- Product card: Photo | Name | Price | Active status | Favourite star

### Deals & Offers
- Path: /products/deals
- Purpose: Combo deals with image, price and included products.
- Cards: Deals | Active
- Filters and tabs: Search deals | Grid or list view
- Buttons: Create Deal | Fav | View | Add | Edit | Delete
- Deal card: Image | Active badge | Price | Name | Description | Products included (qty and name)

### Promotions
- Path: /products/promotions
- Purpose: Limited promotional offers with stock of units.
- Cards: Total | Active | Sold Out | Units Sold
- Filters and tabs: Search promotions | Grid or list view
- Buttons: Create Promotion

### Areas
- Path: /products/areas
- Purpose: Counters the shop sells from, each with its own categories and staff.
- Cards: Areas | Categories in an area | Staff in an area | Sold at every area
- Buttons: New area | Edit | Delete | Limit this area's tills to its categories | Sell only this area's categories
- Area card: Name | Categories count | Staff count | Category chips

### Quick Add Menu
- Path: /quick-add-menu
- Purpose: Fast-moving items (roti, water, drinks) that staff add to a running order in one tap.
- Cards: In Quick Add Menu count
- Filters and tabs: Search products
- Buttons: Add | Refresh


## Expenses

### Expense Management
- Path: /expenses
- Purpose: Expense entry and analysis with list, document and chart views.
- Cards: Total Expenses | Avg Expense | Total Count | Categories
- Filters and tabs: Search expenses | Date | Filters | View switch
- Buttons: Export PDF | Export CSV | Categories | Add Expense


## Inventory

### Stock in Hand
- Path: /inventory/stock
- Purpose: Quantity of each item in each section right now.
- Cards: Items | Value | Low count | Short count and value | Archived
- Filters and tabs: Section tabs (Kitchen, Warehouse, Tuck shop, Cafeteria, Fast Food, Desi Food, BBQ, Hospital TuckShop) | Search name or SKU | Category | Low stock only | Short only | Hide zero | Quantity or Value | As of date
- Buttons: Refresh | Reset stock | Export CSV | Check usage
- Stock table: ITEM | QUANTITY | MINIMUM | AVERAGE | VALUE | LAST CHANGE | ACTIONS

### Stock Actions
- Path: /inventory/actions
- Purpose: Every stock document, numbered: receive, transfer, waste, adjust, count.
- Filters and tabs: Search | Type (Goods Receipt, PO Receipt, Transfer, Waste, Adjustment, Stock Count, Opening Balance, Production) | Status (Draft, Awaiting approval, In transit, Posted, Voided) | Section | Date
- Buttons: New | Refresh

### Demand
- Path: /inventory/demand
- Purpose: What is running low, what each section needs and what to buy.
- Filters and tabs: Item or SKU | Section | Category | Level (Low stock, Critical, Out of stock, All needing stock, Everything in use)
- Buttons: Find demand | Rules | Export CSV | Print

### Items
- Path: /inventory/items
- Purpose: Item master: names, SKUs, units, categories and minimum stock. Quantities are read only.
- Cards: Items count | Sections count
- Filters and tabs: Search by name or SKU | Inactive items | Pagination
- Buttons: Stock in Hand | Export | Import CSV | Add Item
- Items table: Item Details | Category | Unit | one column per section (Kitchen, Warehouse, Tuck shop, Cafeteria, Fast Food, Desi Food, BBQ, Hospital TuckShop) | Actions

### Recipes
- Path: /inventory/recipes
- Purpose: Recipes built from inventory items with yield and cost.
- Cards: Saved recipes count
- Filters and tabs: Search recipes
- Buttons: Print Recipes | Create Recipe
- Recipes table: # | Name | Source | Ingredients | Actions

### Order Inventory
- Path: /inventory/order-inventory
- Purpose: Items deducted per order by order type, for example a delivery box.
- Filters and tabs: Sections: Delivery | Takeaway | Walk-in
- Buttons: Add Item

### Unit Management
- Path: /units
- Purpose: Measurement units and conversion factors.
- Cards: Units count | Conversions count
- Buttons: Add Unit | Add Conversion

### Inventory Settings
- Path: /inventory/settings
- Purpose: Rules every stock action follows.
- Buttons: Save changes
- Settings: Day lock | Stock counting is allowed | Allow manual movements below zero | Give stock back when an order is cancelled | Safety net for stock the till missed | Record wastage as an expense | Weights shown as | Volumes shown as | Counted items shown as | Pieces in a dozen | Sections


## Inventory Reports

### Daily Stock Sheet
- Path: /inventory/daily-sheet
- Purpose: Per-item movement for one day in one section.
- Cards: Items | Moved | Sale cost | Waste | Closing stock value | Below zero count
- Filters and tabs: Section | Day with previous and next | Sort (name, category, highest sale cost, highest waste) | Search | Only items that moved
- Buttons: Refresh | CSV | Print sheet
- Sheet: ITEM | OPENING | TRANSFER IN | TRANSFER OUT | WASTE | SALE | ADJUSTED | CLOSING | NOW | SALE COST

### Stock Ledger
- Path: /inventory/ledger
- Purpose: Every stock movement with who and which document.
- Cards: Movements | Sales value
- Filters and tabs: Date | Section | Item | Who | Document no | Search | Chips (All movements, Received, Transfers, Sales, Sale reversed, Waste, Adjustments & counts, Production, Supplier returns) | Show transfers once
- Buttons: Refresh | CSV (all rows) | PDF
- Ledger: DATE | SECTION | ITEM | TYPE | QUANTITY | BEFORE > AFTER | COST | DOCUMENT | WHO | REASON / DISH / NOTE

### Consumption
- Path: /inventory/consumption
- Purpose: What sales used, net of cancelled and edited orders.
- Cards: Cost of sales | Orders | Per order
- Filters and tabs: Date | Section | Search | Tabs: By ingredient, By dish, By section, By day
- Buttons: Refresh | CSV | Check every recipe's units
- By ingredient: INGREDIENT | SECTION | USED | ORDERS | COST | SHARE

### Waste & Adjustments
- Path: /inventory/waste
- Purpose: Stock thrown away, corrected or found by counts.
- Cards: Waste | Adjusted down | Adjusted up | Entries
- Filters and tabs: Date | Section | Kind (Waste and adjustments, Waste only, Adjustments & counts only) | Search | Tabs: Entries, By reason, By item
- Buttons: Refresh | CSV
- Note: No entries today, so the table headings were not visible.

### Actual vs Theoretical
- Path: /inventory/variance
- Purpose: Recipe usage compared with physical stock counts.
- Filters and tabs: Date | Section | Search
- Buttons: Refresh | CSV | Count items | See what sales used
- Note: No stock counts in the period, so the table was empty.

### Prep Batches
- Path: /inventory/prep-batches
- Purpose: What the kitchen made against what each recipe says one batch makes.
- Filters and tabs: Date (Last 7 Days) | Recipe | Tabs: By recipe, All batches
- Buttons: Refresh | CSV

### Valuation & COGS
- Path: /inventory/valuation
- Purpose: Stock value at average cost.
- Cards: Stock value | Items in stock | Short value | Items with stock but no cost
- Filters and tabs: Stock as of date | Section | Tabs: By section, By category, Items, Cost of sales
- Buttons: Refresh | CSV | PDF
- By section: SECTION | ITEMS IN STOCK | VALUE | SHARE | SHORT

### AI Stock Forecast
- Path: /reports/ai-stock-forecast
- Purpose: AI purchasing recommendations from sales history.
- Filters and tabs: Date Range | Location | Forecast For (1, 3, 7, 14, 30 days) | Budget Rule (optional)
- Buttons: Run Forecast
- Note: Not run, because running it is an action.

### Deduction Health
- Path: /inventory/deduction-health
- Purpose: Checks that sales take stock out the way they should.
- Cards: Orders | Completed | Orders needing a look
- Filters and tabs: Date | Check an order by number | Tabs: Problems, Audit (every order), Unit check
- Buttons: Check again | Advanced tester | Run now | Check | Why? | Retry deduction
- Problem lists: ORDER | TYPE | TIME | AMOUNT | actions


## Purchasing

### Purchase Orders
- Path: /inventory/purchase-orders
- Purpose: Bulk stock purchases and restocking.
- Cards: Total POs | Draft | Received | Total Value
- Filters and tabs: Search PO number, product or SKU | Status | Supplier | Date
- Buttons: Refresh | Export PDF | Create PO
- PO table: PO Number | Date | Supplier | Purchaser | Items | Total Amount | Status | Payment | Actions

### Purchase Returns
- Path: /inventory/purchase-returns
- Purpose: Return received goods to suppliers.
- Cards: Total Returns | Total Returned | Credit Notes | Cash Refunds
- Filters and tabs: Date | Search | Type (Credit Notes, Cash Refunds)
- Buttons: New Return

### Purchase Price History
- Path: /inventory/purchase-prices
- Purpose: What was actually paid for each item next to the average cost.
- Filters and tabs: Date (Last 30 Days) | Search | All items or Needs a look only | Sort (needs a look, name, most spent, biggest difference)
- Buttons: Price shown: Average | Refresh | CSV

### Purchasers
- Path: /inventory/purchasers
- Purpose: People who do the buying, named on each purchase order.
- Cards: Purchasers | Active | Linked to staff
- Filters and tabs: Search by name or phone | Active, Retired, All
- Buttons: Add Purchaser
- Note: Screenshot was lost in a timeout. Text was captured.


## Suppliers

### Suppliers
- Path: /supplier
- Purpose: Supplier list with balance badges (To Pay, To Receive, Settled).
- Cards: Total Suppliers | Active | Purchases
- Filters and tabs: Search suppliers
- Buttons: Export CSV | Import CSV | Add Supplier
- Suppliers table: Supplier | Phone / Email | Address | Balance | Status | Items | Purchases | Actions

### Supplier Ledger
- Path: /ledgers/supplier
- Purpose: All supplier transactions and balances.
- Cards: Total Opening Balance | Total Purchases | Total Payments | Net Balance
- Filters and tabs: Tabs: Transaction Ledger, Aging Summary | Supplier | Type | Date
- Buttons: Refresh | Export PDF | Export CSV | Add Adjustment
- Note: No entries today, so the ledger headings were not visible.

### Supplier Insights
- Path: /supplier/insights
- Purpose: Purchases and payment history per supplier.
- Cards: Total Suppliers | Total Purchased | Total Paid | Outstanding | Top Supplier | With Balance
- Filters and tabs: Search | Sort (Total Purchased, Outstanding, Total Paid, Name)
- Buttons: Refresh | open a supplier row
- Insights table: SUPPLIER | POS | PURCHASED | PAID | BALANCE (LIFETIME) | LAST PURCHASE

### Supplier Payments
- Path: /ledgers/payments
- Purpose: Record and manage payments to suppliers.
- Cards: Total Payments | This Month | Pending Settlement
- Filters and tabs: Search | Method | Supplier | Status (Active, Reversed) | Date
- Buttons: Refresh | Export CSV | Add Payment


## Customers

### Customers
- Path: /customers
- Purpose: Customer list with khata number, source and approval status.
- Cards: Total customers
- Filters and tabs: Tabs: Customers, Groups, Duplicates | Search (khata no, name, phone, email, company) | All, Active, Pending approval, Deactivated | Source (In-store, Online)
- Buttons: Delete All | Import CSV | Add Customer
- Customers table: Khata No. | Customer | Phone / Email | Address | Source | Balance | Credit Limit | Status | Actions

### Customer Insights
- Path: /customers/insights
- Purpose: Purchase history, loyalty and order analytics per customer.
- Filters and tabs: Search | Sort (Net Spent, Total Orders, Loyalty Points, Name)
- Buttons: Refresh
- Note: NOT LOADED. Still showed 0 customers after a reload and a 60 second wait.

### Customer Payments
- Path: /ledgers/customer-payments
- Purpose: Money received from customers against their khata.
- Cards: Total Collected | Payments | Customers Paid
- Filters and tabs: Tabs: Received from customers, Paid to customers | Date | Payment method | Search
- Buttons: Export CSV | Pay to Customer | Record Payment
- Payments table: DATE | PAYMENT # | CUSTOMER | METHOD | REFERENCE | COLLECTED BY | AMOUNT

### Customer Account Notifications
- Path: /customer-account
- Purpose: WhatsApp templates and sending for khata bills.
- Filters and tabs: Tabs: Templates, Manual Send, Bulk Send, Send Logs
- Buttons: Save Settings | Preview
- Switches: Use Customer Account Notifications | Auto-send on Account Payment | Include Receipt Image | Include Logo on Images
- Template variables: customer_name | phone | order_number | order_total | subtotal | order_items | discount | service_charge | loyalty_points | previous_balance | new_balance | order_date | business_name

### Customer AR Aging
- Path: /reports/customer-aging
- Purpose: Outstanding receivables aged by oldest unpaid charge.
- Cards: Total Due | Current (0-30) | 31-60 days | 61-90 days | 90+ days
- Filters and tabs: Search khata no, customer or phone
- Buttons: Refresh | Export CSV
- Note: NOT LOADED. The table spinner was still running after a reload and a 60 second wait.


## Staff

### Cashiers Management
- Path: /cashiers/management
- Purpose: Cashiers with role, sessions and access.
- Cards: Total Cashiers | Active | Sessions
- Filters and tabs: Search by name, phone or email
- Buttons: Export CSV | Add Cashier | Manage Access | View | Edit | Delete
- Cashiers table: Cashier Info | Contact Details | Role | Sessions | Created | Access | Actions

### Cashier Sessions
- Path: /cashiers/sessions
- Purpose: All cashier login sessions.
- Cards: Total Sessions | Active | Ended | Cashiers
- Filters and tabs: Search | Status | Settlement (Pending, Settled) | Cashier | Date | Sort by Login, Logout or Duration
- Buttons: Reset | Export CSV | View | End session
- Sessions table: Cashier | Login Time | Logout Time | Duration | Status | Settlement | Actions

### Order Takers
- Path: /order-takers
- Purpose: Staff who take walk-in orders.
- Cards: Total | Active | Inactive
- Filters and tabs: Tabs: Management, Daily Report | Search
- Buttons: Export CSV | Add Order Taker | Manage Access | View | Edit | Delete
- Order takers table: Name | Phone | Email | Status | Last Login | Access | Actions

### Admin Staff
- Path: /staff
- Purpose: Admin panel accounts and permissions.
- Cards: Total Staff | Active | Inactive
- Filters and tabs: Tabs: Staff Members, Manage Access | Search
- Buttons: Add Staff | Manage Access | View | Edit | Sign out of all devices | Delete
- Staff table: Name | Email | PHONE | Status | Last Login | ACCESS | ACTIONS


## Finance

### Finance Dashboard
- Path: /finance
- Purpose: Payment accounts overview and recent activity.
- Cards: Total Balance (All Accounts) | Today In | Today Out | Orders | Expenses | Supplier Pays | Transfers | one card per account
- Buttons: Manage Accounts | Refresh | View All
- Recent Activity: Description | Account | Date | Amount | Balance

### Payment Accounts
- Path: /finance/accounts
- Purpose: Cash, wallet, bank and custom accounts with balances.
- Cards: Total Balance (All Accounts) | balance per account
- Buttons: Payment Methods | Transfer | Deposit | Withdraw | Add Entry | Verify | Reset | New Account | Ledger

### Combined Ledger
- Path: /finance/combined-ledger
- Purpose: All payment account transactions in one view, by business hours.
- Cards: Total Balance | Total In | Total Out | Net Change | Order Payments (Ledger) | Paid Orders (POS) | Ledger minus Orders | Check Duplicates & Integrity
- Filters and tabs: Date | Account | Cashier | Type | Search
- Buttons: PDF | Breakdown | Refresh
- Ledger: DATE & TIME | ACCOUNT | DESCRIPTION | TYPE | IN (+) | OUT (-) | ACC. BAL.

### Journal Voucher
- Path: /finance/general-voucher
- Purpose: Debit and credit any ledger.
- Cards: Vouchers | Total posted | Reversed
- Filters and tabs: Date | Kind (Journal, Paid to customers, Reversal vouchers, Reversed) | Search
- Buttons: New Voucher

### Chart of Accounts
- Path: /finance/chart-of-accounts
- Purpose: Accounts grouped as Asset, Liability, Equity, Revenue, Expense.
- Cards: Total Opening Balance per group
- Filters and tabs: Search accounts | Type
- Buttons: Add Account
- Account row: Code | Name | System badge | Sub type | Opening balance | Debit or Credit

### Fixed Assets
- Path: /finance/assets
- Purpose: Fixed assets and depreciation.
- Cards: Total Assets | Total Value | Depreciation
- Filters and tabs: Search | Category
- Buttons: Add Asset

### Liabilities
- Path: /finance/liabilities
- Purpose: Loans, credit lines and payment schedules.
- Cards: Total Liabilities | Outstanding | Total Paid | Interest Paid
- Filters and tabs: Search | Type | Status
- Buttons: Add Liability

### Equity
- Path: /finance/equity
- Purpose: Capital contributions, drawings and partner equity.
- Cards: Total Transactions | Contributions | Withdrawals | Net Equity
- Filters and tabs: Search | Type
- Buttons: Add Transaction

### Financial Statements
- Path: /finance/balance-sheet
- Purpose: Statement of Financial Position with expandable lines.
- Filters and tabs: Tabs: Balance Sheet, Income Statement, Cash Flow
- Buttons: Balance Sheet PDF | Refresh
- Balance sheet: Assets (non-current, current: Inventory, Accounts Receivable, Advances to Suppliers, Advances to Employees, Cash & Cash Equivalents) | Equity | Liabilities

### Trial Balance
- Path: /finance/trial-balance
- Purpose: Debit and credit balances from live data.
- Cards: Total Debit | Total Credit | Owner's Equity (derived) | Net Profit (period)
- Filters and tabs: Date (This Month)
- Buttons: Download PDF | Refresh
- Trial balance: ACCOUNT | DEBIT | CREDIT


## Payroll

### Payroll Overview
- Path: /payroll
- Purpose: Payroll home with runs and advances.
- Cards: Total Employees | Pending Advances | This Month's Payroll | Outstanding Advances
- Buttons: Sync to Expenses | Run Payroll | Quick Links
- Sections: Recent Payroll Runs | Pending Advances | Quick Links (Employees, Advances, Run Payroll, Ledger, Settings)

### Payroll Employees
- Path: /payroll/employees
- Purpose: Employees, departments and salary components.
- Cards: Total Employees | Active | Monthly Payroll | Inactive
- Filters and tabs: Tabs: Employees, Salary Components, Departments | Search (name, designation, CNIC) | Department
- Buttons: Import CSV | Add Employee | Edit | Delete
- Employees table: Name | Contact | Designation | Department | Base Salary | Status | Actions

### Salary Advances
- Path: /payroll/advances
- Purpose: Advance requests and approvals.
- Cards: Total Pending | Outstanding | Repaid This Month | Total Given (All Time)
- Filters and tabs: Search | All, Pending, Approved, Rejected, Repaid
- Buttons: Reset All | New Advance | View | Record Repayment | Delete
- Advances table: Employee | Amount | Reason | Status | Repayment | Outstanding | Requested | Actions

### Run Payroll
- Path: /payroll/run
- Purpose: Generate runs, add bonuses or tips, and pay employees.
- Buttons: Generate Payroll
- Note: No runs exist. Generate was not pressed.

### Payroll Ledger
- Path: /payroll/ledger
- Purpose: Employee ledger of salary, advances and repayments.
- Cards: Advance Balance (all staff) | Advances Given | Advances Repaid | Total Salary Paid
- Filters and tabs: Employee | Period | Transaction Type (Wage Earned, Salary Paid, Unpaid Absence, Late Fine, Payslip Deduction, Advance Given, Advance Repaid, Advance Reversed, Adjustment Credit, Adjustment Debit)
- Buttons: Export CSV | Export PDF
- Ledger: Employee | Date & Time | Type | Notes / Description | Debit | Credit

### Fingerprint Attendance
- Path: /attendance
- Purpose: Attendance, enrollment and tracking from a fingerprint kiosk.
- Cards: Total scans | Currently in | Checked out | Not checked in | Late
- Filters and tabs: Tabs: Today, Sessions, Scan Log, Ledger, Enrolled, Reports, Leave, Holidays, Employee Rules, Defaults | Search
- Buttons: Refresh

### Payroll Reports
- Path: /payroll/reports
- Purpose: Monthly summaries and employee breakdowns.
- Cards: Base Salary | Gross Salary | Deductions + Advances | Net Payroll
- Filters and tabs: Payroll Run | Department | Search Employee
- Buttons: Download PDF

### Payroll Settings
- Path: /payroll/settings
- Purpose: Salary calculation rules.
- Buttons: Save Settings
- Settings: Salary Calculation Method (Actual Calendar Days or Fixed Divisor 26) | Fingerprint Attendance (require fingerprint to close shift) | Advance Recovery


## Reports

### Business Overview
- Path: /reports/dashboard
- Purpose: Reports home with today's numbers against yesterday.
- Cards: Today's Revenue (vs yesterday) | Today's Orders | Gross Margin and gross profit | Active Customers | Avg Order Value | Active Staff | Completed | Pending/Cancelled | This Week vs Last Week | This Month vs Last Month | Business Health Score (Revenue Growth, Gross Margin, Low Stock, Order Volume)
- Buttons: Refresh | Quick Access tiles to each report
- Lists: Top Selling Products (Last 7 Days) | Recent Orders | Low Stock Alerts | Pending Payments
- Quick access tiles: Sales | Financial | Inventory | Customer | Customer Ledger | Staff | Operations

### Grand Report
- Path: /reports/grand
- Purpose: Complete sales breakdown by payment method.
- Cards: Total Sales | one card per method with orders and share (Cash, JazzCash, EasyPaisa, Bank Transfer, Account, each bank) | Unpaid | Complimentary
- Filters and tabs: Date
- Buttons: Refresh | PDF
- Payments Received (Customer Accounts): DATE | CUSTOMER | METHOD | NOTE | AMOUNT
- Daily Sales Breakdown: DATE | CASH | JAZZCASH | EASYPAISA | BANK | ACCOUNT | UNPAID | TOTAL
- Charts and blocks: Sales by Payment Method | Payment Distribution | Order Breakdown (Counted in Sales, Still Open, Complimentary, Cancelled) | By Order Status

### Sales Reports
- Path: /reports/sales
- Purpose: Sales analysis and product performance.
- Cards: Total Revenue | Total Orders (unique customers) | Avg Order Value | Items Sold (products, deals)
- Filters and tabs: Date
- Buttons: Refresh | PDF | CSV
- Charts: Daily Sales Trend | Hourly Sales Distribution | Orders by Type | Payment Methods
- Top Selling Products: # | Product | Qty | Revenue
- All Products Sold: Product | Qty | Revenue
- All Deals Sold: Deal | Qty | Revenue

### Sales Calendar
- Path: /reports/sales-calendar
- Purpose: Month at a glance. Every day is a business day (06:01 to 02:01).
- Cards: Total Sales (best day, open or unpaid) | Total Orders (avg per order) | Expenses + Payorders | Finance Net (Month) | Available Balance
- Filters and tabs: Previous and next month
- Buttons: Refresh | click a day
- Day cell: Date | Open orders badge | Sales | Orders count | colour scale low to high | TODAY marker

### Financial Reports
- Path: /reports/financial
- Purpose: P&L, expenses, receivables aging and tax.
- Cards: Total Sales (incl. tax) | Total Expenses | COGS | Net Profit and margin
- Filters and tabs: Date
- Buttons: Refresh | PDF | CSV
- Profit & Loss Statement: Total Sales | Less sales tax | Revenue (net) | COGS | Wastage | Gross Profit | General Expenses | Total Operating Expenses | Net Profit
- Charts: Daily Profit/Loss Trend | Expenses by Category | Sales by Payment Method | Receivables Aging (Current, 31-60, 61-90, 90+)
- Customer Receivables (Khata): CUSTOMER | KHATA # | OWED NOW | OVER 30 DAYS | OVER 90 DAYS
- Expense Breakdown by Category: # | CATEGORY | AMOUNT | % OF TOTAL
- Orders COGS Breakdown: ORDER | DATE | TYPE | REVENUE | KITCHEN | RECIPE | OTHER | TOTAL COGS | PROFIT | MARGIN

### Product & Deal Reports
- Path: /reports/products
- Purpose: Products and deals sold with inventory usage.
- Cards: Products Sold | Product Revenue | Deals Sold | Deal Revenue | Sales by Category chips
- Filters and tabs: Date | Order Taker | Cashier | Category | Tabs: Products, Deals | Search | Sort (Most Sold, Least Sold, Highest Revenue, Lowest Revenue)
- Buttons: Refresh | PDF | View inventory per row
- Products table: # | NAME | QTY SOLD | ORDERS | REVENUE | AVG PRICE | % OF TOTAL | INVENTORY

### Category Report
- Path: /reports/categories
- Purpose: Sales and performance by category.
- Cards: Total Revenue | Items Sold | Categories | Avg Revenue/Category
- Filters and tabs: Date | Combine categories chips (All, None)
- Buttons: Refresh | PDF
- Charts: Revenue by Category (bars) | Revenue Share
- Category table: # | CATEGORY | ITEMS SOLD | REVENUE | % SHARE | PRODUCTS

### Order Taker Reports
- Path: /reports/order-takers
- Purpose: Order taker performance and sales attribution.
- Cards: Total Order Takers | Active This Period | Total Sales | Total Orders | Avg Order | Service Charges | Total Discounts Given | No Service Charge | Discount Rate
- Filters and tabs: Date | Category
- Buttons: PDF | CSV | Refresh
- Charts: Sales by Category chips | Sales by Order Taker | Order Type Distribution
- Order Taker Performance: # | ORDER TAKER | COMPLETED | PENDING | CANCELLED | TOTAL SALES | SERVICE CHARGE | AVG ORDER | STATUS
- Discount Analysis by Order Taker: ORDER TAKER | DISCOUNTED ORDERS | TOTAL ORDERS | DISCOUNT % | TOTAL DISCOUNT | GROSS SALES | NET SALES | IMPACT
- Service Charge Analysis: ORDER TAKER | ORDERS W/ SVC CHARGE | ORDERS W/O SVC CHARGE | TOTAL ORDERS | COVERAGE | SVC CHARGE COLLECTED | STATUS

### Cashier Reports
- Path: /reports/staff
- Purpose: Cashier performance, sessions and sales.
- Cards: Total Staff | Active Staff | Total Sales | Total Orders | Avg Order
- Filters and tabs: Date
- Buttons: PDF | CSV | Refresh
- Charts: Top 10 Staff by Efficiency | Session Activity Trend
- Cashier Performance: RANK | CASHIER | ROLE | ORDERS | TOTAL SALES | AVG ORDER | SESSIONS | TOTAL HOURS | ORDERS/HOUR | STATUS

### Cashier Till Report
- Path: /reports/cashier-till
- Purpose: Who rang the orders up and who is holding the money.
- Cards: ORDERS TAKEN | COLLECTED IN PERIOD | STILL UNPAID | IN TILLS NOW
- Filters and tabs: Date | Collected by or Created by | Show idle cashiers
- Buttons: Refresh | Go to Day-End Settlement
- Till table: CASHIER | ORDERS | COLLECTED | LAST SETTLED

### Customer Reports
- Path: /reports/customers
- Purpose: Loyalty and behaviour (per the Business Overview tile).
- Note: NOT LOADED. Tried again on the second pass with reloads and waits of over two minutes. The page keeps loading order history and never finishes on this account.

### Customer Ledger
- Path: /reports/ledger
- Purpose: Unpaid balances and payment history per customer.
- Cards: Total Outstanding | Customers with Due | Unpaid Orders | Total Customers
- Filters and tabs: Tabs: Customer Ledger, Unpaid Orders | Search khata no, name or phone
- Buttons: Refresh | Export PDF | View Ledger
- Ledger table: CUSTOMER | PHONE | OUTSTANDING | STATUS | LAST PAYMENT | ACTION

### Operations Reports
- Path: /reports/operations
- Purpose: Delivery, tables and supplier balances.
- Cards: Total Deliveries | Table Occupancy | Order Status (cancelled)
- Filters and tabs: Date (Last 30 Days)
- Buttons: PDF | CSV | Refresh
- Charts: Order Status Distribution | Top 5 Delivery Boys by Revenue
- Delivery Boy Performance: DELIVERY BOY | TOTAL | COMPLETED | SUCCESS RATE | REVENUE | AVG ORDER | STATUS
- Table Performance: TABLE | ORDERS | REVENUE | STATUS
- Supplier Outstanding Balances: SUPPLIER | PURCHASES | PAYMENTS | BALANCE

### Cancelled & Modified Orders
- Path: /reports/order-changes
- Purpose: Every order cancelled, reopened or edited, who did it and what changed.
- Cards: Cancelled (value lost) | Modified | Reopened | Net Impact | Most Active
- Filters and tabs: Search | Staff | Order type | Event (Cancelled, Modified, Items added, Items removed or reduced, Reopened, Status / Payment, No Change) | Date
- Buttons: PDF | CSV | Refresh
- By Staff Member: STAFF | CANCELLED | MODIFIED | REOPENED | NET IMPACT
- By Order Type: ORDER TYPE | CANCELLED | MODIFIED | REOPENED | TOTAL EVENTS | VALUE LOST
- Event Log: WHEN | ORDER | PUNCHED / COMPLETED | CHANGED BY | EVENT | DETAIL | IMPACT
- Other block: Top Cancellation Reasons

### Delivery Riders Reports
- Path: /reports/delivery-riders
- Purpose: Delivery performance, fees and rider efficiency.
- Cards: Total Riders | Active Riders | Total Deliveries | Completed | Order Value | Delivery Fees
- Filters and tabs: Date | Rider | Status
- Buttons: PDF | CSV | Refresh
- Rider Performance: RANK | RIDER | TOTAL | COMPLETED | PENDING | CANCELLED | ORDER VALUE | DELIVERY FEES | SUCCESS | ACTIONS

### Voucher Performance
- Path: /reports/vouchers
- Purpose: What voucher campaigns cost, earned and where they fail.
- Cards: Redemptions | Discount given | Revenue moved | Net revenue | Discount ratio | Reversed | Personal code lifecycle (Codes made, Sent, Redeemed, Cancelled, Still usable, Expired unused, Redemption rate)
- Filters and tabs: Date (Last 30 Days) | Voucher type (Personal, Public) | Batch | Search
- Buttons: Refresh | CSV | PDF
- Charts and blocks: Discount given per day | Redeemed vs failed attempts | Why redemptions failed | Who is applying vouchers
- Batch performance: BATCH | OFFER | MADE | SENT | USED | RATE | DISCOUNT | REVENUE | AVG BASKET
- Redemption ledger: WHEN | CODE | BATCH | ORDER | CUSTOMER | CASHIER | DISCOUNT | ORDER TOTAL | STATUS

### Loyalty Points Report
- Path: /reports/loyalty
- Purpose: What the programme gave, what came back and what is still owed.
- Cards: Points issued | Taken back | Net issued | Points redeemed | Redemption rate | Discount given | A point is worth | Points outstanding | Estimated liability | Never redeemed | Orders in range | Orders that earned | Attach rate | Sales that earned | Programme cost
- Filters and tabs: Business day range | Movement (Earned, Adjusted, Redeemed, Reversed, Restored) | Search
- Buttons: Refresh | CSV | PDF
- Note: No loyalty activity, so the ledger table was not shown.

### Regular Discount Report
- Path: /reports/regular-discounts
- Purpose: What automatic returning-customer rewards cost and whether they brought people back.
- Cards: Rewards given | Total reward | Share of orders | Cost of the scheme | On rewarded bills | Came back after | Typical return gap | Rewarded more than once | Average time away | Avg rewarded ticket
- Filters and tabs: Business day range | Tier | Search
- Buttons: Refresh | CSV | PDF
- Note: No tiers configured, so the table was not shown.

### Membership Card Report
- Path: /reports/membership-cards
- Purpose: What the cards gave away and to whom.
- Cards: Card discount given | Orders with a card | Card holders who used it | Average per order | Effective discount | Cancelled card orders
- Filters and tabs: Period | Card | Search | Tabs: Overview, By card, By customer, Orders, Card holders
- Buttons: Refresh | CSV | PDF
- By card: CARD | LIVE HOLDERS | USED BY | ORDERS | CARD DISCOUNT | SHARE | SALES | AVG / ORDER
- Chart: Card discount per business day

### AI Pricing Analysis
- Path: /reports/ai-pricing
- Purpose: AI pricing insights for the menu.
- Filters and tabs: Date Range
- Buttons: Analyze Pricing
- Note: Not run, because running it is an action.


## Riders

### Delivery Boy Management
- Path: /deliveryboy
- Purpose: Riders and delivery history.
- Cards: Total | Active | Deliveries
- Filters and tabs: Search (name, phone, email, vehicle) | Status | Date
- Buttons: Export CSV | Add Rider | View | History | Assign | Edit | Delete
- Riders table: Delivery Boy Info | Contact Details | Address | Vehicle Info | Deliveries | Total Charges | Status | Actions

### Rider Vault
- Path: /deliveryboy/vault
- Purpose: Company cash riders are holding.
- Cards: Out With Riders | Issued | Returned | Spent | Adjustment | holding per rider
- Filters and tabs: Date | Search riders | Show riders holding nothing
- Buttons: Manage Riders | Adjust | Spend | Return | Issue Cash | Accounts

### Rider App
- Path: /deliveryboy/rider-app
- Purpose: Lets tills show what riders report on deliveries.
- Buttons: Show rider status on delivery orders toggle
- Rider statuses: Picked up | On the way | Arrived | Delivered | Failed


## Tables

### Tables Management
- Path: /tables
- Purpose: Restaurant tables and seating.
- Cards: Total Tables | Available | Occupied | Total Capacity
- Filters and tabs: Search | Status (Available, Occupied, Reserved, Maintenance) | Location | Grid or list view
- Buttons: Add Table | Export | Edit | Delete
- Table card: Number | Name | Status | Seats | Location


## Settings

### Store Settings
- Path: /settings
- Purpose: All store settings behind one left menu.
- Buttons: Save
- General: Language | Currency & Region
- Store: Store Profile | Store Management | Business Hours
- Point of sale: Order Taker | Customer Required | Customer Fields | Order Behavior | POS Notifications | KDS Alerts | KDS History | Barcode Scanning | Areas | Product Add-ons | Estimates | Pending Order Reminder | Receipt Branding | Print Server | App Updates
- Charges & tax: Service Charge | Delivery Charge | PRA e-IMS
- Inventory: Sections | Stock Alerts | Reset Stock
- Security & cash: Change Password | Signed-In Devices | Expense & Report PIN | Cashier PIN | Cashier Drawer
- Note: Reset Stock was not opened on purpose. Change Password fields were not read.

### Payment Methods
- Path: /settings/payment-methods
- Purpose: Payment methods available to accounts.
- Buttons: Click to add | Hover to remove
- Groups: System Default Methods (Cash, EasyPaisa, JazzCash, Bank) | Added Methods | Available Methods (mobile wallets, bank accounts)

### Plan & Billing
- Path: /settings/plan
- Purpose: Subscription, add-ons and plan comparison.
- Cards: Current plan | Cashier limit | Monthly price | Expiry
- Buttons: Refresh | Call Support | Message Support
- Add-ons: WhatsApp Bot | Daily WhatsApp Reports | Priority Support | FBR ePOS Integration | Owner Mobile App
- Other blocks: Compare Plans | Extra Branch Pricing

### WhatsApp Settings
- Path: /whatsapp-settings
- Purpose: WhatsApp connection, auto-send and templates.
- Filters and tabs: Tabs: Connection, Auto-Send, Templates, Advanced, WhatsApp API
- Buttons: Save Settings | Connect | Reset

### Website Config
- Path: /website-config
- Purpose: Online ordering website settings.
- Buttons: Save Changes
- Storefront: Store Identity | Theme | Pages | Menu Slider | Documents | Footer
- Business: Availability | Customer Sign-ups | Location | Branches | Delivery | Pricing
- Reach: Contact | Social Media | WhatsApp | Instagram | SEO
- Advanced: Mobile App | System

### Notifications
- Path: /notifications
- Purpose: Inventory alerts.
- Filters and tabs: All | Unread | Stock Alerts | Expiry Alerts | Pagination
- Buttons: Clear All | Delete
- Alert card: Title | Item | SKU | Stock | Severity badge | Time

### Loyalty Points
- Path: /loyalty
- Purpose: Loyalty rules, customer points and redemptions.
- Cards: Active Rules | Customers with Points | Total Points Issued | Total Points Redeemed
- Filters and tabs: Tabs: Loyalty Rules, Customer Points, Points History, Redemption Options | Search | Rule status
- Buttons: Points report | Create Rule

### Regular Discounts
- Path: /loyalty/regular-discounts
- Purpose: Automatic rewards for returning customers by tier.
- Cards: Active tiers | With limits | Blocked customers
- Filters and tabs: Block a customer search
- Buttons: Report | New tier

### Membership Cards
- Path: /loyalty/membership-cards
- Purpose: Card types with an automatic discount at the till.
- Cards: Active card holders | Expiring in 30 days | Card types on | Card discount this month
- Filters and tabs: Tabs: Card holders, Card types, Ready-made cards | Search | Card | Live, Expiring soon, Expired, Suspended, Cancelled, All
- Buttons: Report | New card type | Assign card to customer

### Vouchers
- Path: /vouchers
- Purpose: Discount code batches, personal or public.
- Cards: Codes | Sent | Times used
- Buttons: New Batch

### Customer Reviews
- Path: /reviews
- Purpose: Ratings and comments from tablet and website.
- Cards: Total Reviews | Reviewed | Avg Rating | 5-Star | 1-Star
- Filters and tabs: Tabs: All Reviews, Tablet Reviews, Website Reviews | Search | Rating | Order type
- Buttons: Refresh
- Reviews table: CUSTOMER | ORDER | TYPE | SOURCE | RATING | COMMENT | DATE

### Customer Feedback
- Path: /feedback
- Purpose: Table QR that opens Google reviews or a private feedback form.
- Filters and tabs: When a customer scans: Off, Google review, Simple feedback | List: All, New, Complaints, Suggestions, Compliments, Resolved
- Buttons: Save | Copy link | Image (PNG) | Thermal 80mm | PDF | Print | Card layout (1, 4 or 9 per page)

### Audit Logs
- Path: /audit-logs
- Purpose: Every create, update and delete in the admin panel. Append only.
- Cards: Result count
- Filters and tabs: Tabs: Activity Log, Search Insights | Search | Period | Actor | Action | Entity
- Buttons: Export CSV | Refresh | Reset
- Log table: WHEN | ACTOR | ACTION | ENTITY | IDENTIFIER | NOTES


## Detail views

### Supplier details (side drawer)
- Path: /supplier/insights (click a supplier row)
- Purpose: Opens from the right. Header shows supplier name, contact, phone and since date.
- Cards: Purchased | Paid | Balance | Purchase Orders | Last purchase date | Last payment date
- Filters and tabs: Tabs with counts: Ledger | Purchases | Payments
- Buttons: Close
- Ledger tab: DATE | TYPE | DEBIT | CREDIT | BALANCE | REFERENCE
- Purchases tab: PO # | DATE | STATUS | ITEMS | DISCOUNT | TOTAL
- Payments tab: DATE | REFERENCE | METHOD | AMOUNT | NOTES

### Customer ledger statement
- Path: /reports/ledger (View Ledger)
- Purpose: Full page for one customer. Header shows khata number, name and phone.
- Cards: NET OUTSTANDING (To Receive badge) | CREDIT LIMIT | LAST PAYMENT (amount and date)
- Buttons: Back to Customer Overview | Adjust | Record Payment | PDF | CSV
- Ledger Statement: DATE | DESCRIPTION | ORDER # | COLLECTED BY | DEBIT (DR) | CREDIT (CR) | BALANCE

### Customer Ledger: Unpaid Orders tab
- Path: /reports/ledger (Unpaid Orders tab)
- Purpose: Every unpaid order with days overdue, a total row and pagination.
- Filters and tabs: Pagination (15 per page)
- Buttons: View Ledger
- Unpaid orders: ORDER # | CUSTOMER | PHONE | ORDER DATE | DAYS OVERDUE | ORDER TOTAL | PAID | AMOUNT DUE | STATUS | ACTION

### Product inventory used (popup)
- Path: /reports/products (View on a row)
- Purpose: Popup for one product in the chosen period, listing the inventory it used.
- Cards: Qty Sold | Orders | Revenue | COGS | Profit | Margin
- Buttons: PDF | Close
- Note: The product opened had no linked inventory, so the deductions table was empty.

### Stock card (side drawer)
- Path: /inventory/stock (click an item)
- Purpose: One item's movements. Header shows SKU, unit and average cost, with a chip per section showing its quantity.
- Cards: Opening | In | Out | Closing
- Filters and tabs: This section or All sections | Date | Chips with counts: Everything, Sold, Sale reversed, Received, Transfers, Wastage, Adjustments | Newest first
- Buttons: Reload | CSV | Full ledger | Close
- Movements: DATE | TYPE | IN / OUT | BALANCE | DOCUMENT | DISH | WHO | REASON / NOTES

### Customers: Groups and Duplicates tabs
- Path: /customers (Groups, Duplicates)
- Purpose: Groups lists customer groups with member counts. Duplicates groups customers sharing a phone and suggests which one to keep.
- Filters and tabs: Pagination (25 per page)
- Buttons: New Group | Merge | Merge & delete
- Duplicate group: Phone | customer count | khata no and name | Suggested Keep badge | source | orders and last order date | khata after merge

### Cashier details (popup)
- Path: /cashiers/management (View)
- Purpose: Read-only popup for one cashier.
- Cards: Total Sessions | Active Sessions
- Buttons: Close | View Sessions
- Basic Information: Cashier Name | Phone | Email | Role | Status | Created At | Last Updated

### Order taker details and Daily Report tab
- Path: /order-takers (View, Daily Report)
- Purpose: View shows a small popup with name, status, phone and email. Daily Report splits each order taker's sales by payment method.
- Cards: Total Orders | Total Revenue | Staff Active
- Buttons: Close | Edit | Refresh | Export CSV
- Daily Report: ORDER TAKER | ORDERS | REVENUE | CASH | EASYPAISA | JAZZCASH | BANK | ACCOUNT | total row

### Deal product analysis
- Path: /products/deals (View)
- Purpose: Full page for one deal showing the products inside it.
- Buttons: Back | Add Products
- Note: The deal opened had no products, so the analysis table was empty.

### Customer details (popup)
- Path: /customers (click a customer name)
- Purpose: Popup for one customer. Header shows name, khata number, status and customer since date.
- Cards: Balance (Settled badge) | Credit limit | Orders | Total spent
- Buttons: Deactivate | Record Payment | Edit | Close
- Contact: PHONE | EMAIL | NAME ON WEBSITE/APP | COMPANY | DEPARTMENT | ADDRESS
- Activity: LAST ORDER | LAST PAYMENT | CUSTOMER SINCE | STATUS | SOURCE
- Other blocks: SAVED ADDRESSES | GROUPS

### Rider details and delivery history
- Path: /deliveryboy (View, History)
- Purpose: View shows a details sheet. History lists that rider's delivery orders. Row buttons are: active toggle, View, History, Live location, Edit, Delete.
- Cards: Total Assigned Deliveries | Completed Deliveries | Total Delivery Charges Earned | Completion Rate
- Filters and tabs: History filters: Date | Status (Pending, Preparing, Ready, Completed, Cancelled)
- Buttons: Close | View Order
- Basic Information: Name | Vehicle Type | Status | Address
- Delivery History: ORDER # | DATE & TIME | CUSTOMER | ORDER VALUE | DELIVERY CHARGE | STATUS | ACTIONS

### Admin staff details and Manage Access tab
- Path: /staff (View, Manage Access)
- Purpose: View shows name, status, email, phone, last login and created date. Manage Access asks you to pick a staff member, then set permissions.
- Buttons: Edit | Manage Access

### Sales Calendar day (popup)
- Path: /reports/sales-calendar (click a day)
- Purpose: One business day in full.
- Cards: TOTAL SALES | ORDERS | AVG ORDER | CASH IN HAND (DAY END)
- Buttons: Close | expand Finance Received
- Sales breakdown: Cash Sales | Bank / Card / Other | On Account (Khata) | Total Sales | Open / unpaid orders (not in sales) | Discounts Given
- Finance (money in / out): Expenses (recorded) | Payorders (suppliers) | Finance Received (ledger) | Finance Paid (ledger) | Finance Net (this day) | Opening Balance (day start) | Cash in Hand (Day End)
- Payment methods: One bar per method with its amount

### Financial Statements: Income Statement and Cash Flow tabs
- Path: /finance/balance-sheet (tabs)
- Purpose: Two more statements for the chosen period.
- Filters and tabs: Period (This Month)
- Buttons: PDF
- Income Statement: REVENUE: Total Sales incl. tax, By Payment Method, By Order Type, Less sales tax, Revenue (net) | COST OF SALES: COGS, Wastage, GROSS PROFIT, Gross Margin | OPERATING EXPENSES: Total Expenses | NET PROFIT and margin | INVENTORY PURCHASES & SUPPLIER PAYMENTS
- Cash Flow Summary: OPENING CASH | CASH INFLOWS (Manual Entry, Order Receipts, Total Inflows) | CASH OUTFLOWS (Total Outflows) | NET CASH MOVEMENT | CLOSING CASH (Opening + Net Movement)

### Inner tabs of report pages
- Path: (several pages)
- Purpose: Table headings of tabs that were only named in the first pass.
- Valuation: By category: CATEGORY | ITEMS IN STOCK | VALUE | SHARE | SHORT
- Valuation: Items: ITEM | SECTION | CATEGORY | QUANTITY | AVERAGE | VALUE
- Valuation: Cost of sales: SECTION | REVENUE | COST OF SALES | WASTE | TOTAL | FOOD COST % | TRANSFER IN + RECEIVED
- Consumption: By dish: DISH | ORDERS | INGREDIENTS | COST | PER ORDER | SHARE
- Consumption: By section: SECTION | ORDERS | LINES | COST | SHARE | Stock sheet link
- Consumption: By day: BUSINESS DATE | ORDERS | COST | PER ORDER | Stock sheet link
- Membership report: By customer: CUSTOMER | CARD | ORDERS | CARD DISCOUNT | SALES | LAST USED
- Membership report: Orders: DATE | ORDER | CUSTOMER | CARD | STATUS | SUBTOTAL | CARD DISCOUNT | TOTAL
- Cashier Till: Created by: CASHIER | ORDERS TAKEN | VALUE | CLOSED BY SELF | CLOSED BY SOMEONE ELSE | STILL OPEN
- Supplier Ledger: Aging Summary: SUPPLIER | CURRENT (<=30D) | 31-60 DAYS | 61-90 DAYS | 90+ DAYS | TOTAL PURCHASES | LAST PAYMENT
- Products report: Deals: # | NAME | QTY SOLD | ORDERS | REVENUE | AVG PRICE | % OF TOTAL
- Payroll Employees: Departments: Department | Description | Employees | Status | Actions
- Audit Logs: Search Insights: Top searches (Term, Searches, Led somewhere, Avg results) | Found nothing (Term, Times, Last seen) | Buried answers (Term, They picked, Avg position, Times) | Nothing fitted (Term, Times, Avg results) | Recent searches

### Inner tabs of setup pages
- Path: (several pages)
- Purpose: What each tab holds on the setup screens.
- Fingerprint: Sessions | Scan Log (Taps, Matched, Not recognised, Errors) | Ledger (month grid: Present, Late, Half Day, Absent, Paid Leave, Unpaid Leave, Holiday, Weekly Off) | Enrolled (Enrolled, Employees, Staff & Owner) | Reports (People with records, Days with a record, Total hours, Avg hours/day) | Leave | Holidays | Employee Rules | Defaults (Enable attendance rules, Default shift start, Thresholds, Late after)
- Loyalty Points: Customer Points | Points History (filters by movement, Export) | Redemption Options (Add Option)
- Membership Cards: Card types | Ready-made cards (Gold, Platinum, Student and more, Use this card, Design your own)
- WhatsApp Settings: Auto-Send (per order type) | Templates (preview, character count) | Advanced (Minimum delay, Maximum delay) | WhatsApp API (Business Account ID, Phone Number ID, Access token, Message templates, Send a test)
- Customer Account Notifications: Manual Send (Customer, Message) | Bulk Send (customers with outstanding balances) | Send Logs (customer, order, status, time)
- Payroll Employees: Salary Components (New Component) | Departments (New Department)

### Store Settings sections
- Path: /settings (each left menu item)
- Purpose: Fields inside each of the settings sections.
- Buttons: Save
- General: Language (English, Bahasa Indonesia) | Currency & Region (Country, Currency, Timezone, Preview)
- Store: Store Profile (Store Name, Primary Phone, Secondary Phone, Store Address) | Store Management (Linked Stores) | Business Hours (Business Day Starts At, Ends At)
- Point of sale: Order Taker (Require order taker on walk-in orders) | Customer Required (walk-in, takeaway, delivery) | Customer Fields (Gender, Category, Company name, Department, Roll no / Emp ID) | Order Behavior (Order Confirmation Popup, Direct Unpaid Orders, Payment Screen Opens On, Auto-Print by Order Type, Order Type Token Receipt) | POS Notifications (toasts) | KDS Alerts (New Order Sound, Order Timeout minutes, Timeout Alert Sound) | KDS History | Barcode Scanning | Areas (Use selling areas) | Product Add-ons | Estimates (quotations) | Pending Order Reminder (Enable, Look back) | Receipt Branding (Logo, QR Code, Paper Size, Show Logo, Show Loyalty Points, Print Business Name, Company Info, Footer) | Print Server (Mobile App Print Server, Desktop Computer IP Address) | App Updates (Automatic Updates)
- Charges & tax: Service Charge (Charge Type, Percentage Value) | Delivery Charge (Charge Type, Fixed Amount) | PRA e-IMS (Enable, Environment, POS ID, Access Code, Bearer Token, POS Counter Name, Branch Name, Default PCT Code, Tax Rates)
- Inventory: Sections (list with System and COGS Primary badges) | Stock Alerts (Low stock, Out of stock, Expiry)
- Security & cash: Signed-In Devices (My other devices, Everyone on this store, Admin Staff) | Expense & Report PIN (Current, New, Confirm, Require PIN on Expenses, Require PIN on Reports) | Cashier PIN (Order Update PIN, Confirm PIN, PIN Status) | Cashier Drawer (Enable Cashier Drawer System)

### Website Config sections
- Path: /website-config (each left menu item)
- Purpose: Fields inside each website section.
- Buttons: Save Changes
- Storefront: Theme (Classic, Modern) | Pages (Landing Page, Hero Heading, Hero Subtitle, Hero Background Image, Highlights, Scrolling band) | Menu Slider (up to 5 images) | Documents | Footer (Logo Container Shape, Background Color, Footer Width)
- Business: Availability (Order Types, Payment Methods, Store Status, Web Order Numbers Start At, Opening Time, Closing Time, Timezone, Different hours per day) | Customer Sign-ups (Approve new registrations, Forgot password, Guest orders, Customer details) | Location (Address, City, State, Country, Postal Code, Latitude, Longitude) | Branches | Delivery (Estimated Delivery Time, Estimated Pickup Time, Delivery Charge, Free Delivery Above) | Pricing (Currency Code, Currency Symbol, Tax Percentage, Delivery Fee, Minimum Order Amount)
- Reach: Contact (Support Phone, Support Email, WhatsApp Number) | Social Media (Facebook, Instagram, Twitter, TikTok) | WhatsApp (Chat Number, Button Label, First Message, Where It Sits) | Instagram (Reels strip, Heading, Handle, Subheading) | SEO (Meta Title, Meta Description)
- Advanced: Mobile App (App look, Maintenance Mode, Announcement, Push notifications, Category screen, Banner picture) | System (Maintenance Mode)

### Still not covered
- Path: (several pages)
- Purpose: What is left after the second pass.
- Not loaded: Customer Reports | Customer Insights | Customer AR Aging table
- Not opened: Purchase order detail (no purchase orders in the default period) | Recipe detail (row menu) | Payroll employee detail | Reset Stock section | Deduction Health audit tab | Orders chart view
- Note: The three customer analytics pages never finish loading. Everything else in this list needs a row menu or data that does not exist today.
