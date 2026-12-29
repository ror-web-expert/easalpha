module Reports
  # The ARFAPOS report catalogue (docs/FLOWS.md, Reports): one method per report, returning
  # exactly the cards, charts and tables the spec lists. Every figure is by business day and follows Reports::Revenue
  # (sales on their day, refunds on theirs); money in minor units. Lists are capped so a busy month stays quick.
  module Arfapos
    module_function

    SOLD = %w[paid closed refunded].freeze
    LIST = 200

    def sales(branch:, from:, to:)
      s = Sales.new(branch: branch, from: from, to: to)
      o = s.overview
      items = s.items(limit: 500)
      products = items.select { |i| i[:deal_id].nil? }
      deals = items.select { |i| i[:deal_id] }
      { from: from, to: to,
        cards: { revenue_minor: o[:revenue_minor], orders: o[:orders], customers: o[:customers], average_order_minor: o[:average_order_minor],
                 products_sold: products.sum { |i| i[:quantity] }.round(2), deals_sold: deals.sum { |i| i[:quantity] }.round(2) },
        by_day: s.by_day, by_hour: s.by_hour, by_type: o[:by_order_type], by_payment_method: o[:by_payment_method],
        top: products.first(10), products: products, deals: deals }
    end

    # Grand Report: payments received against accounts, the day-by-day method breakdown, the order breakdown and statuses.
    def grand_detail(branch:, from:, to:)
      payments = Payment.where(branch_id: branch.id, business_day: from..to, status: "captured")
      per_day = payments.group(:business_day, :method_code).sum(:amount_minor).each_with_object(Hash.new { |h, k| h[k] = {} }) { |((d, m), v), h| h[d][m] = v }
      codes = payments.distinct.pluck(:method_code).sort
      orders = Order.where(branch_id: branch.id, business_day: from..to)
      unpaid_scope = orders.where(status: Catalogue::UNPAID_OPEN_STATUSES).or(orders.where(unpaid_direct: true)).where("paid_minor < total_minor")
      unpaid_day = unpaid_scope.group(:business_day).sum("total_minor - paid_minor")
      revenue_day = Revenue.period(branch: branch, from: from, to: to).grouped(:business_day)
      days = (from..to).map { |d| { date: d, methods: per_day[d], unpaid_minor: unpaid_day[d].to_i, total_minor: revenue_day.dig(d, :revenue_minor) || 0 } }.reject { |d| d[:methods].empty? && d[:unpaid_minor].zero? && d[:total_minor].zero? }
      received = CustomerPayment.where(branch_id: branch.id, business_day: from..to, direction: "received").includes(:customer, :payment_method).order(business_day: :desc, created_at: :desc).limit(LIST)
      sold = Revenue.sold(orders)
      open = orders.open.where.not(status: "draft")
      statuses = orders.where.not(status: %w[draft held]).group(:status).count
      { payments_received: received.map { |p| { id: p.id, date: p.business_day, customer: p.customer&.name, customer_id: p.customer_id, method: p.payment_method&.name || p.payment_method&.code, note: p.reference, amount_minor: p.amount_minor } },
        method_codes: codes, daily: days,
        order_breakdown: { counted_in_sales: { count: sold.count, amount_minor: sold.sum(:total_minor) }, still_open: { count: open.count, amount_minor: open.sum("total_minor - paid_minor").to_i },
                           complimentary: { count: orders.where(is_staff_meal: true).count, amount_minor: orders.where(is_staff_meal: true).sum(:subtotal_minor) },
                           cancelled: { count: orders.where(status: "voided").count, amount_minor: orders.where(status: "voided").sum(:total_minor) } },
        by_status: Orders::SpecStatus::STATUS_MAP.map { |name, internal| { status: name, orders: internal.sum { |st| statuses[st].to_i } } } }
    end

    # Sales Calendar extras: open orders per day, the month's expenses and supplier payments, finance net and the balance in the books.
    def calendar_extras(branch:, month:)
      from, to = month.beginning_of_month, month.end_of_month
      open = Order.open.where(branch_id: branch.id, business_day: from..to).where.not(status: "draft").group(:business_day).count
      unpaid = Order.where(branch_id: branch.id, business_day: from..to, unpaid_direct: true).where("paid_minor < total_minor").group(:business_day).count
      revenue = Revenue.period(branch: branch, from: from, to: to).revenue_minor
      expenses = Expenses.summary(branch: branch, from: from, to: to)[:total_minor]
      payorders = SupplierPayment.where(business_day: from..to, direction: "paid").where("branch_id = ? OR branch_id IS NULL", branch.id).sum(:amount_minor)
      { open_by_day: open, unpaid_by_day: unpaid, expenses_minor: expenses, payorders_minor: payorders, finance_net_minor: revenue - expenses - payorders,
        available_balance_minor: PaymentAccount.active.where("branch_id = ? OR branch_id IS NULL", branch.id).sum(:current_balance_minor) }
    end

    # Sales Calendar day popup: one business day in full (sales split, money in and out, cash at day end, methods).
    def calendar_day(branch:, day:)
      g = Catalogue.grand(branch: branch, from: day, to: day)
      t = Revenue.period(branch: branch, from: day, to: day).totals
      methods = g[:methods].map { |m| { method: m[:method], count: m[:count], amount_minor: m[:amount_minor] } }
      cash = methods.select { |m| m[:method] == "cash" }.sum { |m| m[:amount_minor] }
      account = methods.select { |m| m[:method] == "account" }.sum { |m| m[:amount_minor] }
      other = methods.sum { |m| m[:amount_minor] } - cash - account
      expenses = Expenses.summary(branch: branch, from: day, to: day)[:total_minor]
      payorders = SupplierPayment.where(business_day: day, direction: "paid").where("branch_id = ? OR branch_id IS NULL", branch.id).sum(:amount_minor)
      cp = CustomerPayment.where(business_day: day).where("branch_id = ? OR branch_id IS NULL", branch.id)
      received = cp.where(direction: "received").sum(:amount_minor)
      paid = cp.where.not(direction: "received").sum(:amount_minor)
      shifts = Shift.where(branch_id: branch.id, business_day: day)
      opening = shifts.sum(:opening_cash_minor)
      in_hand = shifts.sum { |sh| sh.counted_cash_minor || sh.expected_cash_minor || sh.expected_cash.to_i }
      open_orders = Order.open.where(branch_id: branch.id, business_day: day).where.not(status: "draft")
      { day: day, cards: { total_sales_minor: g[:sales_minor], orders: g[:orders], avg_order_minor: g[:orders].zero? ? 0 : g[:sales_minor] / g[:orders], cash_in_hand_minor: in_hand },
        sales: { cash_minor: cash, bank_other_minor: other, on_account_minor: account, total_minor: g[:sales_minor], open_orders: open_orders.count, open_minor: open_orders.sum(:total_minor), discounts_minor: t[:discount_minor] },
        finance: { expenses_minor: expenses, payorders_minor: payorders, received_minor: received, paid_minor: paid, net_minor: received - paid - expenses - payorders, opening_minor: opening, cash_in_hand_minor: in_hand,
                   received_rows: cp.where(direction: "received").includes(:customer).order(:received_at).limit(50).map { |r| { customer: r.customer&.name, amount_minor: r.amount_minor, reference: r.reference } } },
        methods: methods }
    end

    # Financial Reports: P&L, charts, receivables aging, expense breakdown and per-order COGS.
    def financial(branch:, from:, to:)
      t = Revenue.period(branch: branch, from: from, to: to).totals
      cogs = Stock.valuation_cogs(branch: branch, from: from, to: to)
      waste = -StockLedgerEntry.where(branch_id: branch.id, business_day: from..to, kind: "waste").sum(:value_minor)
      ex = Expenses.summary(branch: branch, from: from, to: to)
      sales, tax, net = t[:revenue_minor], t[:tax_minor], t[:income_minor]
      gross = net - cogs[:cogs_minor] - waste
      net_profit = gross - ex[:total_minor]
      days = Revenue.period(branch: branch, from: from, to: to).grouped(:business_day)
      ex_days = Expense.live.where(branch_id: branch.id, spent_on: from..to).group(:spent_on).sum(:amount_minor)
      # today: the branch's business day. 29 Dec 2026 review: left to the server's UTC date, a period ending yesterday
      # was not seen as past from 02:01 to 05:00 in Pakistan and showed today's balances.
      aging = Customers::Ledger.aging_report(as_of: to, today: branch.business_day_for(Time.current))
      orders = Revenue.sold(Order.where(branch_id: branch.id, business_day: from..to)).order(business_day: :desc, created_at: :desc).limit(100).to_a
      entries = StockLedgerEntry.where(ref_table: "orders", ref_id: orders.map(&:id), kind: "sale").joins(:stock_section).pluck(:ref_id, "stock_sections.name", :stock_item_id, :value_minor)
      recipe_items = Recipe.where.not(output_stock_item_id: nil).pluck(:output_stock_item_id).to_set
      per_order = entries.each_with_object(Hash.new { |h, k| h[k] = { kitchen: 0, recipe: 0, other: 0 } }) do |(oid, section, item, value), h|
        bucket = recipe_items.include?(item) ? :recipe : (section.to_s =~ /kitchen/i ? :kitchen : :other)
        h[oid][bucket] += -value.to_i
      end
      { from: from, to: to,
        cards: { sales_minor: sales, expenses_minor: ex[:total_minor], cogs_minor: cogs[:cogs_minor], net_profit_minor: net_profit, net_margin_percent: sales.positive? ? (net_profit * 100.0 / sales).round(1) : nil },
        pnl: { sales_minor: sales, tax_minor: tax, net_minor: net, cogs_minor: cogs[:cogs_minor], waste_minor: waste, gross_profit_minor: gross, gross_margin_percent: net.positive? ? (gross * 100.0 / net).round(1) : nil,
               expenses_minor: ex[:total_minor], operating_minor: ex[:total_minor], net_profit_minor: net_profit },
        daily: (from..to).map { |d| { date: d, revenue_minor: days.dig(d, :revenue_minor) || 0, expenses_minor: ex_days[d].to_i, profit_minor: (days.dig(d, :revenue_minor) || 0) - ex_days[d].to_i } },
        expenses_by_category: ex[:by_category].map { |c| c.merge(percent: ex[:total_minor].positive? ? (c[:amount_minor] * 100.0 / ex[:total_minor]).round(1) : 0) },
        by_payment_method: Payment.where(branch_id: branch.id, business_day: from..to, status: "captured").group(:method_code).sum(:amount_minor),
        aging: aging[:totals],
        receivables: aging[:rows].first(LIST).map { |r| a = r[:aging]; { customer_id: r[:customer][:id], customer: r[:customer][:name], khata_no: r[:customer][:khata_no], owed_minor: a["total"], over_30_minor: a["31_60"] + a["61_90"] + a["over_90"], over_90_minor: a["over_90"] } },
        orders_cogs: orders.map { |o| c = per_order[o.id]; total = c[:kitchen] + c[:recipe] + c[:other]
          { order_id: o.id, order: o.label, date: o.business_day, order_type: o.order_type, revenue_minor: o.total_minor, kitchen_minor: c[:kitchen], recipe_minor: c[:recipe], other_minor: c[:other], cogs_minor: total,
            profit_minor: o.total_minor - total, margin_percent: o.total_minor.positive? ? ((o.total_minor - total) * 100.0 / o.total_minor).round(1) : nil } } }
    end

    # Product & Deal Reports: sold lines filtered by order taker, cashier and category, with the recipe stock each product used.
    def products(branch:, from:, to:, order_taker: nil, cashier: nil, category: nil)
      lines = Sales.new(branch: branch, from: from, to: to).sold_lines
      lines = lines.where(Arel.sql("#{Revenue::ORDER_TAKER_SQL} = ?"), order_taker) if order_taker.present?
      lines = lines.where(orders: { completed_by_membership_id: cashier }) if cashier.present?
      lines = lines.joins("LEFT JOIN products ON products.id = order_items.product_id").where(products: { category_id: category }) if category.present?
      rows = lines.group(:product_id, :deal_id, :name_snapshot).pluck(Arel.sql("product_id, deal_id, name_snapshot, sum(quantity), sum(line_total_minor), count(distinct order_id)"))
      total = rows.sum { |r| r[4].to_i }
      product_ids = rows.filter_map { |r| r[0] }
      cats = Product.where(id: product_ids).joins(:category).pluck(:id, "categories.name").to_h
      recipes = Recipe.where(product_id: product_ids, variant_id: nil).includes(lines: [ :stock_item, :unit ]).index_by(&:product_id)
      list = rows.map do |pid, did, name, qty, rev, orders|
        recipe = pid && recipes[pid]
        cogs = recipe ? (recipe.unit_cost_minor * qty.to_f).round : nil
        { product_id: pid, deal_id: did, name: name, kind: did ? "deal" : "product", category: pid ? cats[pid] : nil, quantity: qty.to_f, orders: orders, revenue_minor: rev.to_i,
          cogs_minor: cogs, profit_minor: cogs && rev.to_i - cogs, margin_percent: cogs && rev.to_i.positive? ? ((rev.to_i - cogs) * 100.0 / rev.to_i).round(1) : nil,
          avg_price_minor: qty.to_f.positive? ? (rev.to_i / qty.to_f).round : 0, percent: total.positive? ? (rev.to_i * 100.0 / total).round(1) : 0,
          inventory: recipe ? recipe.lines.map { |l| { item: l.stock_item.name, per_unit: l.base_quantity.to_f, unit: l.stock_item.base_unit&.code, used: (l.base_quantity.to_f * qty.to_f).round(3) } } : [] }
      end.sort_by { |r| -r[:revenue_minor] }
      products, deals = list.partition { |r| r[:kind] == "product" }
      { from: from, to: to,
        cards: { products_sold: products.sum { |r| r[:quantity] }.round(2), product_revenue_minor: products.sum { |r| r[:revenue_minor] }, deals_sold: deals.sum { |r| r[:quantity] }.round(2), deal_revenue_minor: deals.sum { |r| r[:revenue_minor] } },
        by_category: products.group_by { |r| r[:category] || "Uncategorised" }.map { |c, rs| { category: c, revenue_minor: rs.sum { |r| r[:revenue_minor] } } }.sort_by { |r| -r[:revenue_minor] },
        products: products, deals: deals,
        order_takers: names_for(Membership.active.pluck(:id)), categories: Category.where(archived_at: nil).order(:name).pluck(:id, :name).map { |id, n| { id: id, name: n } } }
    end

    def categories(branch:, from:, to:)
      rows = Sales.new(branch: branch, from: from, to: to).categories
      total = rows.sum { |r| r[:revenue_minor] }
      counts = Product.where(archived_at: nil, active: true).group(:category_id).count
      list = rows.map { |r| { category_id: r[:category_id], category: r[:name], items_sold: r[:quantity], quantities: r[:quantities], revenue_minor: r[:revenue_minor], share_percent: total.positive? ? (r[:revenue_minor] * 100.0 / total).round(1) : 0, products: r[:category_id] ? counts[r[:category_id]].to_i : 0 } }
      { from: from, to: to, cards: { revenue_minor: total, items_sold: rows.sum { |r| r[:quantity].to_f }.round(2), categories: rows.size, avg_per_category_minor: rows.empty? ? 0 : total / rows.size }, rows: list }
    end

    # Order Taker Reports: performance, discount analysis and service charge analysis per order taker.
    def order_takers(branch:, from:, to:, category: nil)
      key = Arel.sql(Revenue::ORDER_TAKER_SQL)
      orders = Order.where(branch_id: branch.id, business_day: from..to).where.not(status: %w[draft held])
      orders = orders.where(id: OrderItem.joins(:product).where(products: { category_id: category }).select(:order_id)) if category.present?
      sold = Revenue.sold(orders)
      agg = sold.group(key).pluck(key, Arel.sql("count(*)"), Arel.sql("sum(total_minor)"), Arel.sql("sum(service_charge_minor)"), Arel.sql("sum(discount_minor)"), Arel.sql("sum(subtotal_minor)"),
                                 Arel.sql("count(*) filter (where discount_minor > 0)"), Arel.sql("count(*) filter (where service_charge_minor > 0)")).to_h { |m, *v| [ m, v.map(&:to_i) ] }
      pending = orders.open.group(key).count
      cancelled = orders.where(status: "voided").group(key).count
      ids = (agg.keys + pending.keys + cancelled.keys).compact.uniq
      names = Membership.unscoped.includes(:user).where(id: ids).index_by(&:id)
      rows = ids.map do |mid|
        c, sales, svc, disc, gross, disc_orders, svc_orders = agg[mid] || [ 0, 0, 0, 0, 0, 0, 0 ]
        m = names[mid]
        { membership_id: mid, name: m&.user&.name || "Unassigned", completed: c, pending: pending[mid].to_i, cancelled: cancelled[mid].to_i, sales_minor: sales, service_charge_minor: svc, avg_order_minor: c.zero? ? 0 : sales / c,
          status: m&.status == "active" ? "active" : "inactive", discounted_orders: disc_orders, discount_minor: disc, gross_minor: gross, net_minor: gross - disc,
          discount_percent: c.zero? ? 0 : (disc_orders * 100.0 / c).round(1), impact_percent: gross.positive? ? (disc * 100.0 / gross).round(1) : 0,
          with_service_charge: svc_orders, without_service_charge: c - svc_orders, coverage_percent: c.zero? ? 0 : (svc_orders * 100.0 / c).round(1) }
      end.sort_by { |r| -r[:sales_minor] }
      total_sales = rows.sum { |r| r[:sales_minor] }; total_orders = rows.sum { |r| r[:completed] }
      { from: from, to: to,
        cards: { order_takers: Membership.active.where(staff_type: %w[order_taker cashier]).count.then { |n| [ n, rows.size ].max }, active: rows.count { |r| r[:completed].positive? }, sales_minor: total_sales, orders: total_orders,
                 avg_order_minor: total_orders.zero? ? 0 : total_sales / total_orders, service_charge_minor: rows.sum { |r| r[:service_charge_minor] }, discount_minor: rows.sum { |r| r[:discount_minor] },
                 no_service_charge: rows.sum { |r| r[:without_service_charge] }, discount_rate_percent: total_orders.zero? ? 0 : (rows.sum { |r| r[:discounted_orders] } * 100.0 / total_orders).round(1) },
        by_category: Sales.new(branch: branch, from: from, to: to).categories.map { |c| { category: c[:name], revenue_minor: c[:revenue_minor] } }, by_type: sold.group(:order_type).count, rows: rows,
        categories: Category.where(archived_at: nil).order(:name).pluck(:id, :name).map { |id, n| { id: id, name: n } } }
    end

    # Cashier Reports: who rang up what, with their sessions and hours.
    def cashiers(branch:, from:, to:)
      rows = Revenue.period(branch: branch, from: from, to: to).grouped(:completed_by_membership_id)
      shifts = Shift.where(branch_id: branch.id, business_day: from..to)
      sessions = shifts.group(:cashier_membership_id).count
      hours = shifts.pluck(:cashier_membership_id, :opened_at, :closed_at).each_with_object(Hash.new(0.0)) { |(m, a, b), h| h[m] += ((b || Time.current) - a) / 3600.0 }
      ids = (rows.keys + sessions.keys).compact.uniq
      names = Membership.unscoped.includes(:user, :role).where(id: ids).index_by(&:id)
      list = ids.map do |mid|
        r = rows[mid] || { orders: 0, revenue_minor: 0 }
        h = hours[mid].round(1)
        { membership_id: mid, name: names[mid]&.user&.name || "Unknown", role: names[mid]&.role&.name, orders: r[:orders], sales_minor: r[:revenue_minor], avg_order_minor: r[:orders].zero? ? 0 : r[:revenue_minor] / r[:orders],
          sessions: sessions[mid].to_i, hours: h, orders_per_hour: h.positive? ? (r[:orders] / h).round(1) : nil, status: names[mid]&.status == "active" ? "active" : "inactive" }
      end.sort_by { |r| -r[:sales_minor] }.each_with_index.map { |r, i| r.merge(rank: i + 1) }
      total_sales = list.sum { |r| r[:sales_minor] }; total_orders = list.sum { |r| r[:orders] }
      { from: from, to: to,
        cards: { staff: Membership.active.count, active: list.count { |r| r[:orders].positive? || r[:sessions].positive? }, sales_minor: total_sales, orders: total_orders, avg_order_minor: total_orders.zero? ? 0 : total_sales / total_orders },
        efficiency: list.select { |r| r[:orders_per_hour] }.sort_by { |r| -r[:orders_per_hour] }.first(10).map { |r| { name: r[:name], orders_per_hour: r[:orders_per_hour] } },
        sessions_by_day: shifts.group(:business_day).count.then { |counts| (from..to).map { |d| { date: d, sessions: counts[d].to_i } } },
        rows: list }
    end

    # Cashier Till extras: what is still unpaid and when each cashier last settled.
    def cashier_till_extras(branch:, from:, to:)
      unpaid = Order.where(branch_id: branch.id, business_day: from..to).where.not(status: %w[draft held voided refunded]).where(payment_status: %w[unpaid partial])
      last = Shift.where(branch_id: branch.id, settlement_status: "settled").group(:cashier_membership_id).maximum(:closed_at)
      { still_unpaid_minor: unpaid.sum("total_minor - paid_minor").to_i, still_unpaid_orders: unpaid.count, last_settled: last }
    end

    # Customer Ledger: who owes, with their last payment, and the unpaid orders.
    def customer_ledger(branch:, q: nil)
      customers = Customer.active.where("balance_minor > 0")
      customers = customers.merge(Customer.lookup(q)) if q.present?
      list = customers.order(balance_minor: :desc).limit(LIST).to_a
      last = CustomerPayment.where(customer_id: list.map(&:id), direction: "received").group(:customer_id).maximum(:business_day)
      aging = Customers::Ledger.aging_report(as_of: Date.current)
      overdue = aging[:rows].to_h { |r| [ r[:customer][:id], r[:aging]["31_60"] + r[:aging]["61_90"] + r[:aging]["over_90"] ] }
      # Orders on a customer account that still carry a balance; a walk-in table that is simply still open is not a ledger matter.
      unpaid = Order.where(branch_id: branch.id).where.not(status: %w[draft held voided refunded]).where.not(customer_id: nil).where(payment_status: %w[unpaid partial]).includes(:customer).order(created_at: :desc).limit(LIST)
      { cards: { outstanding_minor: Customer.active.where("balance_minor > 0").sum(:balance_minor), customers_with_due: Customer.active.where("balance_minor > 0").count, unpaid_orders: unpaid.count, customers: Customer.active.where(is_walk_in: false).count },
        rows: list.map { |c| { customer_id: c.id, customer: c.name, phone: c.phone, khata_no: c.khata_no, outstanding_minor: c.balance_minor, status: c.over_limit? ? "over_limit" : (overdue[c.id].to_i.positive? ? "overdue" : "due"), last_payment_on: last[c.id] } },
        unpaid: unpaid.map { |o| { order_id: o.id, order: o.label, date: o.business_day, customer: o.customer&.name, phone: o.customer&.phone, days_overdue: [ (Date.current - o.business_day).to_i, 0 ].max, order_type: o.order_type, total_minor: o.total_minor, paid_minor: o.paid_minor, due_minor: o.due_minor, status: o.spec_status } } }
    end

    # Order Taker popup, Daily Report tab: one business day, each taker's orders and revenue split by payment method,
    # with orders charged to a customer account under "account".
    def order_taker_daily(branch:, day:)
      key = Arel.sql(Revenue::ORDER_TAKER_SQL)
      orders = Order.where(branch_id: branch.id, business_day: day).where.not(status: %w[draft held voided refunded])
      agg = orders.group(key).pluck(key, Arel.sql("count(*)"), Arel.sql("sum(total_minor)")).to_h { |m, c, t| [ m, [ c, t.to_i ] ] }
      paid = Payment.where(branch_id: branch.id, business_day: day, status: "captured").joins(:order).merge(Order.where(branch_id: branch.id))
                    .group(key, :method_code).sum(:amount_minor).each_with_object(Hash.new { |h, k| h[k] = Hash.new(0) }) { |((m, code), v), h| h[m][code] += v }
      account = orders.where(payment_status: %w[unpaid partial]).group(key).sum("total_minor - paid_minor")
      codes = ([ "cash" ] + paid.values.flat_map(&:keys)).uniq.sort # only the methods that took money that day, cash always
      names = Membership.unscoped.includes(:user).where(id: agg.keys.compact).index_by(&:id)
      rows = agg.map { |mid, (c, t)| { membership_id: mid, name: names[mid]&.user&.name || "Unassigned", orders: c, revenue_minor: t, methods: paid[mid], account_minor: account[mid].to_i } }.sort_by { |r| -r[:revenue_minor] }
      { day: day, method_codes: codes, cards: { orders: rows.sum { |r| r[:orders] }, revenue_minor: rows.sum { |r| r[:revenue_minor] }, staff_active: rows.size }, rows: rows }
    end

    # Operations: deliveries, tables and supplier balances on top of the throughput figures.
    def operations(branch:, from:, to:)
      orders = Order.where(branch_id: branch.id, business_day: from..to).where.not(status: %w[draft held])
      statuses = orders.group(:status).count
      riders = Riders.run(branch: branch, from: from, to: to)[:rows]
      tables = DiningTable.where(branch_id: branch.id, archived_at: nil)
      per_table = Revenue.sold(orders).where.not(table_id: nil).group(:table_id).pluck(:table_id, Arel.sql("count(*)"), Arel.sql("sum(total_minor)")).to_h { |t, c, v| [ t, [ c, v.to_i ] ] }
      suppliers = Supplier.where(archived_at: nil).where("balance_minor <> 0").order(balance_minor: :desc).limit(LIST)
      purchases = GoodsReceipt.where(supplier_id: suppliers.map(&:id), business_day: from..to).group(:supplier_id).sum(:total_minor) rescue {}
      paid = SupplierPayment.where(supplier_id: suppliers.map(&:id), business_day: from..to, direction: "paid").group(:supplier_id).sum(:amount_minor)
      { from: from, to: to,
        cards: { deliveries: Delivery.where(branch_id: branch.id).joins(:order).where(orders: { business_day: from..to }).count, tables: tables.count, tables_occupied: tables.where(status: "occupied").count,
                 occupancy_percent: tables.count.zero? ? 0 : (tables.where(status: "occupied").count * 100.0 / tables.count).round, cancelled: statuses["voided"].to_i, orders: orders.count },
        by_status: Orders::SpecStatus::STATUS_MAP.map { |name, internal| { status: name, orders: internal.sum { |st| statuses[st].to_i } } },
        riders: riders.map { |r| { rider_id: r[:rider][:id], name: r[:rider][:name], total: r[:assigned], completed: r[:completed], success_percent: r[:assigned].zero? ? 0 : (r[:completed] * 100.0 / r[:assigned]).round, revenue_minor: r[:order_value_minor], avg_order_minor: r[:completed].zero? ? 0 : r[:order_value_minor] / r[:completed], status: r[:rider][:status] } },
        tables: tables.order(:code).map { |t| c, v = per_table[t.id] || [ 0, 0 ]; { table_id: t.id, table: t.name.presence || t.code, orders: c, revenue_minor: v, status: t.status } },
        suppliers: suppliers.map { |s| { supplier_id: s.id, supplier: s.name, purchases_minor: purchases[s.id].to_i, payments_minor: paid[s.id].to_i, balance_minor: s.balance_minor } } }
    end

    # Cancelled & Modified Orders: the order story events of the period, by staff, by order type and as a log.
    EVENT_FILTERS = { "cancelled" => %w[cancelled], "modified" => %w[edited], "reopened" => %w[reopened], "status_payment" => %w[completed payment order_taker_changed punched] }.freeze

    def order_changes(branch:, from:, to:, q: nil, staff: nil, order_type: nil, event: nil)
      events = OrderEvent.joins(:order).where(orders: { branch_id: branch.id, business_day: from..to }).where.not(event_type: "punched")
      events = events.where(orders: { order_type: order_type }) if order_type.present?
      events = events.where(membership_id: staff) if staff.present?
      events = events.where(event_type: EVENT_FILTERS[event] || [ event ]) if event.present? && !%w[items_added items_removed no_change].include?(event)
      events = events.where("orders.serial::text ILIKE :q OR orders.till_serial ILIKE :q OR order_events.user_name ILIKE :q", q: "%#{q.strip}%") if q.present?
      rows = events.includes(order: []).order(occurred_at: :desc).limit(LIST).to_a
      rows = rows.select { |e| detail_kind(e) == event } if %w[items_added items_removed no_change].include?(event)
      all = events.reorder(nil)
      cancelled = all.where(event_type: "cancelled")
      impact = ->(e) { e.amount_after.to_i - e.amount_before.to_i }
      by_staff = all.group(:user_name, :event_type).count.each_with_object(Hash.new { |h, k| h[k] = { cancelled: 0, modified: 0, reopened: 0 } }) { |((n, t), c), h| h[n][{ "cancelled" => :cancelled, "edited" => :modified, "reopened" => :reopened }[t]] += c if %w[cancelled edited reopened].include?(t) }
      impact_by_staff = all.where(event_type: %w[edited cancelled]).group(:user_name).sum("coalesce(amount_after, 0) - coalesce(amount_before, 0)")
      by_type = all.group("orders.order_type", :event_type).count.each_with_object(Hash.new { |h, k| h[k] = { cancelled: 0, modified: 0, reopened: 0, lost_minor: 0 } }) { |((ot, t), c), h| h[ot][{ "cancelled" => :cancelled, "edited" => :modified, "reopened" => :reopened }[t]] += c if %w[cancelled edited reopened].include?(t) }
      all.where(event_type: "cancelled").group("orders.order_type").sum(:amount_before).each { |ot, v| by_type[ot][:lost_minor] = v.to_i }
      names = Membership.unscoped.includes(:user).where(id: rows.flat_map { |e| [ e.order.taken_by_membership_id, e.order.completed_by_membership_id ] }.compact.uniq).index_by(&:id)
      top_staff = all.group(:user_name).count.max_by { |_, c| c }
      { from: from, to: to,
        cards: { cancelled: cancelled.count, value_lost_minor: cancelled.sum(:amount_before).to_i, modified: all.where(event_type: "edited").count, reopened: all.where(event_type: "reopened").count,
                 net_impact_minor: all.where(event_type: %w[edited cancelled]).sum("coalesce(amount_after, 0) - coalesce(amount_before, 0)").to_i, most_active: top_staff && { name: top_staff[0], events: top_staff[1] } },
        by_staff: by_staff.map { |n, v| { staff: n || "Unknown" }.merge(v).merge(net_impact_minor: impact_by_staff[n].to_i) }.sort_by { |r| -(r[:cancelled] + r[:modified] + r[:reopened]) },
        by_type: by_type.map { |ot, v| { order_type: ot }.merge(v).merge(total: v[:cancelled] + v[:modified] + v[:reopened]) },
        events: rows.map { |e| o = e.order
          { id: e.id, at: e.occurred_at, order_id: o.id, order: o.label, order_type: o.order_type, punched_by: names[o.taken_by_membership_id]&.user&.name, completed_by: names[o.completed_by_membership_id]&.user&.name,
            changed_by: e.user_name, role: e.role_name, event: e.event_type, kind: detail_kind(e), detail: detail_text(e), impact_minor: impact.call(e) } },
        reasons: Order.where(branch_id: branch.id, business_day: from..to, status: "voided").where.not(void_reason: [ nil, "" ]).group(:void_reason).count.sort_by { |_, c| -c }.first(8).map { |r, c| { reason: r, count: c } },
        staff: all.where.not(membership_id: nil).distinct.pluck(:membership_id, :user_name).map { |id, n| { id: id, name: n } } }
    end

    def detail_kind(e)
      return e.event_type unless e.event_type == "edited"
      d = e.diff || {}
      added = Array(d["added"]).size; removed = Array(d["removed"]).size + Array(d["reduced"]).size
      added.positive? && removed.zero? ? "items_added" : removed.positive? ? "items_removed" : (d.empty? ? "no_change" : "modified")
    end

    def detail_text(e)
      d = e.diff || {}
      parts = []
      parts << "Added: #{Array(d['added']).map { |i| "#{i['quantity']} × #{i['name']}" }.join(', ')}" if Array(d["added"]).any?
      parts << "Removed: #{Array(d['removed']).map { |i| i['name'] }.join(', ')}" if Array(d["removed"]).any?
      parts << "Reduced: #{Array(d['reduced']).map { |i| i['name'] }.join(', ')}" if Array(d["reduced"]).any?
      parts << e.note if e.note.present?
      parts.join(" · ")
    end

    # Delivery Riders: the rider report with pending and cancelled, filtered by rider and status.
    def riders(branch:, from:, to:, rider_id: nil, status: nil)
      r = Riders.run(branch: branch, from: from, to: to)
      rows = r[:rows]
      rows = rows.select { |x| x[:rider][:id] == rider_id } if rider_id.present?
      rows = rows.select { |x| x[:rider][:status] == status } if status.present?
      list = rows.each_with_index.map do |x, i|
        { rank: i + 1, rider_id: x[:rider][:id], rider: x[:rider][:name], phone: x[:rider][:phone], total: x[:assigned], completed: x[:completed], pending: x[:open], cancelled: x[:failed], order_value_minor: x[:order_value_minor],
          fees_minor: x[:charges_minor], success_percent: x[:assigned].zero? ? 0 : (x[:completed] * 100.0 / x[:assigned]).round, status: x[:rider][:status], avg_minutes: x[:avg_minutes] }
      end
      { from: from, to: to,
        cards: { riders: Rider.where(archived_at: nil).where("branch_id = ? OR branch_id IS NULL", branch.id).count, active: list.count { |x| x[:total].positive? }, deliveries: list.sum { |x| x[:total] }, completed: list.sum { |x| x[:completed] },
                 order_value_minor: list.sum { |x| x[:order_value_minor] }, fees_minor: list.sum { |x| x[:fees_minor] } },
        rows: list, riders_list: Rider.where(archived_at: nil).order(:name).pluck(:id, :name).map { |id, n| { id: id, name: n } } }
    end

    # Voucher Performance: what the campaigns cost and earned, the personal code lifecycle, failures and the ledger.
    def vouchers(branch:, from:, to:, kind: nil, batch_id: nil, q: nil)
      orders = Order.where(branch_id: branch.id, business_day: from..to)
      redeemed = DiscountApplied.joins(:order).where(kind: "voucher").merge(orders.where(status: SOLD)).includes(order: :customer)
      reversed = DiscountApplied.joins(:order).where(kind: "voucher").merge(orders.where(status: %w[voided refunded]))
      vouchers = Voucher.where(id: redeemed.pluck(:voucher_id).compact).includes(:voucher_batch).index_by(&:id)
      rows = redeemed.to_a.each { |d| d.define_singleton_method(:voucher) { vouchers[d.voucher_id] } }
      rows = rows.select { |d| d.voucher&.voucher_batch_id == batch_id } if batch_id.present?
      rows = rows.select { |d| d.voucher&.voucher_batch&.kind == kind } if kind.present?
      rows = rows.select { |d| [ d.voucher&.code, d.order.label, d.order.customer&.name ].compact.any? { |s| s.to_s.downcase.include?(q.downcase) } } if q.present?
      given = rows.sum(&:amount_minor); moved = rows.sum { |d| d.order.total_minor }
      window = branch.business_day_end_at(from - 1)...branch.business_day_end_at(to)
      personal = Voucher.joins(:voucher_batch).where(voucher_batches: { kind: "personal" })
      made = personal.where(created_at: window)
      attempts = VoucherAttempt.where(business_day: from..to)
      names = Membership.unscoped.includes(:user).where(id: rows.map(&:applied_by_membership_id).compact.uniq).index_by(&:id)
      per_batch = rows.group_by { |d| d.voucher&.voucher_batch_id }
      batches = VoucherBatch.unscope(where: :archived_at).order(created_at: :desc).map do |b|
        ds = per_batch[b.id] || []
        vs = Voucher.where(voucher_batch_id: b.id)
        { batch_id: b.id, batch: b.name, offer: Marketing::Vouchers.value_text(b), kind: b.kind, made: vs.count, sent: vs.where.not(sent_at: nil).count, used: ds.size,
          rate_percent: vs.count.zero? ? 0 : (ds.size * 100.0 / vs.count).round(1), discount_minor: ds.sum(&:amount_minor), revenue_minor: ds.sum { |d| d.order.total_minor }, avg_basket_minor: ds.empty? ? 0 : ds.sum { |d| d.order.total_minor } / ds.size }
      end
      { from: from, to: to,
        cards: { redemptions: rows.size, discount_minor: given, revenue_minor: moved, net_revenue_minor: moved - given, discount_ratio_percent: moved.positive? ? (given * 100.0 / moved).round(1) : 0, reversed: reversed.count },
        lifecycle: { made: made.count, sent: made.where.not(sent_at: nil).count, redeemed: made.where(status: "redeemed").count, cancelled: made.where(status: "void").count,
                     usable: personal.where(status: "issued").where("voucher_batches.expires_on IS NULL OR voucher_batches.expires_on >= ?", Date.current).count,
                     expired_unused: personal.where(status: "issued").where("voucher_batches.expires_on < ?", Date.current).count,
                     rate_percent: made.count.zero? ? 0 : (made.where(status: "redeemed").count * 100.0 / made.count).round(1) },
        per_day: rows.group_by { |d| d.order.business_day }.sort.map { |d, ds| { date: d, discount_minor: ds.sum(&:amount_minor), redeemed: ds.size } },
        attempts: { redeemed: rows.size, failed: attempts.count, reasons: attempts.group(:reason).count.sort_by { |_, c| -c }.map { |r, c| { reason: r, count: c } } },
        by_cashier: rows.group_by(&:applied_by_membership_id).map { |m, ds| { name: names[m]&.user&.name || "Unknown", redemptions: ds.size, discount_minor: ds.sum(&:amount_minor) } }.sort_by { |r| -r[:redemptions] },
        batches: batches,
        ledger: rows.sort_by { |d| -d.created_at.to_i }.first(LIST).map { |d| { id: d.id, at: d.created_at, code: d.voucher&.code, batch: d.voucher&.voucher_batch&.name, order_id: d.order_id, order: d.order.label, customer: d.order.customer&.name,
                                                                                 cashier: names[d.applied_by_membership_id]&.user&.name, discount_minor: d.amount_minor, order_total_minor: d.order.total_minor, status: d.order.spec_status } },
        batch_list: VoucherBatch.unscope(where: :archived_at).order(:name).pluck(:id, :name, :kind).map { |id, n, k| { id: id, name: n, kind: k } } }
    end

    # Loyalty Points: what the programme gave, what came back and what is still owed, with the movement ledger.
    def loyalty(branch:, from:, to:, movement: nil, q: nil)
      window = branch.business_day_end_at(from - 1)...branch.business_day_end_at(to)
      scope = LoyaltyTransaction.where(occurred_at: window)
      issued = scope.where(kind: "earn").sum(:points)
      taken_back = -scope.where.not(kind: %w[earn redeem]).where("points < 0").sum(:points)
      redeemed = -scope.where(kind: "redeem").sum(:points)
      value = DiscountApplied.where(kind: "loyalty", order_id: scope.where(kind: "redeem").where.not(order_id: nil).select(:order_id)).sum(:amount_minor)
      rupees_per_point = Loyalty.settings(branch.business)["loyalty_rupees_per_point"].to_i.clamp(1, 1_000_000)
      worth = redeemed.positive? ? (value.to_f / redeemed).round : nil
      outstanding = Customer.active.sum(:loyalty_points)
      orders = Revenue.sold(Order.where(branch_id: branch.id, business_day: from..to))
      earned_orders = scope.where(kind: "earn").where.not(order_id: nil).distinct.count(:order_id)
      earned_sales = orders.where(id: scope.where(kind: "earn").select(:order_id)).sum(:total_minor)
      ledger = scope.includes(:customer).order(occurred_at: :desc)
      ledger = ledger.where(kind: { "earned" => "earn", "redeemed" => "redeem", "adjusted" => "adjust", "reversed" => %w[refund expire], "restored" => "restore" }[movement] || movement) if movement.present?
      ledger = ledger.where(customer_id: Customer.lookup(q).select(:id)) if q.present?
      ledger = ledger.limit(LIST).to_a
      names = Membership.unscoped.includes(:user).where(id: ledger.map(&:by_membership_id).compact.uniq).index_by(&:id)
      order_labels = Order.where(id: ledger.map(&:order_id).compact).to_h { |o| [ o.id, o.label ] }
      { from: from, to: to,
        cards: { issued: issued, taken_back: taken_back, net_issued: issued - taken_back, redeemed: redeemed, redemption_rate_percent: issued.zero? ? 0 : (redeemed * 100.0 / issued).round(1), discount_minor: value,
                 point_worth_minor: worth, rupees_per_point: rupees_per_point, outstanding: outstanding, liability_minor: outstanding * (worth || 100), never_redeemed: Customer.active.where("loyalty_points > 0").where.not(id: LoyaltyTransaction.where(kind: "redeem").select(:customer_id)).count,
                 orders: orders.count, orders_earned: earned_orders, attach_rate_percent: orders.count.zero? ? 0 : (earned_orders * 100.0 / orders.count).round(1), sales_earned_minor: earned_sales, cost_minor: value },
        ledger: ledger.map { |t| { id: t.id, at: t.occurred_at, customer_id: t.customer_id, customer: t.customer&.name, kind: t.kind, points: t.points, balance_after: t.balance_after, order_id: t.order_id, order: order_labels[t.order_id], note: t.note, by: names[t.by_membership_id]&.user&.name } } }
    end

    # Regular Discount Report: what the returning-customer rewards cost and whether people came back.
    def regular_discounts(branch:, from:, to:, tier_id: nil, q: nil)
      sold = Order.where(branch_id: branch.id, business_day: from..to, status: SOLD)
      rewards = DiscountApplied.joins(:order).where(kind: "regular").merge(sold).includes(order: :customer)
      rewards = rewards.where(regular_discount_tier_id: tier_id) if tier_id.present?
      rewards = rewards.where(orders: { customer_id: Customer.lookup(q).select(:id) }) if q.present?
      list = rewards.to_a
      tiers = RegularDiscountTier.unscope(where: :archived_at).index_by(&:id)
      total_reward = list.sum(&:amount_minor)
      rewarded_sales = list.sum { |d| d.order.total_minor }
      by_customer = list.group_by { |d| d.order.customer_id }
      came_back = 0; gaps = []; aways = []
      by_customer.each do |cid, ds|
        next unless cid
        ds.each do |d|
          prev = Order.where(customer_id: cid, status: SOLD).where("placed_at < ?", d.order.placed_at || d.order.created_at).order(placed_at: :desc).first
          aways << ((d.order.placed_at || d.order.created_at).to_date - (prev.placed_at || prev.created_at).to_date).to_i if prev
        end
        nxt = Order.where(customer_id: cid, status: SOLD).where("placed_at > ?", ds.map { |d| d.order.placed_at || d.order.created_at }.min).order(:placed_at).first
        if nxt
          came_back += 1
          first = ds.map { |d| d.order.placed_at || d.order.created_at }.min
          gaps << ((nxt.placed_at || nxt.created_at).to_date - first.to_date).to_i
        end
      end
      median = ->(a) { a.empty? ? nil : a.sort[a.size / 2] }
      { from: from, to: to,
        cards: { rewards: list.size, total_reward_minor: total_reward, share_percent: sold.count.zero? ? 0 : (list.size * 100.0 / sold.count).round(1), cost_minor: total_reward, rewarded_sales_minor: rewarded_sales,
                 came_back: came_back, customers_rewarded: by_customer.keys.compact.size, return_gap_days: median.call(gaps), rewarded_more_than_once: by_customer.count { |cid, ds| cid && ds.size > 1 },
                 avg_time_away_days: aways.empty? ? nil : (aways.sum.to_f / aways.size).round(1), avg_ticket_minor: list.empty? ? 0 : rewarded_sales / list.size },
        by_tier: list.group_by(&:regular_discount_tier_id).map { |tid, ds| t = tiers[tid]; { tier_id: tid, tier: t&.name || "Removed tier", within_days: t&.within_days, orders: ds.size, amount_minor: ds.sum(&:amount_minor), share_percent: total_reward.positive? ? (ds.sum(&:amount_minor) * 100.0 / total_reward).round(1) : 0 } }.sort_by { |r| -r[:amount_minor] },
        ledger: list.sort_by { |d| -d.created_at.to_i }.first(LIST).map { |d| { id: d.id, at: d.created_at, customer_id: d.order.customer_id, customer: d.order.customer&.name, tier: tiers[d.regular_discount_tier_id]&.name, order_id: d.order_id, order: d.order.label, discount_minor: d.amount_minor, order_total_minor: d.order.total_minor } },
        tiers: RegularDiscountTier.active.order(:within_days).map { |t| { id: t.id, name: t.name } } }
    end

    def names_for(ids)
      Membership.unscoped.includes(:user).where(id: ids).map { |m| { id: m.id, name: m.user&.name } }.sort_by { |m| m[:name].to_s }
    end
  end
end
