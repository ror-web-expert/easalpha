module Orders
  # Every status change goes through here so the serial, events, kitchen tickets and broadcasts stay consistent.
  module Transitions
    module_function

    # kitchen: false places an order nothing is cooked for (a khata charge entered in the admin, Customers::Charges):
    # no kitchen ticket, and its lines are served at once, so the kitchen display never shows them.
    def place!(order, actor:, device: nil, kitchen: true)
      raise Api::Errors::Conflict.new("order.empty", "Add at least one item before sending") if order.active_items.empty?
      raise Api::Errors::Conflict.new("order.status", "Order is #{order.status}") unless order.status.in?(%w[draft held])
      require_customer!(order)
      require_order_taker!(order)
      Order.transaction do
        order.business_day ||= order.branch.business_day_for(order.client_created_at || Time.current)
        order.serial ||= OrderSerial.next!(branch_id: order.branch_id, business_day: order.business_day)
        order.placed_at ||= Time.current
        change!(order, "placed", actor: actor, device: device)
        order.items.each { |i| i.update!(status: kitchen ? "sent" : "served", sent_at: Time.current) if i.status == "pending" }
        # A canteen meal is served from the day's plan at the counter, not cooked to order: no kitchen ticket.
        Kitchen::Tickets.create_for!(order, kind: "new", items: order.active_items) if kitchen && !(order.source == "kiosk" && MealClaim.exists?(order_id: order.id))
        Story.record!(order, "punched", actor: actor, device: device, amount_after: order.total_minor)
        SetupChecklistItem.complete!("first_order")
      end
      # SPEC: stock is deducted once, when the order is completed (see deduct_on_completion!), not here.
      Deliveries::Manager.ensure_for!(order)
      Realtime.order_changed(order)
      order
    end

    # The till deducts once, at completion. A lost call is caught by Stock::SafetyNet; a repeat can never deduct twice.
    def deduct_on_completion!(order, actor:)
      return if order.stock_deducted_at
      Stock::Deduction.deduct!(order, actor: actor)
    end

    # After a placed order is edited: new items get a ticket, removed items a cancelled ticket.
    def after_edit!(order, added:, removed:)
      return unless order.sent?
      added = added.reject(&:cancelled?)
      added.each { |i| i.update!(status: "sent", sent_at: Time.current) if i.status == "pending" }
      Kitchen::Tickets.create_for!(order, kind: "changed", items: added) if added.any?
      Kitchen::Tickets.create_for!(order, kind: "cancelled", items: removed) if removed.any?
      # Once the order has taken stock (stamped, or rows left after a re-deduct failed), every line follows the edit:
      # raised, lowered, added or removed. packaging: false keeps the order-level packaging rules (already charged).
      Stock::Deduction.deduct!(order, actor: nil, packaging: false) if order.stock_deducted_at || Stock::Deduction.moved?(order)
      Realtime.order_changed(order)
    end

    # reason: why, when nobody pressed it (Kitchen::Timer).
    def start!(order, actor: nil, device: nil, reason: nil)
      return order unless order.status == "placed"
      change!(order, "preparing", actor: actor, device: device, reason: reason)
      Realtime.order_changed(order)
      order
    end

    # The kitchen's Start: the lines sent are being made. An order paid at once stays "paid", so its lines carry the
    # stage, and the kitchen board reads it from them (30 Dec 2026).
    def start_cooking!(order, actor: nil, device: nil, reason: nil)
      started = order.items.where(status: "sent").update_all(status: "preparing", updated_at: Time.current).positive?
      order.update_columns(kitchen_started_at: Time.current) if started
      return start!(order, actor: actor, device: device, reason: reason) if order.status == "placed"
      Realtime.kitchen_changed(order.branch_id, order.business_id) if started
      order
    end

    def ready!(order, actor: nil, device: nil, reason: nil)
      return kitchen_done!(order) if order.status.in?(Order::AFTER_KITCHEN_STATUSES)
      raise Api::Errors::Conflict.new("order.status", "Order is #{order.status}") unless order.status.in?(%w[placed preparing])
      Order.transaction do
        order.items.where(status: %w[sent preparing]).update_all(status: "ready", bumped_at: Time.current)
        order.ready_at = Time.current
        change!(order, "ready", actor: actor, device: device, reason: reason)
      end
      Realtime.order_changed(order)
      Realtime.token_ready(order)
      order
    end

    # The kitchen finished an order already past it: paid before it was cooked (a takeaway paid at once), or served or
    # reopened with a line added. Its lines are ready and it leaves the kitchen display; its status stays (QA F2). A
    # second bump changes nothing.
    def kitchen_done!(order)
      cooking = order.items.where(status: %w[sent preparing])
      return order if order.ready_at && !cooking.exists?
      Order.transaction do
        cooking.update_all(status: "ready", bumped_at: Time.current)
        order.update!(ready_at: order.ready_at || Time.current)
      end
      Realtime.order_changed(order)
      Realtime.token_ready(order)
      order
    end

    # Statuses a kitchen bump moves on: cooking, or past the kitchen with lines still cooking (kitchen_done!).
    BUMPABLE = (%w[placed preparing] + Order::AFTER_KITCHEN_STATUSES).freeze

    # A kitchen screen's "Bump order" (F10). From one station's screen it marks that station's lines ready, not every
    # station's; the order is ready once every station's lines are. Lines that belong to no station show on no station's
    # screen, so they go ready with the last station. Without a station (the all-stations screen) the whole order is
    # ready, as before. On a ready order only a line added since it was ready is left to bump, and the order stays as
    # it is, so a second press changes nothing.
    def bump!(order, station_id: nil, actor: nil, device: nil)
      cooking = order.items.where(status: %w[sent preparing])
      parts = []
      if station_id.present?
        # A deal made at several stations is kept by the station of its first part, so that station's bump readied
        # every part of it: those deals are bumped part by part instead (L3, 7 Nov 2026).
        split = cooking.select { |i| split_deal?(i) }
        parts = split.select { |i| i.deal_components.any? { |c| c["station_id"] == station_id } }
        cooking = cooking.where(station_id: station_id).where.not(id: split.map(&:id))
      end
      if order.status == "ready"
        moved = cooking.update_all(status: "ready", bumped_at: Time.current).positive?
        moved = parts.map { |i| bump_deal_parts!(i, station_id) }.any? || moved
        Realtime.kitchen_changed(order.branch_id, order.business_id) if moved
        return order
      end
      return ready!(order, actor: actor, device: device) if station_id.blank?
      raise Api::Errors::Conflict.new("order.status", "Order is #{order.status}") unless order.status.in?(BUMPABLE)
      cooking.update_all(status: "ready", bumped_at: Time.current)
      parts.each { |i| bump_deal_parts!(i, station_id) }
      ready_when_stations_done!(order, actor: actor, device: device)
    end

    # A deal line whose parts are made at more than one station (deal_components name each part's station).
    def split_deal?(item) = item.deal_id.present? && Array(item.deal_components).filter_map { |c| c["station_id"] }.uniq.size > 1

    # One station's parts of a split deal are ready: each keeps its own bumped_at in deal_components, and the line is
    # ready once every part with a station is (a part with none goes with the last, as a line with none does). Under a
    # row lock, so two stations bumping at once never write over each other's parts. True when a part moved.
    def bump_deal_parts!(item, station_id)
      item.with_lock do
        next false unless item.status.in?(%w[sent preparing])
        now = Time.current
        parts = item.deal_components.map { |c| c["station_id"] == station_id && c["bumped_at"].blank? ? c.merge("bumped_at" => now.iso8601(6)) : c }
        next false if parts == item.deal_components
        done = parts.select { |c| c["station_id"] }.all? { |c| c["bumped_at"].present? }
        item.update!(done ? { deal_components: parts, status: "ready", bumped_at: now } : { deal_components: parts })
        true
      end
    end

    # Ready once every line the kitchen has (sent, not waiting for a cashier's accept) is ready at its station; with
    # no stations at all, once every line is. An order past the kitchen keeps its status (kitchen_done!). Otherwise the
    # order is in preparation and the screens refresh.
    def ready_when_stations_done!(order, actor: nil, device: nil)
      cooking = order.items.reload.reject { |i| i.status.in?(%w[cancelled pending]) }
      owned = cooking.select(&:station_id)
      done = (owned.any? ? owned : cooking).all? { |i| i.status.in?(%w[ready served]) }
      return ready!(order.reload, actor: actor, device: device) if done && order.status.in?(BUMPABLE)
      start!(order, actor: actor, device: device)
      Realtime.kitchen_changed(order.branch_id, order.business_id)
      order
    end

    def serve!(order, actor:, device: nil)
      raise Api::Errors::Conflict.new("order.status", "Order is #{order.status}") unless order.status.in?(%w[placed preparing ready])
      to = order.order_type == "delivery" ? "dispatched" : "served"
      order.served_at = Time.current
      order.items.where(status: %w[sent preparing ready]).update_all(status: "served")
      change!(order, to, actor: actor, device: device)
      Realtime.order_changed(order)
      order
    end

    def hold!(order, actor:, device: nil)
      raise Api::Errors::Conflict.new("order.status", "Only a draft can be held") unless order.status == "draft"
      change!(order, "held", actor: actor, device: device)
    end

    def resume!(order, actor:, device: nil)
      raise Api::Errors::Conflict.new("order.status", "Order is not held") unless order.status == "held"
      change!(order, "draft", actor: actor, device: device)
    end

    def void!(order, reason:, actor:, approver:, device: nil)
      stock_action = active = nil
      Order.transaction do
        # Row lock first: a second void of the same order (another till, a request sent again, the sync queue) waits
        # here, then finds it voided and is refused, so the vouchers, coupon uses and points it took go back once.
        order.lock!
        # Money the order still holds is refunded first; an open order whose part payment went back holds none (ledger#0).
        raise Api::Errors::Conflict.new("order.paid", "A paid order is refunded, not voided") if order.status.in?(%w[paid closed]) || (order.paid_minor.positive? && Payments::Refunder.held_minor(order).positive?)
        raise Api::Errors::Conflict.new("order.status", "Order is already #{order.status}") if order.status.in?(%w[voided refunded])
        raise Api::Errors::Conflict.new("day.locked", "#{order.business_day} is locked. A manager must reopen it first.") if order.business_day && DayClose.locked?(order.branch_id, order.business_day)
        # Cash a rider collected on a delivered order is still to hand in: a void would drop it (29 Dec 2026 review).
        # Asked whatever the order's type is now: the type can be changed after the delivery, and the delivery and
        # its cash stay (29 Dec 2026 check); an order with no delivery passes.
        Riders::Float.refuse_void_with_cash_out!(order)
        stock_action = order.sent? ? (order.status.in?(%w[ready served dispatched]) ? "waste" : "returned") : "none"
        Void.create!(order: order, reason: reason, stock_action: stock_action, amount_minor: order.total_minor, by_membership_id: actor&.id, approved_by_membership_id: approver&.id, voided_at: Time.current)
        order.voided_at = Time.current
        order.void_reason = reason
        order.void_approved_by_id = approver&.id
        active = order.active_items
        order.items.where.not(status: "cancelled").update_all(status: "cancelled", cancelled_reason: "void: #{reason}")
        change!(order, "voided", actor: actor, device: device, reason: reason)
        Story.record!(order, "cancelled", actor: actor, device: device, amount_before: order.total_minor, amount_after: 0, note: reason)
        Kitchen::Tickets.create_for!(order, kind: "cancelled", items: active) if order.sent?
        order.dining_table&.release!(order) if order.table_id
        release_consumed!(order)
        AuditLog.record(action: "void", record: order, after: { reason: reason, amount_minor: order.total_minor, stock_action: stock_action }, approved_by: approver&.user)
      end
      if order.stock_deducted_at
        if stock_action == "returned" && InventorySetting.current.return_on_cancel
          Stock::Deduction.return!(order, actor: actor, reason: "void")
        else
          Stock::Deduction.waste!(order, reason: "void after cooking: #{reason}")
        end
      elsif stock_action == "waste" && !Stock::Deduction.moved?(order)
        # Cooked and thrown away before the order ever took stock (stock is taken at completion): what the lines'
        # recipes use leaves stock as waste, so the void's "waste" is true (29 Dec 2026 review; docs/FLOWS.md 2.10, 6.6).
        Stock::VoidWaste.record!(order, active, actor: actor, reason: reason)
      end
      Deliveries::Manager.failed_by_void!(order)
      Alerts.big_void(order, reason: reason, approver: approver)
      Realtime.order_changed(order)
      order
    end

    # A voided order consumed nothing: each voucher it redeemed is given back, each coupon use counted against a use
    # limit (a one-use birthday offer) is returned, and the loyalty points spent on it go back to whoever spent them.
    def release_consumed!(order)
      order.discounts.each { |d| Marketing::Vouchers.release!(d) if d.kind == "voucher" }
      DiscountApplied.where(order_id: order.id).where.not(promotion_id: nil).group(:promotion_id).count.each do |promotion_id, uses|
        Promotion.where(id: promotion_id).update_all([ "units_sold = GREATEST(units_sold - ?, 0)", uses ])
      end
      Loyalty.refund_on_void!(order)
    end

    def mark_paid!(order, actor:, device: nil, at: nil)
      return_unused!(order)
      order.paid_at ||= at || Time.current
      number!(order)
      order.completed_by_membership_id = actor&.id
      # Paying is not cooking (QA F2; the SPEC keeps the payment status apart from the order's): lines the kitchen has
      # not finished stay on its display until it bumps them.
      counter_served!(order)
      change!(order, "paid", actor: actor, device: device)
      Story.record!(order, "completed", actor: actor, device: device, amount_after: order.total_minor)
      deduct_on_completion!(order, actor: actor)
      order.dining_table&.release!(order) if order.table_id
      Realtime.order_changed(order)
      order
    end

    # What a discount took from the customer and gives nothing for goes back when the sale is settled: paid in full
    # (mark_paid!) or completed (close!). A voucher's minimum spend and the points cap hold on every recalculation
    # (Pricing), so an order cut after the discount went on left a one-use voucher spent on a discount of Rs 0, and
    # 900 points taken for Rs 450 off, with nothing on the till to say so: it hides a discount that gives nothing
    # (29 Dec 2026 check, orders-payments-server-4). Nothing moves before that, so an order that grows again keeps
    # its discount. A voucher that gave part of its value was used. The totals do not change: the amounts stand.
    def return_unused!(order)
      order.discounts.to_a.each do |d|
        if d.kind == "voucher" && d.amount_minor.zero?
          Marketing::Vouchers.release!(d)
          AuditLog.record(action: "discount", record: order, after: { voucher_returned: d.reason, why: "it gave nothing on this order" })
          order.discounts.destroy(d)
        elsif Pricing.points_row?(d) && Loyalty.return_unused!(d)
          order.discounts.destroy(d)
        end
      end
    end

    # Completing (SPEC COMPLETE_ORDER). An unpaid order completes only through Direct Unpaid Orders; a reopened order
    # always goes back through the payment screen, so it must be paid again first.
    # approvals: the manager approvals that came with a till's request or queued record ({ permission => member }).
    # Given, even empty, an order that never went through the payment screen as it stands is completed only when its
    # manual discounts are inside the limit or somebody stands behind them (DiscountLimit.settle!); a system step
    # (a kiosk meal, a khata charge) passes none.
    def close!(order, actor:, device: nil, allow_unpaid: false, approvals: nil)
      paid = order.payment_status == "paid" || order.total_minor.zero?
      raise Api::Errors::Conflict.new("order.unpaid", "Order must be paid before closing") unless paid || (allow_unpaid && !order.reopened_since_payment?)
      # Completed unpaid while a rider still holds its cash, the order could take no payment any more and the cash
      # left what the rider hands in, as with a void (29 Dec 2026 check): the rider is settled or the payment taken first.
      Riders::Float.refuse_unpaid_complete_with_cash_out!(order) unless paid
      # With every item taken off nothing was sold: the order is voided, with a reason and its record, not completed at
      # Rs 0 with a receipt number (29 Dec 2026 review, orders-payments-server-2).
      raise Api::Errors::Conflict.new("order.empty", "#{order.label} has no items left. Void it with a reason instead of completing it.") if order.active_items.empty?
      refuse_overpaid!(order)
      was_completed = order.completed?
      now = Time.current
      Order.transaction do
        # Completed with nothing more to pay, the order passes no payment screen, where the discount limit is asked
        # once more: a fixed discount that became the whole bill was completed at Rs 0 with no PIN (29 Dec 2026 check).
        # A paid order was asked when its money was taken, and has not changed since.
        DiscountLimit.settle!(order, actor: actor, approver: approvals[DiscountLimit::ABOVE]) if approvals && order.status != "paid"
        return_unused!(order)
        # Paid in full by its payments without ever passing Payments::Processor#finalize_paid!: the total fell to what
        # a part payment had already covered (a line taken off, a discount), and no further payment can be taken, so
        # the till completes it here. It is counted once: the claim on paid_at is one statement, so a second complete
        # of the same order (another till, a request sent again) finds it taken.
        first_paid = order.payment_status == "paid" && order.paid_minor.positive? && order.paid_at.nil? &&
                     Order.where(id: order.id, paid_at: nil).update_all(paid_at: now) == 1
        order.closed_at = now
        order.completed_by_membership_id = actor&.id
        order.unpaid_direct = true unless paid
        # Settled without a payment (a staff meal, a zero total): it still gets its receipt number and paid time, so the
        # receipt is a RECEIPT with its barcode and the hourly sales find it (review orders-money#6, QA T13).
        if paid
          order.paid_at ||= now
          number!(order)
        end
        counter_served!(order) # a free canteen meal is completed at the counter without a payment
        change!(order, "closed", actor: actor, device: device)
        Story.record!(order, "completed", actor: actor, device: device, amount_after: order.total_minor, note: paid ? nil : "placed unpaid") unless was_completed
        first_paid!(order) if first_paid
      end
      deduct_on_completion!(order, actor: actor)
      order.dining_table&.release!(order) if order.table_id
      Realtime.order_changed(order)
      order
    end

    # What an order gets the first time its payments cover it, besides its number and status (docs/FLOWS.md 5): it
    # counts in the customer's orders and spend (as Payments::Processor#update_customer_stats! counts an order paid at
    # the payment screen), earns its loyalty points and is queued as a tax invoice. close! gave none of them, so a
    # sale completed that way was never reported to the tax authority, and a later refund took off a spend that had
    # never been added (29 Dec 2026 review, orders-payments-server-5).
    def first_paid!(order)
      PayerShares.count!(order)
      Loyalty.earn!(order)
      Tax::Invoicer.enqueue_for(order)
    end

    # More was taken than the order now costs (a reopened order whose total fell): completed like this, the difference
    # would stay in the takings with nothing recorded against it. It is refunded first; the open order takes that refund.
    def refuse_overpaid!(order)
      excess = overpaid_minor(order)
      return unless excess.positive?
      rs = ->(minor) { "Rs #{Customers::Notify.rupees(minor)}" }
      counted = order.total_minor + excess
      raise Api::Errors::Conflict.new("order.overpaid", "#{order.label} was paid #{rs.(counted)} against a total of #{rs.(order.total_minor)}. Refund #{rs.(excess)} before completing it.",
                                      details: { refund_minor: excess, paid_minor: counted, total_minor: order.total_minor })
    end

    # What an order holds above its total. Measured by the money it still holds (captured less refunded), not by
    # paid_minor alone: a part refund on a completed order leaves paid_minor as it was (Payments::Refunder), so a
    # reopened order whose refunded line was then taken off read as overpaid by money already given back, and the
    # same amount had to be refunded a second time before it could be completed (29 Dec 2026 review, ledger-server-2).
    def overpaid_minor(order)
      return 0 unless order.paid_minor > order.total_minor
      [ [ order.paid_minor, Payments::Refunder.held_minor(order) ].min - order.total_minor, 0 ].max
    end

    # SPEC reopen: a completed order comes back for editing. It stays open (served, a delivery too: its ride is over,
    # so it must not show as out with a rider again) until it goes through the payment screen and is completed
    # again; the story counts every reopen.
    def reopen!(order, actor:, device: nil)
      raise Api::Errors::Conflict.new("order.status", "Only a completed order can be reopened; this one is #{order.status}") unless order.completed?
      raise Api::Errors::Conflict.new("order.empty", "This order has no items") if order.active_items.empty?
      to = "served"
      Order.transaction do
        order.reopened_at = Time.current
        order.reopen_count += 1
        order.closed_at = nil
        order.unpaid_direct = false
        change!(order, to, actor: actor, device: device, reason: "reopened")
        Story.record!(order, "reopened", actor: actor, device: device, amount_before: order.total_minor, amount_after: order.total_minor)
      end
      Realtime.order_changed(order)
      order
    end

    # Reopened orders always use the payment screen (SPEC): an order reopened after it was paid is not "paid" again
    # until a new payment or a zero balance is recorded.
    def require_customer!(order)
      return if order.customer_id.present?
      return unless order.source.in?(%w[till app]) # web, QR and aggregator orders carry their own customer details
      required = order.business.setting("pos.customer_required.#{order.order_type}")
      raise Api::Errors::Unprocessable.new("customer.required", "A customer must be selected on #{order.order_type.tr('_', '-')} orders") if required
    end

    # Settings, Point of Sale, Order Taker (docs/FLOWS.md): a till order of a type the owner marked
    # goes nowhere without its waiter. Guest orders (QR, website, aggregators) have no waiter to pick; the cashier may
    # add one when accepting. Checked here, so an order queued offline without one is refused at push, as a customer is.
    def require_order_taker!(order)
      return if order.waiter_membership_id.present?
      return unless order.source.in?(%w[till app])
      required = order.business.setting("pos.order_taker.required.#{order.order_type}")
      raise Api::Errors::Unprocessable.new("order_taker.required", "Pick the waiter who took this #{order.order_type.tr('_', '-')} order before sending it") if required
    end

    # A canteen meal is handed over at the counter from the day's plan, never cooked to order: once it is paid or
    # completed its lines are served, so it never waits on the kitchen display.
    def counter_served!(order)
      order.items.where(status: %w[sent preparing ready]).update_all(status: "served") if order.source == "kiosk"
    end

    # The receipt number (the barcode on the receipt): the order's day number, 281226-6 or MAIN-281226-6 (Order#day_number).
    # Until 30 Dec 2026 it was year first with the branch in the middle (261228-MAIN-6); those stay as printed.
    def number!(order)
      order.receipt_number ||= order.day_number
    end

    def change!(order, to, actor:, device:, reason: nil)
      from = order.status
      order.status = to
      order.save!
      OrderStatusEvent.create!(order: order, from_status: from, to_status: to, membership_id: actor&.id, device_id: device&.id, reason: reason, occurred_at: Time.current)
      order
    end
  end
end
