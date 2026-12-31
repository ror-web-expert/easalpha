module OrderSerializers
  module_function

  # A kitchen screen bumps a branch's orders when at least half of its last KITCHEN_SAMPLE orders that reached the
  # kitchen in the past KITCHEN_IN_USE_DAYS business days were bumped. Orders placed (or, for a pre-order, due) in the
  # last hour are left out, as they may still be cooking.
  KITCHEN_SAMPLE = 30
  KITCHEN_IN_USE_DAYS = 7
  # Orders made only of lines with no station, bumped on an "All stations" screen, before a branch with stations
  # counts such lines as cooking.
  KITCHEN_ALL_SCREEN_LEAST = 3

  # What the cooking flag needs to know about an order's branch. It is asked once per branch in a request, unscoped,
  # as a broadcast serializes with no business set. Review of 22 Dec 2026.
  # - in_use: whether a kitchen screen bumps its orders. With none, nothing is ever bumped: the lines stay "sent" for
  #   good, and every walk-in paid at once would count as cooking on the till for ever. Only a kitchen bump sets
  #   ready_at, so a branch whose recent orders were mostly bumped has a screen, and one stray bump from a till with no
  #   kitchen does not count. Only orders that reached the kitchen (a kitchen ticket) are weighed: khata charges and
  #   canteen meals never do. Where the branch has stations, the orders a station's screen shows are weighed (those
  #   with a station's line), or else those an "All stations" screen bumps.
  # - every_line: whether a line with no station counts. With no stations, one screen shows every line. With some, a
  #   station's screen shows only its own lines, so a line with none (a bottled drink) shows on none of them, unless
  #   the branch's orders of such lines alone were mostly bumped, on an "All stations" screen.
  # - today: its business day, for the display's window.
  def kitchen_for(o)
    seen = (Current.kitchen_facts ||= {})
    seen[o.branch_id] ||= read_kitchen(o.business_id, o.branch_id)
  end

  def read_kitchen(business_id, branch_id)
    today = Branch.unscoped.find_by(id: branch_id)&.business_day_for(Time.current) || Date.current
    stations = Station.unscoped.where(business_id: business_id, branch_id: branch_id, archived_at: nil).exists?
    rows = Order.unscoped.where(business_id: business_id, branch_id: branch_id, business_day: (today - KITCHEN_IN_USE_DAYS)..today)
                .where.not(status: %w[voided refunded]).where.not(source: "kiosk")
                .where("COALESCE(orders.scheduled_for, orders.placed_at) <= ?", 1.hour.ago)
                .where("EXISTS (SELECT 1 FROM kitchen_tickets kt WHERE kt.order_id = orders.id)")
                .order(placed_at: :desc).limit(KITCHEN_SAMPLE)
                # An order the kitchen timer made ready was bumped by nobody: counted, it would keep a screen no longer
                # used "in use" for ever (Kitchen::Timer, 31 Dec 2026).
                .pluck(Arel.sql("CASE WHEN orders.kitchen_auto = 'ready' THEN NULL ELSE orders.ready_at END"), Arel.sql("EXISTS (SELECT 1 FROM kitchen_tickets kt WHERE kt.order_id = orders.id AND kt.station_id IS NOT NULL)"))
    return { today: today, in_use: mostly_bumped?(rows), every_line: true } unless stations
    all_screen = mostly_bumped?(rows.reject { |r| r[1] }, least: KITCHEN_ALL_SCREEN_LEAST)
    { today: today, in_use: all_screen || mostly_bumped?(rows.select { |r| r[1] }), every_line: all_screen }
  end

  # rows: [ready_at, ...]. At least half bumped, and at least one.
  def mostly_bumped?(rows, least: 1)
    bumped = rows.count { |r| r[0].present? }
    rows.size >= least && bumped.positive? && bumped * 2 >= rows.size
  end

  # Still waiting for a kitchen screen's bump: a line sent or being made, where a kitchen screen bumps orders, on an
  # order the display lists. The display lists orders from yesterday on and pre-orders, a pre-order only from two hours
  # before it is due (KitchenController#display_scope). Where the branch has stations, a line with one (any: the menu
  # is the business's, so a line may carry another branch's station or an archived one, and its order still waits on
  # it, Orders::Transitions#ready_when_stations_done!), unless an "All stations" screen bumps the rest (kitchen_for).
  def cooking?(o)
    return false unless o.status.in?(Order::KITCHEN_STATUSES + Order::AFTER_KITCHEN_STATUSES)
    lines = o.items.select { |i| %w[sent preparing].include?(i.status) }
    return false if lines.empty?
    k = kitchen_for(o)
    return false unless k[:in_use]
    return false unless o.scheduled_for.present? || o.business_day.nil? || o.business_day >= k[:today] - 1
    return false if o.scheduled_for.present? && o.scheduled_for > 2.hours.from_now
    k[:every_line] || lines.any? { |i| i.station_id.present? || Array(i.deal_components).any? { |c| c["station_id"].present? } }
  end

  def summary(o)
    { id: o.id, serial: o.serial, label: o.label, day_number: o.display_number, till_serial: o.till_serial, business_day: o.business_day, order_type: o.order_type, source: o.source,
      status: o.status, payment_status: o.payment_status, spec_status: o.spec_status, spec_payment_status: o.spec_payment_status,
      reopen_count: o.reopen_count, edit_count: o.edit_count, reopened_at: o.reopened_at, unpaid_direct: o.unpaid_direct, completed_by_membership_id: o.completed_by_membership_id, table_id: o.table_id, table_code: o.dining_table&.code, guest_name: o.guest_name, covers: o.covers,
      customer_id: o.customer_id, customer_name: o.customer&.name, customer_phone: o.customer&.phone, address_id: o.address_id, rider_id: o.rider_id, shift_id: o.shift_id, is_staff_meal: o.is_staff_meal, scheduled_for: o.scheduled_for,
      subtotal_minor: o.subtotal_minor, discount_minor: o.discount_minor, service_charge_minor: o.service_charge_minor, tax_minor: o.tax_minor,
      rounding_minor: o.rounding_minor, cash_rounding_minor: o.cash_rounding_minor, tip_minor: o.tip_minor, delivery_charge_minor: o.delivery_charge_minor, total_minor: o.total_minor,
      paid_minor: o.paid_minor, due_minor: o.due_minor, item_count: o.items.count { |i| !i.cancelled? },
      **settled_refunds(o),
      # Still on the kitchen's display: a line sent or being made. A walk-in paid at once is "paid" but still cooking
      # (Order.in_kitchen); the till's Preparing count reads this (simple till, 22 Dec 2026). See cooking?.
      cooking: cooking?(o),
      placed_at: o.placed_at, kitchen_started_at: o.kitchen_started_at, kitchen_auto: o.kitchen_auto, kitchen_late_at: o.kitchen_late_at, ready_at: o.ready_at, served_at: o.served_at, paid_at: o.paid_at, closed_at: o.closed_at, voided_at: o.voided_at,
      void_reason: o.void_reason, notes: o.notes, payment_method_summary: o.payment_method_summary, receipt_number: o.receipt_number, taken_by_membership_id: o.taken_by_membership_id, device_id: o.device_id,
      # The waiter (Order Taker) the till picked, with the name: the Orders screen groups and searches by it offline.
      waiter_membership_id: o.waiter_membership_id, waiter_name: o.waiter_name, cashier_name: o.cashier_name,
      client_created_at: o.client_created_at, created_at: o.created_at, updated_at: o.updated_at }
  end

  # Part refunds made while the order was completed. paid_minor still counts them (they corrected the sale and are not
  # owed again), so the money an order holds is paid_minor less this. The screens need it to tell whether an open
  # order is paid above its total (Orders::Transitions.overpaid_minor; 29 Dec 2026 review, ledger-server-2). A list
  # row carries it only where that question arises, an open order paid above its total; a full order always.
  def settled_refunds(o, always: false)
    return {} unless always || (o.paid_minor > o.total_minor && !o.status.in?(%w[paid closed voided refunded]))
    { settled_refunds_minor: [ o.paid_minor - Payments::Refunder.held_minor(o), 0 ].max }
  end

  def full(o)
    summary(o).merge(
      **settled_refunds(o, always: true),
      items: o.items.map { |i| item(i) },
      discounts: o.discounts.map { |d| { id: d.id, order_item_id: d.order_item_id, promotion_id: d.promotion_id, kind: d.kind, value: d.value.to_f, amount_minor: d.amount_minor, reason: d.reason, applied_by_membership_id: d.applied_by_membership_id, approved_by_membership_id: d.approved_by_membership_id } },
      events: o.status_events.map { |e| { from: e.from_status, to: e.to_status, membership_id: e.membership_id, device_id: e.device_id, reason: e.reason, at: e.occurred_at } },
      voids: o.voids.map { |v| { id: v.id, reason: v.reason, stock_action: v.stock_action, amount_minor: v.amount_minor, by_membership_id: v.by_membership_id, approved_by_membership_id: v.approved_by_membership_id, at: v.voided_at } },
      service_charge_percent: o.service_charge_percent.to_f, service_charge_fixed_minor: o.service_charge_fixed_minor, delivery_charge_percent: o.delivery_charge_percent.to_f,
      tax_choice: o.tax_choice, tax_rate_id: o.tax_rate_id, staff_meal_reason: o.staff_meal_reason, regular_discount_removed_at: o.regular_discount_removed_at,
      # Where a delivery goes, for the till that opens it: the saved address, or what a storefront guest typed. Only in
      # the full order, so the order stream's summaries carry no guest's phone or address.
      address_text: o.address&.to_s.presence || o.delivery_address, guest_phone: o.guest_phone,
      refund_accounts: refund_accounts(o),
      story: Orders::Story.for(o)
    )
  end

  # An order on several accounts: what each still carries of it, which is the most a refund can put back there (khata
  # audit of 30 Dec 2026, finding 11: the forms offered the first shares again after one had gone back).
  def refund_accounts(o)
    charged, returned = Payments::Refunder.khata_sums(o)
    return nil if charged.size < 2
    people = Customer.where(id: charged.keys).index_by(&:id)
    charged.filter_map do |id, minor|
      left = minor - returned[id]
      { customer_id: id, name: people[id]&.name, khata_no: people[id]&.khata_no, amount_minor: left } if left.positive?
    end
  end

  def item(i)
    { id: i.id, product_id: i.product_id, variant_id: i.variant_id, deal_id: i.deal_id, name: i.name_snapshot, unit_price_minor: i.unit_price_minor,
      quantity: i.quantity.to_s("F"), unit: i.unit, modifiers_minor: i.modifiers_minor, line_subtotal_minor: i.line_subtotal_minor, line_discount_minor: i.line_discount_minor,
      line_tax_minor: i.line_tax_minor, line_total_minor: i.line_total_minor, tax_rate: i.tax_rate_snapshot.to_f, tax_inclusive: i.tax_inclusive_snapshot,
      notes: i.notes, station_id: i.station_id, course: i.course, status: i.status, sent_at: i.sent_at, bumped_at: i.bumped_at, cancelled_reason: i.cancelled_reason,
      open_item: i.open_item, price_overridden: i.price_overridden, label_price_minor: i.label_price_minor, deal_components: i.deal_components, sort_order: i.sort_order, recipe_cost_minor_snapshot: i.recipe_cost_minor_snapshot,
      modifiers: i.modifiers.map { |m| { id: m.id, modifier_id: m.modifier_id, name: m.name_snapshot, price_minor: m.price_minor_snapshot, quantity: m.quantity.to_s("F") } } }
  end

  def ticket(t)
    { id: t.id, order_id: t.order_id, station_id: t.station_id, kind: t.kind, serial: t.serial, order_type: t.order_type, table_code: t.table_code, waiter_name: t.waiter_name,
      lines: t.lines, printed_at: t.printed_at, acknowledged_at: t.acknowledged_at, created_at: t.created_at }
  end
end
