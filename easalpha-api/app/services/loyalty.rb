# Loyalty points: earned on paid orders, redeemed as a discount before payment, refunded when a redeemed order is voided
# or its points discount is taken off.
module Loyalty
  module_function

  DEFAULTS = { "loyalty_enabled" => false, "loyalty_rupees_per_point" => 100, "loyalty_point_value_minor" => 100, "loyalty_min_redeem_points" => 100, "loyalty_max_redeem_percent" => 50, "birthday_discount_percent" => 10, "birthday_offer_days" => 7 }.freeze

  def settings(business = Current.business)
    DEFAULTS.keys.index_with { |k| business.settings.fetch(k, DEFAULTS[k]) }
  end

  def enabled?(business = Current.business) = ActiveModel::Type::Boolean.new.cast(settings(business)["loyalty_enabled"])

  def earn!(order)
    return unless enabled?(order.business) && !order.is_staff_meal
    return if LoyaltyTransaction.where(order_id: order.id, kind: "earn").exists?
    rupees_per_point = settings(order.business)["loyalty_rupees_per_point"].to_i.clamp(1, 1_000_000)
    # Per rupee spent (docs/FLOWS.md 11). The total is already net of the points discount: taking that off here again
    # took the redeemed amount off twice, so an order part paid in points earned half its points or none (29 Dec 2026 review).
    # Each person on a split bill earns on the part they paid (khata audit of 30 Dec 2026, finding 09).
    Orders::PayerShares.for(order).each do |customer_id, minor|
      points = minor / 100 / rupees_per_point
      customer = points.positive? && Customer.find_by(id: customer_id)
      next if !customer || customer.is_walk_in
      post!(customer, points: points, kind: "earn", order: order, note: "Order #{order.label}")
    end
  end

  def redeem!(order, points:, actor:)
    raise Api::Errors::Conflict.new("loyalty.disabled", "Loyalty is switched off") unless enabled?(order.business)
    raise Api::Errors::Conflict.new("order.not_editable", "This order can no longer be changed") unless order.editable?
    customer = order.customer_id && Customer.find_by(id: order.customer_id)
    raise Api::Errors::Conflict.new("loyalty.no_customer", "Attach a customer to redeem points") if customer.nil? || customer.is_walk_in
    s = settings(order.business)
    points = points.to_i
    raise Api::Errors::BadRequest.new("loyalty.min", "Redeem at least #{s['loyalty_min_redeem_points']} points") if points < s["loyalty_min_redeem_points"].to_i
    raise Api::Errors::Conflict.new("loyalty.insufficient", "#{customer.name} has #{customer.loyalty_points} points") if customer.loyalty_points < points
    raise Api::Errors::Conflict.new("loyalty.already", "Points were already redeemed on this order") if order.discounts.where(kind: "loyalty").exists?
    value_minor = points * s["loyalty_point_value_minor"].to_i
    cap = (order.subtotal_minor * s["loyalty_max_redeem_percent"].to_i / 100)
    raise Api::Errors::Conflict.new("loyalty.cap", "At most Rs #{cap / 100} (#{s['loyalty_max_redeem_percent']}% of the bill) can be paid with points") if value_minor > cap
    Order.transaction do
      d = order.discounts.create!(kind: "loyalty", value: BigDecimal(value_minor.to_s) / 100, reason: "#{points} loyalty points", applied_by_membership_id: actor&.id)
      Orders::Pricing.recalculate!(order.reload)
      Orders::Pricing.save_all!(order)
      post!(customer, points: -points, kind: "redeem", order: order, note: "Order #{order.label}", by: actor, discount: d)
    end
    order
  end

  # SPEC: redemption options convert points back. A fixed amount, a percent of the bill, or a free item (its price).
  def redeem_option!(order, option:, actor:)
    raise Api::Errors::Conflict.new("loyalty.option_inactive", "#{option.name} is switched off") unless option.active && option.archived_at.nil?
    value_minor = case option.kind
    when "fixed" then (option.value * 100).round
    when "percent" then (order.subtotal_minor * option.value / 100).round
    when "free_item"
                    line = order.items.reject(&:cancelled?).find { |i| i.product_id == option.product_id }
                    raise Api::Errors::Conflict.new("loyalty.item_missing", "Add #{option.product&.name} to the order first") unless line
                    line.unit_price_minor
    end
    customer = order.customer_id && Customer.find_by(id: order.customer_id)
    raise Api::Errors::Conflict.new("loyalty.no_customer", "Attach a customer to redeem points") if customer.nil? || customer.is_walk_in
    raise Api::Errors::Conflict.new("loyalty.insufficient", "#{customer.name} has #{customer.loyalty_points} points; #{option.name} needs #{option.points}") if customer.loyalty_points < option.points
    raise Api::Errors::Conflict.new("loyalty.already", "Points were already redeemed on this order") if order.discounts.where(kind: "loyalty").exists?
    Order.transaction do
      d = order.discounts.create!(kind: "loyalty", value: BigDecimal(value_minor.to_s) / 100, reason: "#{option.points} points: #{option.name}", applied_by_membership_id: actor&.id)
      Orders::Pricing.recalculate!(order.reload)
      Orders::Pricing.save_all!(order)
      post!(customer, points: -option.points, kind: "redeem", order: order, note: "#{option.name} on #{order.label}", by: actor, discount: d)
    end
    order
  end

  # The points a voided order took go back, per customer: what was redeemed on it less what was already refunded. The
  # redemption rows say whose points they were (the order's customer may have changed since), and a second run finds
  # nothing left to give back.
  def refund_on_void!(order, note: "Void #{order.label}")
    LoyaltyTransaction.where(order_id: order.id, kind: %w[redeem refund]).group(:customer_id).sum(:points).each do |customer_id, net|
      next unless net.negative?
      customer = Customer.find_by(id: customer_id) or next
      post!(customer, points: -net, kind: "refund", order: order, note: note)
    end
  end

  # A sale refunded in full no longer exists (29 Dec 2026 review: the customer kept the points it earned and lost the
  # points spent on it, while a void gave those back). The points it earned are taken back from whoever earned them,
  # as a negative earn row: what its earn rows gave less what was already taken back, so a second run takes nothing
  # and the order never earns again. The points spent on it go back as on a void. A balance may fall below zero when
  # the earned points were already spent on another order; the next orders earn it back.
  def reverse_on_refund!(order)
    note = "Refund #{order.label}"
    LoyaltyTransaction.where(order_id: order.id, kind: "earn").group(:customer_id).sum(:points).each do |customer_id, net|
      next unless net.positive?
      customer = Customer.find_by(id: customer_id) or next
      post!(customer, points: -net, kind: "earn", order: order, note: note)
    end
    refund_on_void!(order, note: note)
  end

  # The points one loyalty discount spent go back to whoever spent them when it is taken off its order, once: what its
  # redemption took less what was already given back for it, so taking it off, redeeming again and taking that off
  # returns each redemption once, and a void afterwards finds nothing more (refund_on_void! nets the whole order). An
  # order carries two after two tables merge; each gives back only its own. A redemption from before the two were
  # linked (7 Nov 2026) counts as the discount's while it is the order's only loyalty discount. Returns the points.
  def refund_on_remove!(discount, by: nil)
    rows = LoyaltyTransaction.where(order_id: discount.order_id, kind: %w[redeem refund])
    own = rows.where(discount_applied_id: discount.id)
    unless own.where(kind: "redeem").exists?
      return 0 if DiscountApplied.where(order_id: discount.order_id, kind: "loyalty").where.not(id: discount.id).exists?
      own = rows.where(discount_applied_id: [ nil, discount.id ])
    end
    own.group(:customer_id).sum(:points).sum do |customer_id, net|
      customer = net.negative? && Customer.find_by(id: customer_id)
      next 0 unless customer
      post!(customer, points: -net, kind: "refund", order: discount.order, note: "Removed from #{discount.order.label}", by: by, discount: discount)
      -net
    end
  end

  # Points paid as money that bought less than they were worth go back when the sale is settled, and the discount
  # then says what was used. The cap of the bill holds on every recalculation (Orders::Pricing), so an order cut after
  # the points went on gave Rs 450 off for 900 points and kept all 900 (29 Dec 2026 check, orders-payments-server-4).
  # A point is worth what it was when redeemed (the discount's value over its points); what the discount took is
  # rounded up to whole points, and never more goes back than this discount still holds of its redemption. With
  # nothing used the row is taken off the order by the caller (true is returned for that).
  def return_unused!(discount)
    points = discount.reason.to_s[/\A\d+/].to_i
    worth = (discount.value * 100).round
    return false if points <= 0 || worth <= 0 || discount.amount_minor >= worth
    keep = (discount.amount_minor * points + worth - 1) / worth
    held = LoyaltyTransaction.where(order_id: discount.order_id, kind: %w[redeem refund], discount_applied_id: discount.id).group(:customer_id).sum(:points)
    customer_id, net = held.find { |_, n| n.negative? }
    back = [ points - keep, -net.to_i ].min
    return false unless back.positive? && (customer = Customer.find_by(id: customer_id))
    post!(customer, points: back, kind: "refund", order: discount.order, note: "Not used on #{discount.order.label}", discount: discount)
    return true if keep.zero?
    discount.update!(value: BigDecimal((keep * worth + points - 1) / points) / 100, reason: "#{keep} loyalty points")
    false
  end

  def adjust!(customer, points:, note:, by:)
    raise Api::Errors::BadRequest.new("loyalty.points", "Points must not be zero") if points.to_i.zero?
    post!(customer, points: points.to_i, kind: "adjust", note: note, by: by)
  end

  def post!(customer, points:, kind:, order: nil, note: nil, by: nil, discount: nil)
    Customer.transaction do
      customer.lock!
      balance = customer.loyalty_points + points
      customer.update!(loyalty_points: balance)
      LoyaltyTransaction.create!(customer: customer, order: order, points: points, balance_after: balance, kind: kind, note: note, by_membership_id: by&.id, occurred_at: Time.current,
                                 discount_applied_id: discount&.id)
    end
  end

  def ledger(customer, limit: 100)
    LoyaltyTransaction.where(customer_id: customer.id).order(occurred_at: :desc).limit(limit).map do |t|
      { id: t.id, kind: t.kind, points: t.points, balance_after: t.balance_after, order_id: t.order_id, note: t.note, occurred_at: t.occurred_at }
    end
  end

  # Birthday offers: a one-use coupon for each opted-in customer whose birthday is today, sent by WhatsApp.
  def birthday_offers!(today: Date.current)
    s = settings
    sent = 0
    Customer.active.where(whatsapp_opt_in: true, opted_out_at: nil).where.not(phone: nil).where("EXTRACT(MONTH FROM birthday) = ? AND EXTRACT(DAY FROM birthday) = ?", today.month, today.day).find_each do |c|
      # The year is in the code. 29 Dec 2026 review: the code was BDAY + day + month + khata number, the same every
      # year, so from the second birthday on last year's coupon was found here and the customer got no offer again.
      # Year first, in four digits: such a code can never read as one of the old ones (their fifth and sixth
      # characters are a month), so a coupon made before this change stops nobody. The check below is still what
      # keeps a second run on the same day from sending a second coupon.
      code = "BDAY#{today.strftime('%Y%d%m')}#{c.khata_no}"
      next if Promotion.where(coupon_code: code).exists?
      Promotion.create!(name: "Birthday offer for #{c.name}", kind: "coupon", value: s["birthday_discount_percent"].to_i, coupon_code: code, valid_from: Time.current, valid_to: s["birthday_offer_days"].to_i.days.from_now, unit_limit: 1)
      Whatsapp::Sender.deliver(phone: c.phone, template: "birthday_offer", kind: "marketing", customer_id: c.id, variables: { name: c.name, code: code, percent: s["birthday_discount_percent"], days: s["birthday_offer_days"] })
      sent += 1
    end
    sent
  end
end
