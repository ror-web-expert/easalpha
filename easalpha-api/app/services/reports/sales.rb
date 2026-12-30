module Reports
  # Every report reads one branch and a business-day range. Money in minor units. Revenue, tax and the order counts
  # follow Reports::Revenue: sales on their order's day, refunds on their own day. Line and category figures are the
  # lines of paid and closed orders, less their share of what was refunded on the order (line_refunds), and leave staff
  # meals out: their lines carry menu prices the order never charged.
  class Sales
    attr_reader :branch, :from, :to

    def initialize(branch:, from:, to:)
      @branch, @from, @to = branch, from, to
    end

    def revenue = @revenue ||= Revenue.period(branch: branch, from: from, to: to)
    def paid = revenue.orders
    def all = Order.where(branch_id: branch.id, business_day: from..to)
    def payments = Payment.where(branch_id: branch.id, business_day: from..to, status: "captured")
    # Lines that were sold: paid and closed orders, staff meals left out.
    def sold_lines = OrderItem.joins(:order).where(orders: { branch_id: branch.id, business_day: from..to, status: %w[paid closed], is_staff_meal: false }).where.not(status: "cancelled")

    LineRefund = Struct.new(:product_id, :deal_id, :name, :unit, :category_id, :total_minor, :net_minor, keyword_init: true)

    # What part refunds took off each sold line: { order item id => LineRefund }. A part refund is an amount on the
    # order, so it is shared over the order's lines by their totals, and it comes off with the line whatever day it was
    # made, as a line refunded in full leaves these reports whatever day that was. Until 30 Dec 2026 a full refund was
    # left out here and a part refund was not, so Rs 300 back on a Rs 1,000 order still read Rs 1,000 of item sales.
    # total_minor is with exclusive tax, as line_total_minor is; net_minor before it.
    def line_refunds
      @line_refunds ||= begin
        orders = Order.where(branch_id: branch.id, business_day: from..to, status: %w[paid closed], is_staff_meal: false)
        back = Revenue.refund_lines(Refund.where(order_id: orders.select(:id)).joins(:order)).group_by { |l| l.order.id }
        lines = back.empty? ? {} : OrderItem.where(order_id: back.keys).where.not(status: "cancelled").includes(:product).order(:id).group_by(&:order_id)
        back.each_with_object({}) do |(order_id, refunds), out|
          items = lines[order_id].to_a
          sales, tax = %i[sales tax].map { |k| refunds.sum { |l| l.parts[k] } }
          totals = Finance::Journal.allocate(sales + tax, items.to_h { |i| [ i, i.line_total_minor ] })
          nets = Finance::Journal.allocate(sales, items.to_h { |i| [ i, i.line_total_minor - i.line_tax_minor ] })
          items.each do |i|
            out[i.id] = LineRefund.new(product_id: i.product_id, deal_id: i.deal_id, name: i.name_snapshot, unit: i.unit, category_id: i.product&.category_id, total_minor: totals[i], net_minor: nets[i])
          end
        end
      end
    end

    def overview
      t = revenue.totals
      count = t[:orders]
      revenue_minor = t[:revenue_minor]
      { from: from, to: to, orders: count, revenue_minor: revenue_minor, subtotal_minor: t[:subtotal_minor], discount_minor: t[:discount_minor],
        tax_minor: t[:tax_minor], service_charge_minor: t[:parts][:service_charge], tips_minor: t[:tips_minor], refunds_minor: t[:refunds_minor],
        average_order_minor: count.zero? ? 0 : revenue_minor / count, voided: all.where(status: "voided").count, voided_minor: all.where(status: "voided").sum(:total_minor),
        staff_meals: all.where(is_staff_meal: true).count, open: all.open.count, open_minor: all.open.sum(:total_minor),
        by_payment_method: payments.group(:method_code).sum(:amount_minor), refunds_by_payment_method: Refund.where(branch_id: branch.id, business_day: from..to).by_method_code, by_order_type: revenue.grouped(:order_type).transform_values { |r| r[:revenue_minor] },
        by_source: revenue.grouped(:source).transform_values { |r| r[:revenue_minor] }, customers: paid.where.not(customer_id: nil).distinct.count(:customer_id) }
    end

    def by_day
      revenue.grouped(:business_day).sort_by(&:first).map { |d, r| { business_day: d }.merge(r) }
    end

    # By the hour the order was settled (paid, or closed without a payment), in the branch's own zone.
    def by_hour
      rows = revenue.grouped(:hour, tz: branch.time_zone)
      (0..23).map { |h| { hour: h, orders: rows.dig(h, :orders) || 0, revenue_minor: rows.dig(h, :revenue_minor) || 0 } }
    end

    # A line's quantity is in its unit: pieces, or the weight of an item sold by weight (kg, g). Quantities in
    # different units are never added together.
    PIECES = "pcs".freeze

    # revenue_minor here is the lines' own total: item sales including exclusive tax, after discounts and refunds. The
    # service charge, delivery charge and rounding are on no line, so it does not match the period's revenue.
    def items(limit: 50)
      rows = sold_lines.group(:product_id, :deal_id, :name_snapshot, :unit).pluck(Arel.sql("product_id, deal_id, name_snapshot, unit, sum(quantity), sum(line_total_minor), sum(line_discount_minor), count(distinct order_id)"))
      back = line_refunds.values.group_by { |r| [ r.product_id, r.deal_id, r.name, r.unit ] }.transform_values { |rs| rs.sum(&:total_minor) }
      rows.map { |pid, did, name, unit, qty, total, disc, orders| { product_id: pid, deal_id: did, name: name, unit: unit.presence || PIECES, quantity: qty.to_f, revenue_minor: total.to_i - back[[ pid, did, name, unit ]].to_i, discount_minor: disc.to_i, orders: orders } }
          .sort_by { |r| -r[:revenue_minor] }.first(limit)
    end

    # Per category: the quantities by unit (quantity only when the category sold in one unit) and item sales as in items.
    def categories
      rows = sold_lines.joins("LEFT JOIN products ON products.id = order_items.product_id").joins("LEFT JOIN categories ON categories.id = products.category_id")
                       .group("categories.id", "categories.name", "order_items.unit")
                       .pluck(Arel.sql("categories.id, coalesce(categories.name, 'Deals and open items'), order_items.unit, sum(order_items.quantity), sum(order_items.line_total_minor)"))
      back = line_refunds.values.group_by(&:category_id).transform_values { |rs| rs.sum(&:total_minor) }
      rows.group_by { |id, name, *| [ id, name ] }.map do |(id, name), rs|
        quantities = rs.each_with_object(Hash.new(0)) { |(_, _, unit, qty, _), h| h[unit.presence || PIECES] += qty.to_f }
        { category_id: id, name: name, quantity: quantities.size == 1 ? quantities.values.first : nil, quantities: {}.merge(quantities), revenue_minor: rs.sum { |r| r[4].to_i } - back[id].to_i }
      end.sort_by { |r| -r[:revenue_minor] }
    end

    def cashiers
      rows = revenue.grouped(:completed_by_membership_id)
      names = Membership.unscoped.includes(:user).where(id: rows.keys.compact).index_by(&:id)
      rows.map { |mid, r| { membership_id: mid, name: names[mid]&.user&.name, orders: r[:orders], revenue_minor: r[:revenue_minor], discount_minor: r[:discount_minor],
                            voids: all.where(status: "voided").joins(:voids).where(voids: { by_membership_id: mid }).count } }.sort_by { |r| -r[:revenue_minor] }
    end

    # SPEC Order Takers, "orders punched per order taker". Since 8 Dec 2026 (docs/FLOWS.md, D3) an
    # order is credited to the waiter the till picked on it, else to who punched it, so one cashier punching for the whole
    # floor no longer takes every sale. Sales by the one revenue rule; items are the sold lines; open bills are the
    # period's open orders and what is still due on them (the money a waiter has yet to bring to the till); voids too.
    def order_takers
      key = Arel.sql(Revenue::ORDER_TAKER_SQL)
      rows = revenue.grouped(:order_taker)
      items = sold_lines.group(key).count
      open = all.open.where.not(status: "draft").group(key).pluck(key, Arel.sql("COUNT(*)"), Arel.sql("COALESCE(SUM(GREATEST(orders.total_minor - orders.paid_minor, 0)), 0)")).to_h { |mid, c, due| [ mid, { orders: c.to_i, due_minor: due.to_i } ] }
      voids = all.where(status: "voided").group(key).count
      ids = (rows.keys + items.keys + open.keys + voids.keys).compact.uniq
      names = Membership.unscoped.includes(:user, :role).where(id: ids).index_by(&:id)
      ids.map do |mid|
        r = rows[mid] || { orders: 0, revenue_minor: 0 }
        { membership_id: mid, name: names[mid]&.user&.name, role: names[mid]&.role&.name, orders: r[:orders], revenue_minor: r[:revenue_minor],
          average_minor: r[:orders].zero? ? 0 : r[:revenue_minor] / r[:orders], items: items[mid] || 0,
          open_orders: open.dig(mid, :orders) || 0, open_minor: open.dig(mid, :due_minor) || 0, voids: voids[mid] || 0 }
      end.sort_by { |r| [ -r[:revenue_minor], -r[:open_orders] ] }
    end

    # The same per business day, for the daily table: one row per waiter and day, by the one revenue rule (a refund comes
    # off its waiter on the day it was made).
    def order_takers_daily
      key = Arel.sql(Revenue::ORDER_TAKER_SQL)
      out = Hash.new { |h, k| h[k] = { orders: 0, revenue_minor: 0 } }
      paid.group(key, :business_day).pluck(key, :business_day, Arel.sql("COUNT(*)"), Arel.sql("COALESCE(SUM(orders.total_minor), 0)")).each { |mid, day, c, t| out[[ mid, day ]] = { orders: c.to_i, revenue_minor: t.to_i } }
      revenue.refunds.each { |l| out[[ l.order.order_taker_membership_id, l.business_day ]][:revenue_minor] -= l.revenue_minor }
      names = Membership.unscoped.includes(:user).where(id: out.keys.map(&:first).compact.uniq).index_by(&:id)
      out.map { |(mid, day), r| { business_day: day, membership_id: mid, name: names[mid]&.user&.name, orders: r[:orders], revenue_minor: r[:revenue_minor] } }
         .sort_by { |r| [ r[:business_day].to_s, -r[:revenue_minor] ] }
    end

    def voids
      rows = Void.joins(:order).where(orders: { branch_id: branch.id, business_day: from..to }).includes(:order).order(voided_at: :desc)
      names = Membership.unscoped.includes(:user).where(id: rows.map { |v| [ v.by_membership_id, v.approved_by_membership_id ] }.flatten.compact.uniq).index_by(&:id)
      { count: rows.count, amount_minor: rows.sum(:amount_minor),
        rows: rows.map { |v| { order_id: v.order_id, label: v.order.label, amount_minor: v.amount_minor, reason: v.reason, stock_action: v.stock_action, by: names[v.by_membership_id]&.user&.name, approved_by: names[v.approved_by_membership_id]&.user&.name, at: v.voided_at } } }
    end

    # The discounts of the period's sales. The rows are the discounts given on orders (by hand, coupons, vouchers,
    # loyalty); a discount set on the product itself has no row, so it is product_discount_minor, and with it
    # total_minor is the overview's discount figure. Only the latest ROW_LIMIT rows are listed (rows_shown of count).
    ROW_LIMIT = 200

    def discounts
      rows = DiscountApplied.joins(:order).merge(paid).includes(:order).order(created_at: :desc)
      listed = rows.first(ROW_LIMIT)
      names = Membership.unscoped.includes(:user).where(id: listed.map { |d| [ d.applied_by_membership_id, d.approved_by_membership_id ] }.flatten.compact.uniq).index_by(&:id)
      given = rows.sum(:amount_minor)
      total = revenue.totals[:discount_minor]
      { count: rows.count, amount_minor: given, product_discount_minor: total - given, total_minor: total, by_reason: rows.reorder(nil).group(:reason).sum(:amount_minor),
        rows_shown: listed.size,
        rows: listed.map { |d| { order_id: d.order_id, label: d.order.label, kind: d.kind, value: d.value.to_f, amount_minor: d.amount_minor, reason: d.reason, by: names[d.applied_by_membership_id]&.user&.name, approved_by: names[d.approved_by_membership_id]&.user&.name, at: d.created_at } } }
    end

    def modified
      ids = KitchenTicket.where(branch_id: branch.id, kind: %w[changed cancelled]).joins(:order).where(orders: { business_day: from..to }).distinct.pluck(:order_id)
      Order.where(id: ids).includes(:kitchen_tickets).order(placed_at: :desc).map { |o| { order_id: o.id, label: o.label, status: o.status, total_minor: o.total_minor, tickets: o.kitchen_tickets.map { |t| { kind: t.kind, at: t.created_at, lines: t.lines.map { |l| l["name"] } } } } }
    end

    # Every customer who bought in the period (or only the top limit by revenue).
    def customers(limit: nil)
      rows = revenue.grouped(:customer_id).except(nil)
      last = paid.where(customer_id: rows.keys).group(:customer_id).maximum(:paid_at)
      custs = Customer.where(id: rows.keys).index_by(&:id)
      rows.map { |cid, r| cu = custs[cid]; { customer_id: cid, name: cu&.name, phone: cu&.phone, orders: r[:orders], revenue_minor: r[:revenue_minor], last_order_at: last[cid], balance_minor: cu&.balance_minor } }
          .sort_by { |r| -r[:revenue_minor] }.then { |list| limit ? list.first(limit) : list }
    end

    # Each shift's sales, its refunds and its net sales after them, by the one revenue rule: a sale in the shift that
    # took its order, a refund in the shift that gave it back, and money handed back on an open order no refund. The Z
    # report's own net is before refunds, which it lists on a line of their own; an open shift has none stored yet.
    def shifts(only_membership_id: nil)
      scope = Shift.where(branch_id: branch.id, business_day: from..to)
      scope = scope.where(cashier_membership_id: only_membership_id) if only_membership_id
      rows = scope.order(opened_at: :desc).to_a
      ids = rows.map(&:id)
      sales = Revenue.sold(Order.where(shift_id: ids)).group(:shift_id).sum(:total_minor)
      refunds = Revenue.refund_lines(Refund.where(shift_id: ids).joins(:order)).group_by { |l| l.refund.shift_id }.transform_values { |lines| lines.sum(&:revenue_minor) }
      rows.map do |s|
        sold, back = sales[s.id].to_i, refunds[s.id].to_i
        ShiftSerializers.shift(s, with_expected: true).merge(cashier: Membership.unscoped.includes(:user).find_by(id: s.cashier_membership_id)&.user&.name,
                                                             sales_minor: sold, refunds_minor: back, net_sales_minor: sold - back)
      end
    end
  end
end
