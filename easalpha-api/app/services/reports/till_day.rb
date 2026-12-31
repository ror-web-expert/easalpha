module Reports
  # The till's Daily sales popup (EASALPHA_POS_SPEC 1.7; Part 2, 2.3 and 2.4): one business day of one branch. Sales follow
  # the one revenue rule (Reports::Revenue) and the counts the Grand Report's (Reports::Catalogue), so the popup and the
  # admin's reports always say the same.
  module TillDay
    module_function

    BOOK_LIMIT = 500

    def build(branch:, day:, accounts: nil)
      grand = Catalogue.grand(branch: branch, from: day, to: day)
      sales = Sales.new(branch: branch, from: day, to: day)
      totals = sales.revenue.totals
      today = branch.business_day_for(Time.current)
      voided = Order.where(branch_id: branch.id, business_day: day, status: "voided")
      khata = Payment.where(branch_id: branch.id, business_day: day, status: "captured").by_method_kind("khata")
      { day: day, live: day == today, starts_at: branch.business_day_end_at(day - 1), ends_at: branch.business_day_end_at(day),
        sales: { total_minor: totals[:revenue_minor], orders: totals[:orders], subtotal_minor: totals[:subtotal_minor], discount_minor: totals[:discount_minor],
                 # Tax, service, delivery, tips and rounding: what stands between the items and the bills.
                 charges_minor: totals[:gross_minor] - totals[:subtotal_minor] + totals[:discount_minor], refunds_minor: totals[:refunds_minor] },
        collected: collected(branch, day, grand),
        khata: { orders: khata.distinct.count(:order_id), amount_minor: khata.sum(:amount_minor) },
        open: { orders: grand[:unpaid][:count], amount_minor: grand[:unpaid][:amount_minor] },
        cancelled: { orders: voided.count, amount_minor: voided.sum(:total_minor) },
        order_sales: order_sales(sales.paid, totals[:gross_minor]),
        items: items(sales),
        order_types: sales.revenue.grouped(:order_type).map { |type, r| { order_type: type, orders: r[:orders], amount_minor: r[:revenue_minor] } }.sort_by { |r| -r[:amount_minor] },
        cash: accounts && cash(accounts, day), day_book: accounts && day_book(accounts, day) }
    end

    # Money that came in on the day: order payments other than khata, less what went back through them, and what customers
    # paid on their accounts.
    def collected(branch, day, grand)
      khata_codes = PaymentMethod.where(kind: "khata").pluck(:code)
      names = PaymentMethod.pluck(:code, :name).to_h
      methods = grand[:methods].reject { |m| khata_codes.include?(m[:method]) }.map { |m| { name: names[m[:method]] || m[:method], count: m[:count], amount_minor: m[:net_minor] } }
      orders = methods.sum { |m| m[:amount_minor] }
      { total_minor: orders + grand[:account_receipts][:amount_minor], orders_minor: orders, accounts_minor: grand[:account_receipts][:amount_minor], methods: methods }
    end

    # Where the day's bills went, read from the orders themselves: by payment method, on khata, or unpaid. What was taken
    # above a bill (a reopened order that was lowered) comes off, so the lines always add up to the bills.
    def order_sales(sold, gross)
      paid = Payment.where(order_id: sold.select(:id), status: "captured")
      rows = paid.joins(:payment_method).group("payment_methods.name", "payment_methods.kind")
                 .pluck(Arel.sql("payment_methods.name, payment_methods.kind, COUNT(DISTINCT payments.order_id), SUM(payments.amount_minor)"))
                 .map { |name, kind, orders, amount| { name: name, kind: kind, orders: orders.to_i, amount_minor: amount.to_i } }.sort_by { |r| -r[:amount_minor] }
      khata, methods = rows.partition { |r| r[:kind] == "khata" }
      taken = paid.group(:order_id).sum(:amount_minor)
      gaps = sold.pluck(:id, :total_minor).map { |id, total| total - taken[id].to_i }
      { total_minor: gross, methods: methods, charged_minor: methods.sum { |r| r[:amount_minor] },
        khata: { orders: khata.sum { |r| r[:orders] }, amount_minor: khata.sum { |r| r[:amount_minor] } },
        unpaid: { orders: gaps.count(&:positive?), amount_minor: gaps.select(&:positive?).sum }, over_minor: -gaps.select(&:negative?).sum }
    end

    def items(sales)
      rows = sales.items(limit: BOOK_LIMIT)
      category = Product.where(id: rows.map { |r| r[:product_id] }.compact).joins(:category).pluck(:id, "categories.name").to_h
      rows.map { |r| { name: r[:name], deal: r[:deal_id].present?, category: category[r[:product_id]], quantity: r[:quantity], unit: r[:unit], amount_minor: r[:revenue_minor], orders: r[:orders] } }
    end

    # Money in and out of the accounts, by what moved it. Transfers between two of the accounts cancel out in "other".
    LINES = { sales: %w[order_payment refund], customers: %w[customer_payment customer_refund], expenses: %w[expense], suppliers: %w[supplier_payment] }.freeze

    def cash(accounts, day)
      list = accounts.order(:kind, :name).to_a
      kinds = entries(list, day).group(:kind).sum(:amount_minor)
      moved = entries(list, day).group(:payment_account_id).sum(:amount_minor)
      later = AccountEntry.where(payment_account_id: list.map(&:id)).where("business_day > ?", day).group(:payment_account_id).sum(:amount_minor)
      lines = LINES.transform_values { |ks| ks.sum { |k| kinds[k].to_i } }
      rows = list.map { |a| { id: a.id, name: a.name, kind: a.kind, change_minor: moved[a.id].to_i, balance_minor: a.current_balance_minor - later[a.id].to_i } }
      change, closing = kinds.values.sum, rows.sum { |r| r[:balance_minor] }
      lines.merge(other: change - lines.values.sum, change_minor: change, opening_minor: closing - change, closing_minor: closing, accounts: rows)
    end

    def day_book(accounts, day)
      list = accounts.to_a
      names = list.to_h { |a| [ a.id, a.name ] }
      all = entries(list, day)
      { in_minor: all.where("amount_minor > 0").sum(:amount_minor), out_minor: -all.where("amount_minor < 0").sum(:amount_minor), count: all.count,
        rows: all.order(occurred_at: :desc, created_at: :desc).limit(BOOK_LIMIT).map { |e| { id: e.id, at: e.occurred_at, kind: e.kind, account: names[e.payment_account_id], description: e.description, amount_minor: e.amount_minor } } }
    end

    def entries(list, day) = AccountEntry.where(payment_account_id: list.map(&:id), business_day: day)
  end
end
