# ARFAPOS Membership cards: the till applies the card's discount by itself when the customer on the order holds a live
# card. Same shape as Marketing::RegularDiscounts: one row of kind "membership" per order, changed in place on every save.
module Marketing
  module MembershipCards
    module_function

    def card_for(customer)
      return nil if customer.nil? || customer.is_walk_in
      MembershipCard.live.includes(:card_type).where(customer_id: customer.id).to_a.find(&:usable?)
    end

    def apply!(order)
      return if %w[kiosk online].include?(order.source)
      existing = order.discounts.select { |d| d.kind == "membership" }
      customer = order.customer_id && Customer.find_by(id: order.customer_id)
      card = card_for(customer)
      base = card ? order.items.reject(&:cancelled?).sum { |i| i.line_subtotal_minor - product_discount(i) } : 0
      amount = card ? card.card_type.discount_for(base) : 0
      return if amount <= 0 && existing.empty?
      if amount <= 0
        existing.each(&:destroy!)
      else
        attrs = { value: BigDecimal(amount.to_s) / 100, reason: "Membership card: #{card.card_type.name}", membership_card_id: card.id }
        existing.any? ? existing.first.update!(attrs) : order.discounts.create!(attrs.merge(kind: "membership"))
        existing.drop(1).each(&:destroy!)
      end
      order.discounts.reset
    end

    def product_discount(item) = item.product && !item.price_overridden ? item.product.discount_minor_for(item.line_subtotal_minor, item.quantity) : 0

    SOLD = %w[paid closed refunded].freeze

    # ARFAPOS Membership Card Report: what the cards gave away and to whom, over business days from..to.
    def report(branch:, from:, to:, card_type_id: nil)
      rows = DiscountApplied.joins(:order).where(kind: "membership", orders: { branch_id: branch.id, business_day: from..to })
      rows = rows.where(membership_card_id: MembershipCard.where(card_type_id: card_type_id).select(:id)) if card_type_id.present?
      sold = rows.where(orders: { status: SOLD })
      cancelled = rows.where(orders: { status: "cancelled" }).count
      cards = MembershipCard.includes(:customer, :card_type).index_by(&:id)
      types = MembershipCardType.unscope(where: :archived_at).index_by(&:id)
      orders = Order.where(id: sold.select(:order_id)).includes(:customer).index_by(&:id)
      per_order = sold.group(:order_id).sum(:amount_minor)
      discount = per_order.values.sum
      subtotal = orders.values.sum(&:subtotal_minor)
      used_cards = sold.distinct.pluck(:membership_card_id)
      by_card = sold.group(:membership_card_id).pluck(Arel.sql("membership_card_id, count(*), sum(amount_minor)")).group_by { |cid, _, _| cards[cid]&.card_type_id }.map do |tid, grp|
        ids = grp.map(&:first)
        t = types[tid]
        sales = orders.values.select { |o| sold.where(order_id: o.id, membership_card_id: ids).exists? }.sum(&:total_minor)
        n = grp.sum { |_, c, _| c }
        { card_type_id: tid, card: t&.name || "Removed card", live_holders: MembershipCard.live.where(card_type_id: tid).count, used_by: ids.size, orders: n, discount_minor: grp.sum { |_, _, a| a.to_i }, share_percent: discount.zero? ? 0 : (grp.sum { |_, _, a| a.to_i } * 100.0 / discount).round(1), sales_minor: sales, avg_order_minor: n.zero? ? 0 : (sales / n) }
      end.sort_by { |r| -r[:discount_minor] }
      by_customer = sold.group(:membership_card_id).pluck(Arel.sql("membership_card_id, count(*), sum(amount_minor), max(orders.created_at)")).map do |cid, n, amt, last|
        c = cards[cid]
        sales = orders.values.select { |o| per_order.key?(o.id) && sold.where(order_id: o.id, membership_card_id: cid).exists? }.sum(&:total_minor)
        { card_id: cid, customer: c&.customer&.name || "Removed customer", customer_id: c&.customer_id, card: c&.card_type&.name || "-", number: c&.number, orders: n, discount_minor: amt.to_i, sales_minor: sales, last_used_at: last }
      end.sort_by { |r| -r[:discount_minor] }
      order_rows = rows.includes(order: :customer).order("orders.created_at DESC").limit(500).map do |d|
        o = d.order
        c = cards[d.membership_card_id]
        { date: o.created_at, order_id: o.id, order: o.label, customer: o.customer&.name, card: c&.card_type&.name || "-", status: o.status, subtotal_minor: o.subtotal_minor, discount_minor: d.amount_minor, total_minor: o.total_minor }
      end
      per_day = sold.group("orders.business_day").sum(:amount_minor).sort.map { |day, amt| { day: day, discount_minor: amt } }
      holders = MembershipCard.includes(:customer, :card_type).order(created_at: :desc).limit(500).map { |c| MarketingSerializers.membership_card(c) }
      { from: from, to: to,
        totals: { discount_minor: discount, orders: per_order.size, holders_used: used_cards.size, avg_order_minor: per_order.empty? ? 0 : discount / per_order.size,
                  effective_percent: subtotal.zero? ? 0 : (discount * 100.0 / subtotal).round(1), cancelled_orders: cancelled },
        by_card: by_card, by_customer: by_customer, orders: order_rows, per_day: per_day, holders: holders, card_types: types.values.map { |t| { id: t.id, name: t.name } } }
    end
  end
end
