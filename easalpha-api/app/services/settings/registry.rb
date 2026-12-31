module Settings
  # SPEC "Settings and multi-outlet": a typed key-value store per outlet with a seeded default per key and a version
  # stamp each surface compares against. Keys are grouped exactly as the SPEC settings screens.
  module Registry
    Key = Struct.new(:key, :group, :screen, :type, :default, :label, :secret, keyword_init: true) do
      def to_h(value) = { key: key, group: group, screen: screen, type: type, label: label, value: secret ? (value.present? ? "set" : nil) : value, default: secret ? nil : default }
    end

    GROUPS = {
      "store" => "Store", "point_of_sale" => "Point of Sale", "charges_tax" => "Charges & Tax", "inventory" => "Inventory", "security_cash" => "Security & Cash"
    }.freeze

    # [key, group, screen, type, default, label, secret?]
    ROWS = [
      # ARFAPOS Store Settings (24 Dec 2026): the spec's General and Store fields. Keys marked "stored" are kept and shown
      # but nothing reads them yet; the settings screen says so under the control (STORED_ONLY in settings-screen.tsx).
      [ "store.language", "store", "Language", "string", "en", "Language of the admin and the till screens (stored; the screens stay in English for now)" ],
      [ "store.secondary_phone", "store", "Store Profile", "string", nil, "Secondary Phone printed on the receipt under the primary number" ],
      [ "store.address", "store", "Store Profile", "string", nil, "Store Address (stored; the receipt prints the branch address from Store Management)" ],
      [ "store.linked_stores", "store", "Store Management", "json", [], "Other store accounts managed from this dashboard" ],
      # Modules the owner switches on (off for a new business). Only the owner may change them.
      [ "modules.customer_accounts", "store", "Modules", "boolean", false, "Customer accounts (khata): sell on account, customer ledger, opening balances, adjustments and monthly bills" ],
      [ "modules.payroll", "store", "Modules", "boolean", false, "Payroll and wages: employees, attendance, advances, monthly salary and daily or weekly wages" ],
      [ "modules.canteen", "store", "Modules", "boolean", false, "Canteen (factory mess): fingerprint kiosk, meal sessions and daily plans, tokens for the counter, every meal on the worker's account" ],
      [ "canteen.payroll_deduction", "store", "Canteen", "boolean", true, "Take each worker's meals for the month off the payroll run and settle their account" ],
      [ "canteen.manual_lookup", "store", "Canteen", "boolean", true, "The kiosk may find a worker by name, phone or CNIC when the fingerprint reader fails" ],
      [ "canteen.print_token", "store", "Canteen", "boolean", true, "Print a token slip for every meal (the screen shows it either way)" ],
      [ "canteen.plans.auto_copy", "store", "Canteen", "boolean", true, "Publish each session's latest meal plan again on a day that has none (a draft someone started is left alone)" ],
      [ "khata.notify_each_sale", "store", "Customer Accounts", "boolean", true, "WhatsApp the customer each time an order is put on their account" ],
      [ "khata.notify_adjustments", "store", "Customer Accounts", "boolean", true, "WhatsApp the customer when their balance is adjusted or an opening balance is entered" ],
      [ "khata.monthly_bills.enabled", "store", "Customer Accounts", "boolean", false, "Send every customer who owes money their bill for last month on WhatsApp" ],
      [ "khata.monthly_bills.day", "store", "Customer Accounts", "integer", 1, "Day of the month the bills go out (1 to 28); each bill covers the previous month" ],
      [ "khata.monthly_bills.due_days", "store", "Customer Accounts", "integer", 10, "Days after the bill date the payment is due" ],
      [ "khata.monthly_bills.min_balance", "store", "Customer Accounts", "integer", 1, "Skip customers who owe less than this many rupees" ],
      [ "khata.monthly_bills.attach_pdf", "store", "Customer Accounts", "boolean", true, "Attach the bill as a PDF when a phone is linked by QR" ],
      [ "khata.overdue.remind_after_days", "store", "Customer Accounts", "integer", 0, "Days after the bill's due date to send a WhatsApp reminder; 0 never (off until the owner sets it)" ],
      [ "khata.credit_hold_days", "store", "Customer Accounts", "integer", 0, "Refuse new sales on account when a bill is this many days overdue; 0 never" ],
      [ "payroll.whatsapp.advance_paid", "store", "Payroll Notifications", "boolean", true, "WhatsApp the employee when an advance is paid" ],
      [ "payroll.whatsapp.wage_paid", "store", "Payroll Notifications", "boolean", true, "WhatsApp the employee when a daily or weekly wage is paid" ],
      [ "payroll.whatsapp.salary_paid", "store", "Payroll Notifications", "boolean", true, "WhatsApp the employee their payslip when the monthly salary is paid" ],
      [ "whatsapp.provider", "store", "WhatsApp", "string", "web", "web: a phone linked by scanning a QR code; cloud: the Meta Cloud API with credentials" ],
      [ "whatsapp.account.master_enabled", "store", "WhatsApp", "boolean", true, "Master toggle: off disables every WhatsApp send button everywhere" ],
      [ "whatsapp.account.auto_send_on_payment", "store", "WhatsApp", "boolean", true, "Send the account statement automatically when a customer pays on account" ],
      [ "whatsapp.account.receipt_image", "store", "WhatsApp", "boolean", false, "Attach the receipt as an image" ],
      [ "whatsapp.account.store_logo", "store", "WhatsApp", "boolean", true, "Print the store logo on images" ],
      # ARFAPOS WhatsApp Settings tabs (24 Dec 2026): Auto-Send per order type, Advanced delays, the WhatsApp API card.
      # Stored for the till and the sender; today the Meta credentials come from the server environment.
      [ "whatsapp.auto_send.dine_in", "store", "WhatsApp Auto-Send", "boolean", false, "Send the receipt automatically on dine-in orders (stored; not yet used by the till)" ],
      [ "whatsapp.auto_send.takeaway", "store", "WhatsApp Auto-Send", "boolean", false, "Send the receipt automatically on takeaway orders (stored; not yet used by the till)" ],
      [ "whatsapp.auto_send.delivery", "store", "WhatsApp Auto-Send", "boolean", true, "Send the receipt automatically on delivery orders (stored; not yet used by the till)" ],
      [ "whatsapp.auto_send.walk_in", "store", "WhatsApp Auto-Send", "boolean", false, "Send the receipt automatically on walk-in orders (stored; not yet used by the till)" ],
      [ "whatsapp.advanced.min_delay_seconds", "store", "WhatsApp Advanced", "integer", 2, "Shortest pause between two messages of a bulk send or campaign from a linked phone, in seconds" ],
      [ "whatsapp.advanced.max_delay_seconds", "store", "WhatsApp Advanced", "integer", 8, "Longest pause between two messages of a bulk send or campaign from a linked phone, in seconds" ],
      [ "whatsapp.api.business_account_id", "store", "WhatsApp API", "string", nil, "Business Account ID from Meta Business Manager (stored; the server environment holds the live credentials)" ],
      [ "whatsapp.api.phone_number_id", "store", "WhatsApp API", "string", nil, "Phone Number ID of the WhatsApp Business number (stored; the server environment holds the live credentials)" ],
      [ "whatsapp.api.access_token", "store", "WhatsApp API", "string", nil, "Access token for the Meta Cloud API (stored; the server environment holds the live credentials)", true ],
      [ "delivery.rider_status_on_orders", "store", "Rider App", "boolean", true, "Show the rider's reported status (Picked up, On the way, Arrived, Delivered, Failed) on delivery orders at the till" ],
      [ "notifications.low_stock", "store", "Notifications", "boolean", true, "Notify when an item falls below its minimum" ],
      [ "notifications.cash_short", "store", "Notifications", "boolean", true, "Notify the owner when a shift closes short" ],
      [ "notifications.big_void", "store", "Notifications", "boolean", true, "Notify the owner of large voids" ],
      [ "notifications.daily_summary", "store", "Notifications", "boolean", true, "Send the daily summary at close" ],
      [ "notifications.new_online_order", "store", "Notifications", "boolean", true, "Alert the POS when a website or app order arrives" ],
      [ "notifications.pending_customers", "store", "Notifications", "boolean", true, "Badge for online sign-ups waiting for approval" ],
      [ "marketing.regular_discounts.enabled", "store", "Regular Discounts", "boolean", true, "Apply recency tier discounts automatically at the till" ],
      [ "marketing.regular_discounts.blocked_customer_ids", "store", "Regular Discounts", "json", [], "Customers who never receive a regular discount" ],

      # Owner's ask of 8 Dec 2026 (docs/FLOWS.md): one till, many waiters. The till picks the waiter
      # (an Order Taker) on each order; these say which order types refuse to go without one. Off by default, so a
      # business that never asked keeps its flow.
      [ "pos.areas.enabled", "point_of_sale", "Areas", "boolean", false, "Use selling areas: counters with their own categories and staff (Products, Areas)" ],
      [ "pos.areas.sell_only_own_categories", "point_of_sale", "Areas", "boolean", false, "Sell only this area's categories: a till assigned to an area never shows the others" ],
      [ "pos.order_taker.required.dine_in", "point_of_sale", "Order Taker", "boolean", false, "A waiter (order taker) must be picked on dine-in orders" ],
      [ "pos.order_taker.required.takeaway", "point_of_sale", "Order Taker", "boolean", false, "A waiter (order taker) must be picked on takeaway orders" ],
      [ "pos.order_taker.required.walk_in", "point_of_sale", "Order Taker", "boolean", false, "A waiter (order taker) must be picked on walk-in orders" ],
      [ "pos.order_taker.required.delivery", "point_of_sale", "Order Taker", "boolean", false, "A waiter (order taker) must be picked on delivery orders" ],
      [ "pos.order_taker.print_through_desktop", "point_of_sale", "Print Server", "boolean", true, "Mobile App Print Server: order-taker tablets print through the desktop computer below" ],
      [ "pos.customer_required.walk_in", "point_of_sale", "Customer Required", "boolean", false, "A customer must be selected on walk-in orders" ],
      [ "pos.customer_required.dine_in", "point_of_sale", "Customer Required", "boolean", false, "A customer must be selected on dine-in orders" ],
      [ "pos.customer_required.takeaway", "point_of_sale", "Customer Required", "boolean", false, "A customer must be selected on takeaway orders" ],
      [ "pos.customer_required.delivery", "point_of_sale", "Customer Required", "boolean", true, "A customer must be selected on delivery orders" ],
      [ "pos.customer_fields", "point_of_sale", "Customer Fields", "json", %w[name phone address], "Details asked for when a customer is added" ],
      [ "pos.order_behavior.confirmation_popup", "point_of_sale", "Order Behavior", "boolean", true, "Show a confirmation popup after each order; off means auto-redirect" ],
      [ "pos.order_behavior.direct_unpaid_orders", "point_of_sale", "Order Behavior", "boolean", false, "Skip the payment screen for cashiers allowed to place unpaid orders directly; admins always qualify; reopened orders always use it" ],
      [ "pos.order_behavior.default_payment_method", "point_of_sale", "Order Behavior", "string", "cash", "Payment Screen Opens On: the method the payment screen pre-selects; reopened orders open on their original method" ],
      # EASALPHA_POS_SPEC 1.12 (31 Dec 2026). New keys, on for every type as the till has always printed: the older pair
      # (pos.order_behavior.*_order_types) was stored and never read, so a value saved there must not stop a printer now.
      [ "pos.auto_print.token_order_types", "point_of_sale", "Auto-print", "json", %w[dine_in takeaway delivery], "Print the order slip by itself when an order of these types is placed" ],
      [ "pos.auto_print.receipt_order_types", "point_of_sale", "Auto-print", "json", %w[dine_in takeaway delivery], "Print the receipt by itself when an order of these types is paid" ],
      [ "pos.order_behavior.ask_order_type", "point_of_sale", "Order Behavior", "boolean", false, "Ask for the order type on every new order, before the first item" ],
      [ "pos.table_required.dine_in", "point_of_sale", "Order Behavior", "boolean", false, "A table must be picked on dine-in orders taken at the till" ],
      [ "pos.lock_minutes", "point_of_sale", "Order Behavior", "integer", 5, "Minutes of no activity before the till locks; 0 never" ],
      [ "pos.orders.age_amber_minutes", "point_of_sale", "Order Behavior", "integer", 10, "An open order's age turns amber on the till after this many minutes" ],
      [ "pos.orders.age_red_minutes", "point_of_sale", "Order Behavior", "integer", 20, "An open order's age turns red on the till after this many minutes" ],
      [ "pos.shift.required_for_cash", "point_of_sale", "Order Behavior", "boolean", false, "A shift must be open on the till before cash is taken; the payment screen offers to open one" ],
      # What the till's payment screen offers besides taking the money. Loyalty points follow Settings, Loyalty points.
      [ "pos.payment.service_charge_editable", "point_of_sale", "Payment Screen", "boolean", true, "Cashiers can change or remove the service charge on the payment screen" ],
      [ "pos.payment.discounts", "point_of_sale", "Payment Screen", "boolean", true, "Discounts on the payment screen: a discount given by hand, coupon codes and voucher codes (off: the till hides them and the server refuses them)" ],
      [ "pos.payment.tip", "point_of_sale", "Payment Screen", "boolean", true, "Ask for a tip on the payment screen" ],
      [ "pos.payment.split_bill", "point_of_sale", "Payment Screen", "boolean", true, "Offer Split the bill on the payment screen: several people, one bill, each part on its own method or account" ],
      [ "pos.notifications.new_order_sound", "point_of_sale", "POS Notifications", "boolean", true, "Sound on the POS when a web or app order arrives" ],
      [ "pos.web_alerts.tone", "point_of_sale", "POS Notifications", "string", "chime", "Tone for a new web order" ],
      [ "pos.web_alerts.popup", "point_of_sale", "POS Notifications", "boolean", true, "Show the on-screen alert for a new web order until someone opens or closes it" ],
      [ "pos.tablet_alerts.sound", "point_of_sale", "POS Notifications", "boolean", nil, "Sound on the POS when a waiter's tablet or another till places an order; until it is set it follows the web order sound" ],
      [ "pos.tablet_alerts.tone", "point_of_sale", "POS Notifications", "string", "chime", "Tone for a new tablet order" ],
      [ "pos.tablet_alerts.popup", "point_of_sale", "POS Notifications", "boolean", false, "Show an on-screen message for a new tablet order" ],
      [ "pos.notifications.show_badges", "point_of_sale", "POS Notifications", "boolean", true, "Show badges for new orders and messages" ],
      [ "pos.notifications.toasts", "point_of_sale", "POS Notifications", "boolean", true, "Toasts: success and info messages on the till; errors always show" ],
      [ "pos.kds.new_order_sound", "point_of_sale", "KDS Alerts", "boolean", true, "Sound on the kitchen display when a new order arrives, and on the till and the kitchen display when one is ready" ],
      [ "pos.kds.new_order_tone", "point_of_sale", "KDS Alerts", "string", "kitchen_tune", "Tone for a new order on the kitchen display" ],
      [ "pos.kds.sound_repeat", "point_of_sale", "KDS Alerts", "integer", 1, "Times the new order tone plays, 1 to 5" ],
      [ "pos.kds.timeout_minutes", "point_of_sale", "KDS Alerts", "integer", nil, "Minutes after which a still-Pending card turns red; blank disables" ],
      [ "pos.kds.red_sound", "point_of_sale", "KDS Alerts", "boolean", false, "Timeout Alert Sound: one-shot sound when a card first turns red" ],
      # The kitchen timer (owner's rule, 31 Dec 2026): Kitchen::Timer moves the orders, the kitchen display plays the sounds.
      [ "pos.kds.reminder_minutes", "point_of_sale", "KDS Timer", "integer", 10, "Reminder: minutes a new order may wait before the kitchen display beeps, again after each such wait, and the till is told; 0 never" ],
      [ "pos.kds.auto_prepare_minutes", "point_of_sale", "KDS Timer", "integer", 60, "Move to Preparing by itself: minutes after which an order nobody started is moved; 0 never" ],
      [ "pos.kds.auto_ready_minutes", "point_of_sale", "KDS Timer", "integer", 60, "Move to Ready by itself: minutes after which an order still being prepared is moved; 0 never" ],
      [ "pos.kds.reminder_sound", "point_of_sale", "KDS Timer", "boolean", true, "Reminder Sound: beep on the kitchen display while an order waits to be started" ],
      [ "pos.kds.auto_move_sound", "point_of_sale", "KDS Timer", "boolean", true, "Automatic Move Sound: beep on the kitchen display when an order moves by itself" ],
      [ "pos.kds.till_notice", "point_of_sale", "KDS Timer", "boolean", true, "Till Notice: tell the cashier when the kitchen has not started an order in time" ],
      [ "pos.kds.volume", "point_of_sale", "KDS Timer", "integer", 60, "Volume of the kitchen display's sounds, 10 to 100" ],
      [ "pos.kds.history_hours", "point_of_sale", "KDS History", "integer", 24, "Hours a finished order stays in the kitchen display's history (stored; not yet used by the KDS)" ],
      [ "pos.addons.enabled", "point_of_sale", "Product Add-ons", "boolean", true, "Offer product add-ons (modifier groups: extras, sizes) on the till (stored; the till always offers a product's modifiers)" ],
      [ "pos.estimates.enabled", "point_of_sale", "Estimates", "boolean", false, "Estimates (quotations): let the till save a priced estimate without taking payment (stored; not yet used by the till)" ],
      [ "pos.barcode_scanning.enabled", "point_of_sale", "Barcode Scanning", "boolean", true, "Add products by scanning a barcode on the POS (a USB or Bluetooth scanner works as soon as it is plugged in)" ],
      [ "pos.barcode_scanning.prefix", "point_of_sale", "Barcode Scanning", "string", "", "Characters the scanner sends before every code (removed before the lookup)" ],
      [ "pos.barcode_scanning.suffix", "point_of_sale", "Barcode Scanning", "string", "", "Characters the scanner sends after every code (removed before the lookup)" ],
      [ "pos.barcode_scanning.terminator", "point_of_sale", "Barcode Scanning", "string", "enter", "Key the scanner sends at the end of a code: enter, tab or none" ],
      [ "pos.barcode_scanning.min_length", "point_of_sale", "Barcode Scanning", "integer", 4, "Shortest code accepted; shorter bursts are treated as typing" ],
      [ "pos.barcode_scanning.max_key_interval_ms", "point_of_sale", "Barcode Scanning", "integer", 50, "Keys arriving closer together than this many milliseconds come from the scanner, not a person" ],
      [ "pos.barcode_scanning.beep", "point_of_sale", "Barcode Scanning", "boolean", true, "Beep when a scan adds an item, and a low tone when the code is not found" ],
      [ "pos.barcode_scanning.camera", "point_of_sale", "Barcode Scanning", "boolean", true, "Show a camera Scan button on tablets and phones" ],
      [ "pos.barcode_scanning.unknown_code", "point_of_sale", "Barcode Scanning", "string", "ask", "ask: offer to attach an unknown code to a product; ignore: only show Not found" ],
      [ "pos.barcode_scanning.scale_barcodes", "point_of_sale", "Barcode Scanning", "boolean", false, "Read weighing-scale labels that carry the weight or price inside the barcode" ],
      [ "pos.barcode_scanning.scale_prefixes", "point_of_sale", "Barcode Scanning", "string", "21,22", "Scale label prefixes, comma separated (EAN-13 codes starting with these)" ],
      [ "pos.barcode_scanning.scale_item_digits", "point_of_sale", "Barcode Scanning", "integer", 5, "Digits after the prefix that identify the item (its PLU, saved as the product barcode)" ],
      [ "pos.barcode_scanning.scale_value", "point_of_sale", "Barcode Scanning", "string", "weight", "What the scale puts in the label: weight or price" ],
      [ "pos.barcode_scanning.scale_decimals", "point_of_sale", "Barcode Scanning", "integer", 3, "Decimals in the scale value: 3 turns grams into kg; 0 means whole rupees" ],
      [ "pos.pending_reminder.enabled", "point_of_sale", "Pending Order Reminder", "boolean", true, "Badge for open orders in the POS and admin headers" ],
      [ "pos.pending_reminder.red_minutes_before_close", "point_of_sale", "Pending Order Reminder", "integer", 60, "Turn the badge red this many minutes before closing and warn at logout" ],
      [ "pos.pending_reminder.look_back_hours", "point_of_sale", "Pending Order Reminder", "integer", 24, "Look back: hours of open orders the reminder counts (stored; the badge counts the business day's open orders)" ],
      [ "pos.receipt.header", "point_of_sale", "Receipt Branding", "string", "", "Company Info: text under the store name" ],
      [ "pos.receipt.print_business_name", "point_of_sale", "Receipt Branding", "boolean", true, "Print Business Name at the top of the receipt" ],
      [ "pos.receipt.show_loyalty_points", "point_of_sale", "Receipt Branding", "boolean", false, "Show Loyalty Points: print the customer's points balance on the receipt (stored; not yet printed)" ],
      [ "pos.receipt.footer", "point_of_sale", "Receipt Branding", "string", "Thank you", "Footer text" ],
      [ "pos.receipt.show_footer", "point_of_sale", "Receipt Branding", "boolean", true, "Print the footer: the text, the hashtags and the QR code" ],
      [ "pos.receipt.hashtags", "point_of_sale", "Receipt Branding", "string", nil, "Hashtags printed in the footer" ],
      [ "pos.receipt.show_powered_by", "point_of_sale", "Receipt Branding", "boolean", true, "Print Powered by EasAlpha as the last line" ],
      [ "pos.receipt.show_logo", "point_of_sale", "Receipt Branding", "boolean", true, "Print the logo at the top" ],
      # Owner, 8 Dec 2026: the business email is not for the customer's receipt, and the cashier's name only when wanted; the waiter always prints.
      [ "pos.receipt.show_email", "point_of_sale", "Receipt Branding", "boolean", false, "Print the business email in the store block" ],
      [ "pos.receipt.show_cashier", "point_of_sale", "Receipt Branding", "boolean", false, "Print the cashier's name under the date (the waiter who took the order always prints)" ],
      [ "pos.receipt.footer_qr_url", "point_of_sale", "Receipt Branding", "string", nil, "QR code in the footer: a review link or menu URL" ],
      [ "pos.receipt.paper", "point_of_sale", "Receipt Branding", "string", "80", "Paper Size: thermal paper width, 58 or 80 mm" ],
      [ "pos.receipt.language", "point_of_sale", "Receipt Branding", "string", "en", "Receipt language" ],
      [ "pos.receipt.barcode", "point_of_sale", "Receipt Branding", "boolean", true, "Print a barcode of the receipt number, so a scan at the till finds the order for a reprint, refund or reopen" ],
      [ "pos.receipt.policy", "point_of_sale", "Receipt Branding", "string", nil, "Return or exchange policy printed above the footer" ],
      [ "pos.simple_mode", "point_of_sale", "Display Settings", "boolean", true, "Simple mode: the till shows a compact photo menu with the categories on the left, Favourites first, the running orders in the same place and the cart on the right" ],
      [ "pos.simple_mode.start", "point_of_sale", "Display Settings", "string", "home", "Simple mode start screen after the PIN: home or menu" ],
      [ "pos.simple_mode.columns", "point_of_sale", "Display Settings", "integer", 7, "Simple mode: item tiles in one row (3 to 8). A small screen shows fewer, so a name and a price are never cut" ],
      [ "pos.simple_mode.size", "point_of_sale", "Display Settings", "string", "auto", "Simple mode size: auto (compact with a mouse, larger on a touch screen), compact or touch" ],
      [ "catalog.display.images", "point_of_sale", "Display Settings", "boolean", true, "Show product images on POS tiles and the catalog" ],
      [ "catalog.display.columns", "point_of_sale", "Display Settings", "integer", 4, "Tiles per row on the POS" ],
      [ "catalog.display.tile_size", "point_of_sale", "Display Settings", "string", "small", "Item tiles on the POS: small fits more items, large shows a big picture of each" ],
      [ "catalog.display.show_prices", "point_of_sale", "Display Settings", "boolean", true, "Show prices on POS tiles" ],
      [ "catalog.display.show_inactive", "point_of_sale", "Display Settings", "boolean", false, "Show inactive products in the admin catalog" ],
      [ "pos.print_server.ip", "point_of_sale", "Print Server", "string", nil, "Desktop Computer IP Address every order-taker tablet prints through" ],
      [ "pos.print_server.port", "point_of_sale", "Print Server", "integer", 9100, "Print server port" ],
      [ "pos.print_server.token", "point_of_sale", "Print Server", "string", nil, "The token the desktop app shows under Printers; tablets send it with every print job" ],
      [ "app.updates.automatic", "point_of_sale", "App Updates", "boolean", true, "Automatic Updates: the desktop till installs new versions on its own (stored; the desktop app does not read it yet)" ],

      [ "charges.service_charge.mode", "charges_tax", "Service Charge", "string", "percent", "How the service charge is worked out: a percent of the bill or a fixed amount" ],
      [ "charges.service_charge.value", "charges_tax", "Service Charge", "number", 0, "Pre-filled on the POS payment page; zero or blank disables" ],
      [ "charges.service_charge.order_types", "charges_tax", "Service Charge", "json", [ "dine_in" ], "Order types the default applies to" ],
      [ "tax.enabled", "charges_tax", "Tax", "boolean", true, "Charge tax on orders. Off: new orders carry no tax and the till hides the tax choice; your tax rates stay saved for later" ],
      [ "charges.delivery_charge.mode", "charges_tax", "Delivery Charge", "string", "fixed", "How the delivery charge is worked out: a percent of the bill or a fixed amount" ],
      [ "charges.delivery_charge.value", "charges_tax", "Delivery Charge", "number", 0, "Pre-filled on the delivery order page; zero or blank disables; zones may override" ],
      [ "tax.pra.enabled", "charges_tax", "PRA e-IMS", "boolean", false, "Enable PRA e-IMS: report each invoice to the Punjab Revenue Authority (stored; the cashier app does not read it yet)" ],
      [ "tax.pra.environment", "charges_tax", "PRA e-IMS", "string", "sandbox", "PRA environment: Sandbox while testing, Production for real invoices" ],
      [ "tax.pra.pos_id", "charges_tax", "PRA e-IMS", "string", nil, "POS ID from PRA registration" ],
      [ "tax.pra.access_code", "charges_tax", "PRA e-IMS", "string", nil, "Access code from PRA registration", true ],
      [ "tax.pra.bearer_token", "charges_tax", "PRA e-IMS", "string", nil, "Bearer token held server-side, used only by the cashier app", true ],
      [ "tax.pra.counter_name", "charges_tax", "PRA e-IMS", "string", nil, "Counter name" ],
      [ "tax.pra.branch_name", "charges_tax", "PRA e-IMS", "string", nil, "Branch name" ],
      [ "tax.pra.default_pct_code", "charges_tax", "PRA e-IMS", "string", nil, "Default PCT Code on invoice lines (stored; not yet sent)" ],
      [ "tax.rate_cash_percent", "charges_tax", "PRA e-IMS", "number", 16, "Tax rate on cash payments" ],
      [ "tax.rate_card_percent", "charges_tax", "PRA e-IMS", "number", 5, "Reduced tax rate on card payments" ],

      [ "inventory.stock_alerts.low_stock", "inventory", "Stock Alerts", "boolean", true, "Alert when an item reaches its minimum" ],
      [ "inventory.stock_alerts.negative", "inventory", "Stock Alerts", "boolean", true, "Alert when an item goes below zero" ],
      [ "inventory.stock_alerts.out_of_stock", "inventory", "Stock Alerts", "boolean", true, "Out of stock: alert when an item reaches zero (stored; today the below-zero alert fires)" ],
      [ "inventory.stock_alerts.expiry", "inventory", "Stock Alerts", "boolean", false, "Expiry: alert before a batch expires (stored; batches carry no expiry date yet)" ],

      [ "security.expense_report_pin", "security_cash", "Expense & Report PIN", "pin", nil, "PIN asked before expenses and reports open on the POS", true ],
      [ "security.expense_pin.require_expenses", "security_cash", "Expense & Report PIN", "boolean", true, "Require PIN on Expenses (stored; the till asks the PIN for both while this and Reports are on)" ],
      [ "security.expense_pin.require_reports", "security_cash", "Expense & Report PIN", "boolean", true, "Require PIN on Reports (stored; the till asks the PIN for both while this and Expenses are on)" ],
      [ "security.cashier_pin_required", "security_cash", "Cashier PIN", "boolean", true, "Cashier actions need the cashier's own PIN" ],
      [ "security.order_update_pin", "security_cash", "Cashier PIN", "pin", nil, "Order Update PIN asked before a cashier edits a placed order (stored; not yet asked by the till)", true ],
      [ "security.cashier_drawer", "security_cash", "Cashier Drawer", "boolean", true, "Payments land in each cashier's own till account instead of the admin accounts" ],

      # EasAlpha extras that already lived in businesses.settings, kept under their old keys.
      [ "cash_rounding", "charges_tax", "Service Charge", "integer", 0, "Round cash to Rs 5 or Rs 10" ],
      [ "total_rounding", "charges_tax", "Service Charge", "integer", nil, "Round every order total to this many rupees (1 = whole rupees, 0 = keep paisa); blank uses whole rupees for PKR" ],
      [ "staff_meal_requires_approval", "point_of_sale", "Order Behavior", "boolean", true, "A staff meal needs a manager PIN" ],
      [ "discount_requires_reason", "point_of_sale", "Order Behavior", "boolean", true, "A discount needs a reason" ],
      [ "kitchen_ticket_print", "point_of_sale", "KDS Alerts", "boolean", true, "Print kitchen tickets as well as showing the KDS" ],
      [ "default_order_type", "point_of_sale", "Order Behavior", "string", "dine_in", "Order type the POS opens on (Dine-in unless you choose another)" ],
      [ "big_void_alert_minor", "security_cash", "Cashier PIN", "money", 500_000, "WhatsApp the owner when a void is above this amount" ],
      [ "cash_short_alert_minor", "security_cash", "Cashier Drawer", "money", 100_000, "WhatsApp the owner when a till is short by more than this amount" ]
    ].freeze

    KEYS = ROWS.map { |k, g, s, t, d, l, secret = false| Key.new(key: k, group: g, screen: s, type: t, default: d, label: l, secret: secret) }.index_by(&:key).freeze

    # Legacy keys whose value is also mirrored to the old jsonb name, so earlier readers keep working.
    MIRRORS = {
      "charges.service_charge.value" => "service_charge_percent", "charges.service_charge.order_types" => "service_charge_order_types"
    }.freeze

    def self.key(k) = KEYS[k.to_s]
    def self.valid?(k) = KEYS.key?(k.to_s)
    def self.keys = KEYS.keys

    # Numbers that only make sense in a range. They were saved as typed (S14: bill day 45, a credit hold of -5 days,
    # 2.5 days kept as 2); now a value outside is refused with the reason.
    RANGES = {
      "khata.monthly_bills.day" => 1..28, "khata.monthly_bills.due_days" => 0..365, "khata.monthly_bills.min_balance" => 0..,
      "khata.overdue.remind_after_days" => 0..365, "khata.credit_hold_days" => 0..365, "pos.lock_minutes" => 0..1440,
      "pos.kds.timeout_minutes" => 1..1440, "pos.kds.reminder_minutes" => 0..1440, "pos.kds.auto_prepare_minutes" => 0..1440, "pos.kds.auto_ready_minutes" => 0..1440, "pos.kds.volume" => 10..100, "pos.orders.age_amber_minutes" => 0..1440, "pos.orders.age_red_minutes" => 0..1440, "pos.barcode_scanning.min_length" => 1..64, "pos.barcode_scanning.max_key_interval_ms" => 1..1000,
      "pos.barcode_scanning.scale_item_digits" => 1..10, "pos.barcode_scanning.scale_decimals" => 0..4,
      "pos.pending_reminder.red_minutes_before_close" => 0..1440, "pos.pending_reminder.look_back_hours" => 1..720, "whatsapp.advanced.min_delay_seconds" => 0..600, "whatsapp.advanced.max_delay_seconds" => 0..600, "pos.kds.history_hours" => 1..720, "pos.simple_mode.columns" => 3..8, "catalog.display.columns" => 3..8, "pos.print_server.port" => 1..65_535,
      "cash_rounding" => 0..1000, "total_rounding" => 0..1000, "charges.service_charge.value" => 0.., "charges.delivery_charge.value" => 0..,
      "tax.rate_cash_percent" => 0..100, "tax.rate_card_percent" => 0..100, "big_void_alert_minor" => 0.., "cash_short_alert_minor" => 0..
    }.freeze

    # A money key ("money") is stored in paisa like every amount; the settings screen shows and takes rupees (S11).
    # Errors name the setting as the screen does, not by its key (S13: "security.expense_report_pin must be 4 digits").
    def self.cast(key, value)
      k = key(key) or raise ArgumentError, "unknown setting: #{key}"
      return nil if value.nil? || (value == "" && k.type != "string")
      name = k.label.split(/;| \(/).first.strip
      if k.type == "pin"
        raise ArgumentError, "#{name}: enter exactly 4 digits" unless value.to_s.match?(/\A\d{4}\z/)
        return BCrypt::Password.create(value.to_s)
      end
      cast =
        case k.type
        when "boolean" then ActiveModel::Type::Boolean.new.cast(value)
        when "integer", "money" then whole(value) || raise(ArgumentError, "#{name}: enter a whole number")
        when "number" then Float(value, exception: false) || raise(ArgumentError, "#{name}: enter a number")
        when "json" then value.is_a?(String) ? parse_json(value, name) : value
        else value.to_s
        end
      in_range!(k.key, cast, name, money: k.type == "money")
    end

    def self.whole(value)
      return value if value.is_a?(Integer)
      return value.to_i if value.is_a?(Numeric) && value == value.to_i
      value.to_s.strip.match?(/\A-?\d+\z/) ? value.to_s.to_i : nil
    end

    def self.parse_json(value, name)
      JSON.parse(value)
    rescue JSON::ParserError
      raise ArgumentError, "#{name}: not valid JSON"
    end

    def self.in_range!(key, value, name, money: false)
      range = RANGES[key]
      return value if range.nil? || !value.is_a?(Numeric) || range.cover?(value)
      shown = ->(n) { money ? "Rs #{n / 100}" : n.to_s }
      raise ArgumentError, "#{name}: cannot be negative" if range.end.nil? && range.begin.zero?
      raise ArgumentError, "#{name}: enter at least #{shown.call(range.begin)}" if range.end.nil?
      raise ArgumentError, "#{name}: enter a number from #{shown.call(range.begin)} to #{shown.call(range.end)}"
    end
  end
end
