module Reports
  # SPEC report catalogue additions: Grand Report shares, Sales detail, Sales Calendar, Operations, Loyalty Points.
  module Catalogue
    module_function

    # The statuses of an order that is with the customer or on its way and can still be owed: every open status but a
    # draft or held bill, which was never placed. 29 Dec 2026 review: the Grand Report's own list stopped at served and
    # left out dispatched (a delivery's served), so a cash-on-delivery order out with the rider was missing from Unpaid
    # while Order Breakdown, the Cashier Till report and the Sales overview all counted it. The daily UNPAID column
    # (Reports::Arfapos.grand_detail) reads this list too, so the card and the column cannot drift apart again.
    UNPAID_OPEN_STATUSES = (Order::OPEN_STATUSES - %w[draft held]).freeze

    # Grand Report: every payment method with count and share, Unpaid and Complimentary as a share of sales, plus
    # payments received against customer accounts.
    def grand(branch:, from:, to:)
      # Sales by the one revenue rule (Reports::Revenue), the overview's figure on the same page.
      sold = Revenue.period(branch: branch, from: from, to: to).totals
      payments = Payment.where(branch_id: branch.id, business_day: from..to, status: "captured")
      sales = sold[:revenue_minor]
      collected = payments.sum(:amount_minor)
      # Shares are of the money collected in the period, so they always add up to 100 even when a paid order was later
      # reopened or refunded (its payments stay on the books while the order leaves the paid set).
      methods = payments.group(:method_code).pluck(Arel.sql("method_code, count(*), sum(amount_minor)")).map do |code, c, amt|
        { method: code, count: c, amount_minor: amt.to_i, share_percent: collected.zero? ? 0 : (amt.to_i * 100.0 / collected).round(1) }
      end
      # What went back through each method in the period, and what the method keeps (30 Dec 2026: refunds were one
      # figure for the period, on no method). A method that only gave money back in the period has a row too.
      back = Refund.where(branch_id: branch.id, business_day: from..to).by_method_code
      (back.keys - methods.map { |r| r[:method] }).each { |code| methods << { method: code, count: 0, amount_minor: 0, share_percent: 0 } }
      methods = methods.map { |r| r.merge(refunds_minor: back[r[:method]].to_i, net_minor: r[:amount_minor] - back[r[:method]].to_i) }.sort_by { |r| -r[:amount_minor] }
      unpaid = Order.where(branch_id: branch.id, business_day: from..to).where(status: UNPAID_OPEN_STATUSES).where("paid_minor < total_minor")
      unpaid_direct = Order.where(branch_id: branch.id, business_day: from..to, unpaid_direct: true)
      complimentary = Order.where(branch_id: branch.id, business_day: from..to, is_staff_meal: true)
      account_receipts = CustomerPayment.where(branch_id: branch.id, business_day: from..to, direction: "received")
      direct_only = unpaid_direct.where.not(id: unpaid.select(:id))
      # Unpaid: open orders not yet paid in full and orders completed unpaid, one amount for the figure and its share.
      unpaid_minor = unpaid_amount(unpaid) + unpaid_amount(direct_only)
      { from: from, to: to, sales_minor: sales, orders: sold[:orders], methods: methods, methods_total_minor: collected, collected_minor: collected,
        refunds_minor: back.values.sum, net_collected_minor: collected - back.values.sum,
        unpaid: { count: unpaid.count + direct_only.count, amount_minor: unpaid_minor, share_percent: sales.zero? ? 0 : (unpaid_minor * 100.0 / sales).round(1) },
        complimentary: { count: complimentary.count, amount_minor: complimentary.sum(:subtotal_minor), share_percent: sales.zero? ? 0 : (complimentary.sum(:subtotal_minor) * 100.0 / sales).round(1) },
        account_receipts: { count: account_receipts.count, amount_minor: account_receipts.sum(:amount_minor), by_method: account_receipts.joins(:payment_method).group("payment_methods.code").sum(:amount_minor) },
        on_account_minor: payments.by_method_kind("khata").sum(:amount_minor) }
    end

    def unpaid_amount(scope) = scope.sum("total_minor - paid_minor").to_i

    # Sales: the detail table, one row per order sold in the period (refunded since included: each was a sale on its
    # day). The totals follow the one revenue rule and are summed on the orders alone (with the lines joined in, every
    # order's figures counted once per line), less the refunds made in the period.
    def sales_detail(branch:, from:, to:, cursor: nil, limit: nil, order_type: nil, source: nil)
      period = Revenue.period(branch: branch, from: from, to: to, **{ order_type: order_type.presence, source: source.presence }.compact)
      scope = period.orders.includes(:customer, :items).order(placed_at: :desc, created_at: :desc)
      rows, next_cursor = Paginator.call(scope, cursor: cursor, limit: limit || 100, order_column: :created_at)
      t = period.totals
      names = Membership.unscoped.includes(:user).where(id: rows.map { |o| [ o.taken_by_membership_id, o.completed_by_membership_id ] }.flatten.compact.uniq).index_by(&:id)
      { data: rows.map { |o| { id: o.id, label: o.label, business_day: o.business_day, placed_at: o.placed_at, order_type: o.order_type, source: o.source, status: o.spec_status, payment_status: o.spec_payment_status,
                                 customer: o.customer&.name, taken_by: names[o.taken_by_membership_id]&.user&.name, completed_by: names[o.completed_by_membership_id]&.user&.name, items: o.items.count { |i| !i.cancelled? },
                                 subtotal_minor: o.subtotal_minor, discount_minor: o.discount_minor, tax_minor: o.tax_minor, service_charge_minor: o.service_charge_minor, delivery_charge_minor: o.delivery_charge_minor,
                                 total_minor: o.total_minor, payment_method_summary: o.payment_method_summary } },
        next_cursor: next_cursor,
        totals: { orders: t[:orders], gross_minor: t[:gross_minor], refunds_minor: t[:refunds_minor], revenue_minor: t[:revenue_minor], discount_minor: t[:discount_minor], tax_minor: t[:tax_minor] } }
    end

    # Sales Calendar: day by day for a month, in a grid the screen can draw; a refund on the day it was made.
    def calendar(branch:, month:)
      from, to = month.beginning_of_month, month.end_of_month
      by_day = Revenue.period(branch: branch, from: from, to: to).grouped(:business_day)
      days = (from..to).map { |d| { date: d, wday: d.wday, orders: by_day.dig(d, :orders) || 0, revenue_minor: by_day.dig(d, :revenue_minor) || 0 } }
      best = days.max_by { |d| d[:revenue_minor] }
      { month: from, days: days, totals: { orders: days.sum { |d| d[:orders] }, revenue_minor: days.sum { |d| d[:revenue_minor] }, average_day_minor: days.count { |d| d[:orders].positive? }.then { |n| n.zero? ? 0 : days.sum { |d| d[:revenue_minor] } / n },
                                            best_day: best && best[:revenue_minor].positive? ? best[:date] : nil } }
    end

    # Operations: throughput. Orders per hour, time to ready, time to complete, delivery time, cancelled and modified.
    def operations(branch:, from:, to:)
      all = Order.where(branch_id: branch.id, business_day: from..to)
      # The orders sold, as the Sales report counts them (Reports::Revenue): staff meals are no sale.
      paid = Revenue.sold(all)
      # An order the kitchen timer made ready was timed by nobody (Kitchen::Timer).
      prep = paid.where("kitchen_auto IS DISTINCT FROM 'ready'").where.not(placed_at: nil).where.not(ready_at: nil).pluck(:placed_at, :ready_at).map { |a, b| (b - a) / 60 }
      complete = paid.where.not(placed_at: nil).where.not(closed_at: nil).pluck(:placed_at, :closed_at).map { |a, b| (b - a) / 60 }
      deliveries = Delivery.joins(:order).where(orders: { branch_id: branch.id, business_day: from..to }, status: "delivered").where.not(assigned_at: nil).where.not(delivered_at: nil).pluck(:assigned_at, :delivered_at).map { |a, b| (b - a) / 60 }
      # placed_at is stored in UTC; count by the hour in the branch's own zone
      hour_sql = "EXTRACT(HOUR FROM (placed_at AT TIME ZONE 'UTC') AT TIME ZONE '#{branch.time_zone}')"
      by_hour = paid.where.not(placed_at: nil).group(Arel.sql(hour_sql)).pluck(Arel.sql(hour_sql), Arel.sql("count(*)")).to_h { |h, c| [ h.to_i, c ] }
      days = (to - from).to_i + 1
      items = OrderItem.joins(:order).where(orders: { id: paid.select(:id) }).where.not(status: "cancelled").sum(:quantity)
      { from: from, to: to, orders: paid.count, orders_per_day: (paid.count.to_f / days).round(1), items_per_order: paid.count.zero? ? 0 : (items / paid.count).round(2),
        avg_prep_minutes: avg(prep), avg_complete_minutes: avg(complete), avg_delivery_minutes: avg(deliveries), peak_hour: by_hour.max_by { |_, c| c }&.first,
        by_hour: (0..23).map { |h| { hour: h, orders: by_hour[h] || 0 } }, cancelled: all.where(status: "voided").count, modified: all.where("edit_count > 0").count, reopened: all.where("reopen_count > 0").count,
        by_type: paid.group(:order_type).count, by_source: paid.group(:source).count, tables_turned: paid.where.not(table_id: nil).count }
    end

    def avg(list) = list.empty? ? nil : (list.sum / list.size).round(1)

    # Loyalty Points: issued and redeemed over the period, by day and by customer. Points belong to the customer, not
    # to a branch, so the points and their redeemed value are the whole business's. The period is the branch's
    # business days (its own time zone and day end), and each movement counts on the business day it was made.
    def loyalty_points(branch:, from:, to:)
      scope = LoyaltyTransaction.where(occurred_at: branch.business_day_end_at(from - 1)...branch.business_day_end_at(to))
      issued = scope.where(kind: "earn").sum(:points)
      redeemed = -scope.where(kind: "redeem").sum(:points)
      by_day = scope.pluck(:occurred_at, :kind, :points).each_with_object(Hash.new { |h, k| h[k] = { issued: 0, redeemed: 0, adjusted: 0 } }) do |(at, k, pts), h|
        key = k == "earn" ? :issued : (k == "redeem" ? :redeemed : :adjusted)
        h[branch.business_day_for(at)][key] += k == "redeem" ? -pts : pts
      end
      top = scope.group(:customer_id).sum(:points).sort_by { |_, p| -p }.first(20)
      customers = Customer.where(id: top.map(&:first)).index_by(&:id)
      # The value of the points redeemed in the same movements: the loyalty discounts on their orders, wherever the order was.
      redeemed_value = DiscountApplied.where(kind: "loyalty", order_id: scope.where(kind: "redeem").where.not(order_id: nil).select(:order_id)).sum(:amount_minor)
      { from: from, to: to, issued: issued, redeemed: redeemed, adjusted: scope.where(kind: %w[adjust refund expire]).sum(:points), outstanding: Customer.active.sum(:loyalty_points),
        redeemed_value_minor: redeemed_value,
        by_day: by_day.sort.map { |d, v| { date: d }.merge(v) }, top_customers: top.map { |id, p| { customer_id: id, name: customers[id]&.name, points: p } },
        options: LoyaltyRedemptionOption.active.map { |o| MarketingSerializers.redemption_option(o) } }
    end
  end
end
