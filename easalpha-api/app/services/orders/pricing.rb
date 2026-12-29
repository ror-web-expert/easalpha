module Orders
  # Recomputes every money field on an order from its item snapshots and discounts. Deterministic and side-effect free until save!.
  # Order-level discounts are allocated to lines in proportion to line subtotals so tax is computed on the discounted amount.
  module Pricing
    module_function

    def recalculate!(order)
      items = order.items.to_a.reject(&:cancelled?)
      items.each do |i|
        i.modifiers_minor = i.modifiers.sum { |m| (m.price_minor_snapshot * m.quantity).round }
        i.line_subtotal_minor = line_subtotal(i)
        # SPEC: the discount set on the product itself (% or Rs) comes off first.
        i.line_discount_minor = i.product_discount_minor
      end
      subtotal = items.sum(&:line_subtotal_minor)

      promotions = promotions_for(order)
      min_spends = voucher_min_spends(order)
      points_left = points_cap(order, subtotal)
      rows_minor = 0 # what the discount rows before this one took
      order.discounts.each do |d|
        if d.order_item_id
          line = items.find { |i| i.id == d.order_item_id }
          # Its line was taken off the order: it gives nothing, and its row says so. Skipped, the row kept the amount
          # it last took, and whatever adds the rows up (the discount limit first) went on counting it (29 Dec 2026 check).
          if line.nil?
            d.amount_minor = 0
            next
          end
          d.amount_minor = [ discount_amount(d, line.line_subtotal_minor), line.line_subtotal_minor - line.line_discount_minor ].min
          line.line_discount_minor += d.amount_minor
        else
          # A coupon keeps its promotion's rules on every recalculation (QA T2): it comes off the lines it is for, and
          # gives nothing while what the order comes to at its turn is below the minimum order.
          promotion = promotions[d.promotion_id]
          pool = promotion ? items.select { |i| promotion.covers?(i) } : items
          base = pool.sum { |i| i.line_subtotal_minor - i.line_discount_minor }
          below = promotion && subtotal - items.sum(&:line_discount_minor) < promotion.min_order_minor
          # So does a voucher its batch's minimum spend, and points the loyalty cap (29 Dec 2026 review,
          # orders-payments-server-4): both were checked once, when they went on, and removing lines afterwards kept
          # them whole (a Rs 500 voucher on a Rs 560 order, a bill paid entirely with points). The minimum spend is
          # weighed as Marketing::Vouchers weighs it at redemption: the subtotal less the discounts before the voucher.
          below ||= d.kind == "voucher" && subtotal - rows_minor < min_spends[d.voucher_id].to_i
          d.amount_minor = below ? 0 : [ discount_amount(d, base), base ].min
          if points_left && points_row?(d)
            d.amount_minor = [ d.amount_minor, points_left ].min
            points_left -= d.amount_minor
          end
          allocate(d.amount_minor, pool)
        end
        rows_minor += d.amount_minor
      end

      items.each do |i|
        base = i.line_subtotal_minor - i.line_discount_minor
        r = i.tax_rate_snapshot.to_d / 100
        if i.tax_inclusive_snapshot
          i.line_tax_minor = r.zero? ? 0 : (base - (base / (1 + r))).round
          i.line_total_minor = base
        else
          i.line_tax_minor = (base * r).round
          i.line_total_minor = base + i.line_tax_minor
        end
      end

      order.subtotal_minor = subtotal
      order.discount_minor = items.sum(&:line_discount_minor)
      net = subtotal - order.discount_minor
      order.service_charge_minor = order.service_charge_fixed_minor.to_i.positive? ? order.service_charge_fixed_minor : (net * order.service_charge_percent.to_d / 100).round
      order.delivery_charge_minor = (net * order.delivery_charge_percent.to_d / 100).round if order.delivery_charge_percent.to_d.positive?
      order.tax_minor = items.sum(&:line_tax_minor)
      # Rounded once, here (Orders::Rounding): rounding_minor is that rounding plus the cash rounding a cash payment
      # stored, so subtotal - discount + charges + exclusive tax + tip + rounding is exactly the total.
      raw = items.sum(&:line_total_minor) + order.service_charge_minor + order.delivery_charge_minor + order.tip_minor
      rounded = Rounding.round(raw, Rounding.step_minor(order.business))
      order.rounding_minor = rounded - raw + order.cash_rounding_minor.to_i
      order.total_minor = rounded + order.cash_rounding_minor.to_i
      if order.is_staff_meal
        order.total_minor = 0
        order.rounding_minor = 0
      end
      order.payment_status = payment_status_for(order)
      order
    end

    # Unit price with modifiers times quantity. A scale-label line charges the printed price exactly (its quantity is
    # only the weight that price buys, to 3 decimals), plus any modifiers by quantity, as src/lib/pricing.ts does.
    def line_subtotal(i)
      return i.label_price_minor + (i.modifiers_minor * i.quantity).round if i.label_priced?
      ((i.unit_price_minor + i.modifiers_minor) * i.quantity).round
    end

    # The promotions behind the order's coupon discounts, by id; archived ones too, since a coupon applied stays.
    def promotions_for(order)
      ids = order.discounts.filter_map(&:promotion_id).uniq
      ids.empty? ? {} : Promotion.where(id: ids).index_by(&:id)
    end

    # The minimum spend of the batch behind each voucher on the order, by voucher id.
    def voucher_min_spends(order)
      ids = order.discounts.filter_map(&:voucher_id).uniq
      ids.empty? ? {} : Voucher.where(id: ids).includes(:voucher_batch).to_h { |v| [ v.id, v.voucher_batch&.min_spend_minor ] }
    end

    # Points redeemed as money (Loyalty.redeem!, whose reason reads "900 loyalty points") are capped at a percent of
    # the bill. A redemption option (a free item, a fixed amount: "50 points: Free chai") has no cap when it is
    # redeemed and gets none here.
    POINTS_REASON = /\A\d+ loyalty points\z/

    def points_row?(discount) = discount.kind == "loyalty" && discount.reason.to_s.match?(POINTS_REASON)

    # What points may pay of this order at most, as Loyalty.redeem! works it out; nil when no points are on it.
    def points_cap(order, subtotal)
      return nil unless order.discounts.any? { |d| points_row?(d) }
      subtotal * Loyalty.settings(order.business)["loyalty_max_redeem_percent"].to_i / 100
    end

    def save_all!(order)
      order.save!
      order.items.each(&:save!)
      order.discounts.each(&:save!)
      order
    end

    def discount_amount(d, base)
      case d.kind
      when "percent", "promotion" then (base * d.value / 100).round
      when "fixed", "loyalty", "voucher", "regular", "membership" then (d.value * 100).round
      else 0
      end
    end

    # Largest-remainder allocation so the parts sum exactly to the total.
    def allocate(amount, items)
      pool = items.map { |i| [ i, i.line_subtotal_minor - i.line_discount_minor ] }.reject { |_, v| v <= 0 }
      total = pool.sum { |_, v| v }
      return if total <= 0 || amount <= 0
      shares = pool.map { |i, v| [ i, amount * v / total.to_f ] }
      floors = shares.map { |i, s| [ i, s.floor ] }
      remainder = amount - floors.sum { |_, f| f }
      shares.zip(floors).sort_by { |(_, s), (_, f)| -(s - f) }.first(remainder).each { |_, pair| pair[1] += 1 }
      floors.each { |i, f| i.line_discount_minor += f }
    end

    def payment_status_for(order)
      return "refunded" if order.status == "refunded"
      return "paid" if order.total_minor.zero? && (order.is_staff_meal || order.paid_minor.zero? && order.status.in?(%w[paid closed]))
      return "unpaid" if order.paid_minor <= 0
      order.paid_minor >= order.total_minor ? "paid" : "partial"
    end
  end
end
