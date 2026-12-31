module Orders
  # Creates and edits orders from the till payload. Snapshots names, prices and tax at the time of sale.
  # lines: [{ id?, product_id, variant_id, quantity, notes, course, modifiers: [{ modifier_id, quantity }],
  #           open_item: { name, price_minor }, price_override_minor, label_price_minor, deal_id, deal_choices: [{ product_id, variant_id, quantity }] }]
  class Builder
    attr_reader :order, :added, :removed, :approvals
    # Set only by Sync::Push, for the replay of an order rung up offline: its new lines keep the prices the till
    # charged (Orders::TillPrices, docs/ARCHITECTURE.md 11). Never set for an online request.
    attr_accessor :till_prices

    def initialize(order, actor:, device: nil, branch: nil)
      @order, @actor, @device = order, actor, device
      @branch = branch || order.branch
      @added, @removed, @approvals = [], [], {}
    end

    def self.create!(attrs, lines:, actor:, device:, branch:, approvals: {}, till_prices: nil)
      shift = actor && Shift.for_till(device: device, membership: actor, branch: branch) # the till's shift, as its payments (QA T4)
      order = Order.new(attrs.merge(branch: branch, device: device, taken_by_membership_id: actor&.id, shift_id: shift&.id))
      apply_charge_defaults!(order, attrs, branch.business)
      order.id = attrs[:id] if attrs[:id].present?
      order.business_day ||= branch.business_day_for(order.client_created_at || Time.current)
      builder = new(order, actor: actor, device: device, branch: branch)
      builder.approvals.merge!(approvals)
      builder.till_prices = till_prices
      builder.guard_charges!(default_charges(order.order_type, branch.business, zone: Deliveries::Manager.zone_for(order)))
      Order.transaction do
        builder.validate_customer!
        builder.validate_address!
        builder.validate_order_taker!
        order.save!
        builder.audit_charges!
        builder.apply_lines!(lines)
        Pricing.recalculate!(order)
        Marketing::RegularDiscounts.apply!(order) # SPEC: the till applies the best recency tier automatically
        Marketing::MembershipCards.apply!(order) # ARFAPOS: a live membership card discounts the order by itself
        Pricing.recalculate!(order)
        Pricing.save_all!(order)
        OrderStatusEvent.create!(order: order, from_status: nil, to_status: order.status, membership_id: actor&.id, device_id: device&.id, occurred_at: Time.current)
        builder.assign_table!(order.table_id) if order.table_id
      end
      builder
    end

    CHARGE_FIELDS = %i[service_charge_percent service_charge_fixed_minor delivery_charge_percent delivery_charge_minor].freeze

    # The keys a guest may send in a line (storefront, QR ordering). Prices, open items and approvals never come from
    # the public: a guest line is priced from the catalogue alone.
    GUEST_LINE_KEYS = %w[product_id variant_id quantity notes modifiers deal_id deal_choices course].freeze

    # A guest orders whole dishes: the public pages step a quantity by one. A fraction or a huge number was taken as
    # sent, so a Rs 80 chai at quantity 0.001 was sold for 8 paisa and sent to the kitchen (29 Dec 2026 review). The
    # till keeps its weighed quantities (a scale label on any product), which a guest line never has.
    GUEST_MAX_QUANTITY = 99
    # How many of one extra a dish takes. The screens send 1; an extra that lowers the price counts once.
    MAX_MODIFIER_QUANTITY = 20

    # A whole number from 1 to max as an Integer, else nil. Never raises on what a request can carry.
    def self.whole_number(value, max:)
      q = value.is_a?(Numeric) || value.is_a?(String) ? value.to_d : nil
      q && q.finite? && q.frac.zero? && q >= 1 && q <= max ? q.to_i : nil
    rescue ArgumentError, FloatDomainError
      nil
    end

    def self.guest_lines(lines)
      plain = ->(v) { (v.respond_to?(:to_unsafe_h) ? v.to_unsafe_h : v.to_h).with_indifferent_access }
      Array(lines).map do |l|
        h = plain.call(l).slice(*GUEST_LINE_KEYS)
        unless h[:quantity].blank? || whole_number(h[:quantity], max: GUEST_MAX_QUANTITY)
          raise Api::Errors::Unprocessable.new("order.quantity", "Choose a whole number of each dish, from 1 to #{GUEST_MAX_QUANTITY}")
        end
        h[:modifiers] = Array(h[:modifiers]).map { |m| plain.call(m).slice("modifier_id", "quantity").to_h } if h.key?(:modifiers)
        h[:deal_choices] = Array(h[:deal_choices]).map { |c| plain.call(c).slice("product_id", "variant_id", "quantity").to_h } if h.key?(:deal_choices)
        h.to_h.symbolize_keys
      end
    end
    SERVICE_FIELDS = %i[service_charge_percent service_charge_fixed_minor].freeze

    # Review of 6 Nov 2026, R1: a price-embedded scale label on a product sold by weight. The line charges the printed
    # price exactly, and its quantity is the weight that price buys at the line's unit price: 3 decimals, halves up, in
    # the integer arithmetic of labelWeight in src/lib/pricing.ts, so the till, its receipt and this server agree. The
    # weight is worked out here, never taken from the till, so a label always buys its weight at the catalogue price
    # and cannot hide a discount (no prices.override needed). Guest lines never carry one (GUEST_LINE_KEYS).
    def self.label_weight(label_minor, unit_minor)
      label, unit = label_minor.to_i, unit_minor.to_i
      return BigDecimal(0) unless label.positive? && unit.positive?
      BigDecimal((2000 * label + unit) / (2 * unit)) / 1000
    end

    # The label price a line asks for, when it may have one: a whole positive amount on a product sold by weight.
    def self.label_price(line, product)
      price = label_amount(line[:label_price_minor])
      price && product&.sold_by_weight ? price : nil
    end

    def self.label_amount(value)
      price = value.is_a?(Numeric) ? (value == value.to_i ? value.to_i : nil) : Integer(value.to_s, 10, exception: false)
      price&.positive? ? price : nil
    end

    # The four charge settings of an order, normalised so 10 and 10.0 compare equal.
    def self.charge_values(order)
      CHARGE_FIELDS.index_with { |f| v = order.public_send(f); f.to_s.end_with?("percent") ? v.to_d.to_s : v.to_i }
    end

    # What a fresh order of this type would carry from the settings (and, for a delivery, from the zone its address is in).
    def self.default_charges(order_type, business, zone: nil)
      tmp = Order.new(order_type: order_type, delivery_charge_minor: 0, delivery_charge_percent: 0, service_charge_percent: 0, service_charge_fixed_minor: 0)
      apply_charge_defaults!(tmp, { order_type: order_type }, business)
      zone_charge!(tmp, zone) if zone && order_type.to_s == "delivery"
      charge_values(tmp)
    end

    # Review 3.9 and Appendix A.6: a service charge set to anything but what the order already had (or the settings
    # default for its type) is a price change. It needs prices.override, or a manager PIN that holds it; the till hides
    # the control from roles without it. Every charge change, service or delivery, goes to the audit log with the old
    # and new values. The delivery charge is logged but not blocked: the till legitimately sets it from a zone quote.
    def guard_charges!(before)
      after = Builder.charge_values(order)
      return if after == before
      service_changed = SERVICE_FIELDS.any? { |f| after[f] != before[f] } && SERVICE_FIELDS.any? { |f| after[f] != Builder.default_charges(order.order_type, @branch.business)[f] }
      raise Api::Errors.approval_required([ "prices.override" ], "A manager PIN is required to change the service charge") if service_changed && !can?("prices.override")
      @charge_audit = { before: before.select { |k, v| after[k] != v }, after: after.select { |k, v| before[k] != v } }
    end

    # Written after the order is saved, so the audit row points at a real record.
    def audit_charges!
      return unless @charge_audit
      approver = approvals["prices.override"]
      AuditLog.record(action: "price_change", record: order, before: @charge_audit[:before], after: @charge_audit[:after].merge(charge: true),
                      approved_by: approver && approver != @actor ? approver.user : nil)
      @charge_audit = nil
    end

    def self.service_charge_for(order_type, business)
      types = Array(business.setting("service_charge_order_types"))
      return 0 unless types.include?(order_type.to_s)
      v = business.setting("charges.service_charge.value").to_d
      v.zero? ? business.setting("service_charge_percent").to_d : v
    end

    # SPEC Charges: service charge and delivery charge are each a percent or a fixed amount, pre-filled on the order;
    # the cashier may change or remove either per order (the attrs win); zero or blank disables the default.
    def self.apply_charge_defaults!(order, attrs, business)
      value = service_charge_for(attrs[:order_type] || order.order_type || "walk_in", business)
      unless attrs.key?(:service_charge_percent) || attrs.key?(:service_charge_fixed_minor)
        if business.setting("charges.service_charge.mode").to_s == "fixed"
          order.service_charge_percent = 0
          order.service_charge_fixed_minor = (value * 100).round
        else
          order.service_charge_percent = value
          order.service_charge_fixed_minor = 0
        end
      end
      apply_delivery_default!(order, attrs, business)
    end

    # The delivery charge a delivery takes when the request names none (the till sends the one it quoted, or the one the
    # cashier changed it to): its address's zone's charge (T3/F3), else the settings default. reset: the address moved,
    # so the charge set for the old one goes.
    def self.apply_delivery_default!(order, attrs, business, reset: false)
      return unless order.order_type.to_s == "delivery" && !attrs.key?(:delivery_charge_minor) && !attrs.key?(:delivery_charge_percent)
      zone = Deliveries::Manager.zone_for(order)
      return zone_charge!(order, zone) if zone
      dv = business.setting("charges.delivery_charge.value").to_d
      if business.setting("charges.delivery_charge.mode").to_s == "percent"
        order.delivery_charge_percent = dv
      elsif reset || (dv.positive? && order.delivery_charge_minor.to_i.zero?)
        order.delivery_charge_percent = 0
        order.delivery_charge_minor = (dv * 100).round
      end
    end

    def self.zone_charge!(order, zone)
      order.delivery_charge_percent = 0
      order.delivery_charge_minor = zone.charge_minor
    end

    # Replace or amend lines. Existing lines are matched by id; lines not in the payload are cancelled (removed).
    # remove: for an update replayed from a till's queue, the ids (the server's or the till's own) of the only lines it
    # may cancel (Sync::Push#lines_to_remove): a till without a connection does not know every line the order has.
    def update!(attrs: {}, lines: nil, approvals: {}, remove: nil)
      @approvals.merge!(approvals)
      raise Api::Errors::Conflict.new("order.not_editable", "This order can no longer be changed") unless order.editable?
      raise Api::Errors::Conflict.new("day.locked", "#{order.business_day} is locked. A manager must reopen it first.") if order.business_day && DayClose.locked?(order.branch_id, order.business_day)
      Order.transaction do
        charges_before = Builder.charge_values(order)
        over_limit_before = discounts_over_limit?
        order.assign_attributes(attrs.except(:id))
        Builder.apply_charge_defaults!(order, attrs, order.business) if attrs.key?(:order_type) && order.order_type_changed?
        address_moved = order.address_id_changed? || order.delivery_address_changed?
        Builder.apply_delivery_default!(order, attrs, order.business, reset: true) if address_moved
        guard_charges!(charges_before)
        audit_charges!
        lock_customer! if order.customer_id_changed?
        validate_customer! if order.customer_id_changed?
        validate_address!(kept: !address_moved) if address_moved || order.customer_id_changed?
        # The waiter changed on the till: checked as at create, and a sent order of a type that needs one keeps one.
        waiter_changed, waiter_was = order.waiter_membership_id_changed?, order.waiter_membership_id_was
        if waiter_changed
          validate_order_taker!
          Transitions.require_order_taker!(order) if order.sent?
        end
        apply_lines!(lines, amend: true, remove: remove) if lines
        refuse_emptied! if lines
        # Only a change of the order's type reprices its lines. The till sends order_type with every save, and every
        # such save read the menu price of every line again: a price raised in the menu changed a line the kitchen
        # already had, and a paid order reopened and saved owed the difference (29 Dec 2026 review,
        # orders-payments-server-3). A line keeps the price it was sold at (docs/FLOWS.md 2.4).
        reprice_lines! if attrs.key?(:order_type) && order.order_type_changed?
        Pricing.recalculate!(order)
        Marketing::RegularDiscounts.apply!(order) if order.customer_id_changed? || lines || attrs.key?(:order_type)
        Marketing::MembershipCards.apply!(order) if order.customer_id_changed? || lines || attrs.key?(:order_type)
        Pricing.recalculate!(order)
        guard_discount_limit! unless over_limit_before
        Pricing.save_all!(order)
        assign_table!(order.table_id) if order.table_id_changed? && order.table_id
        Deliveries::Manager.follow!(order)
        record_order_taker_change!(waiter_was) if waiter_changed
      end
      self
    end

    # Taking every item off a sent order cancels the sale: that is a void, with its reason, its record and a manager's
    # PIN where the role needs one (docs/FLOWS.md 14: a cashier must not cancel sales alone). 29 Dec 2026 review
    # (orders-payments-server-2): a cashier refused a void saved the order with no lines and completed it at Rs 0. A
    # draft or held order was never sent and may be emptied.
    def refuse_emptied!
      return unless order.sent? && order.items.none? { |i| !i.cancelled? }
      raise Api::Errors::Conflict.new("order.empty", "Taking every item off #{order.label} cancels it. Void the order with a reason instead.")
    end

    # The order's story says who moved a sent order from one waiter to another (docs/FLOWS.md, D5), and the
    # table follows, so the floor plan names the waiter now serving it.
    def record_order_taker_change!(from_id)
      to_id = order.waiter_membership_id
      names = Membership.unscoped.includes(:user).where(id: [ from_id, to_id ].compact).index_by(&:id)
      name = ->(id) { id ? names[id]&.user&.name || "unknown" : "nobody" }
      Story.record!(order, "order_taker_changed", actor: @actor, device: @device, note: "Waiter #{name.call(from_id)} → #{name.call(to_id)}") if order.sent?
      order.dining_table&.update!(waiter_membership_id: to_id) if order.table_id && to_id && order.dining_table&.current_order_id == order.id
    end

    def apply_lines!(lines, amend: false, remove: nil)
      keep = []
      @deals = deals_for(lines)
      Array(lines).each_with_index do |raw, idx|
        line = raw.to_h.with_indifferent_access
        existing = amend && line[:id].present? ? find_line(line[:id]) : nil
        if existing && !existing.cancelled?
          update_existing!(existing, line, idx)
          keep << existing.id
        else
          item = build_item(line, idx)
          till_prices&.keep!(item, line)
          item.client_line_id = line[:id] if line[:id].to_s.match?(UUID)
          item.save!
          build_modifiers!(item, line[:modifiers])
          keep << item.id
          @added << item
        end
      end
      if amend
        order.items.reload.each do |i|
          next if keep.include?(i.id) || i.cancelled?
          # 29 Dec 2026 review (sync-offline-till-2): a till's offline update cancelled every line it did not carry,
          # the ones it never had among them (a waiter's order it knew only from the list, lines added on a tablet).
          next if remove && !remove.include?(i.id) && !remove.include?(i.client_line_id)
          cancel_item!(i, reason: "removed")
        end
      end
      order.items.reload
    end

    UUID = /\A[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\z/i

    # A line by its id here, or by the till's own id for it: an order made offline gets the server's ids when its
    # record lands, so the till's next update (queued, or made while that push was out) still names its lines by
    # the ids the till gave them. Matched by id alone, every line came back as new and the old ones were cancelled,
    # the kitchen sent both (final round, web-till#3). Never a cancelled line: a till that sets a line back to the
    # size it had sends that line's old id after a save took it off. Matched by that id, a new line was added on every
    # later save and the one before it cancelled, the kitchen getting both each time (review of 22 Dec 2026). The first
    # save adds the line once with the old id as its till id, and later saves find it by that.
    def find_line(id)
      order.items.find { |i| i.id == id && !i.cancelled? } || order.items.find { |i| i.client_line_id == id && !i.cancelled? }
    end

    def validate_customer!
      return if order.customer_id.blank?
      customer = Customer.active.find(order.customer_id)
      raise Api::Errors::Conflict.new("customer.pending", "#{customer.name} is waiting for approval") if customer.status == "pending_approval"
      raise Api::Errors::Conflict.new("customer.deactivated", "#{customer.name} is deactivated") if customer.status == "deactivated"
    end

    # The waiter the till picked (docs/FLOWS.md) must be an active member allowed at this branch: a
    # till offline for a while may still list someone deactivated since. Who they are is not restricted here (a waiter
    # on a tablet picks themselves); the till's picker lists the branch's order takers.
    def validate_order_taker!
      return if order.waiter_membership_id.blank?
      m = Membership.active.find_by(id: order.waiter_membership_id)
      raise Api::Errors::Unprocessable.new("order_taker.unknown", "That waiter is no longer on the staff here; pick another") unless m&.branch_allowed?(@branch.id)
    end

    # A delivery goes to one of the order's own customer's addresses, or the rider rides to someone else's door. An
    # address the request names must be the customer's; one the order kept while its customer changed (an older
    # till, or an offline edit, sends no address) was the previous customer's and is dropped.
    def validate_address!(kept: false)
      return if order.address_id.blank?
      address = CustomerAddress.find_by(id: order.address_id)
      return if address && address.customer_id == order.customer_id
      return order.address_id = nil if kept
      raise Api::Errors::Unprocessable.new("order.address", "That address is not one of this order's customer's addresses")
    end

    # Khata taken on this order for its customer sits on that customer's account, and a refund of it would credit whoever
    # the order names then: once any is captured, the customer stays (review of 6 Nov 2026, R24). A share a split order
    # put on someone else's account names that person on the payment itself, so it does not pin the order's customer.
    def lock_customer!
      return if order.customer_id_was.blank?
      khata = Payment.where(order_id: order.id, status: "captured", customer_id: order.customer_id_was, payment_method_id: PaymentMethod.where(kind: "khata").select(:id)).sum(:amount_minor)
      return unless khata.positive?
      owner = Customer.find_by(id: order.customer_id_was)&.name || "the customer"
      raise Api::Errors::Conflict.new("order.customer_locked", "Rs #{Customers::Notify.rupees(khata)} of #{order.label} is on #{owner}'s account, so its customer cannot be changed")
    end

    # The manual discounts on the order, as last priced, are above what this member may give alone.
    def discounts_over_limit?
      @actor.present? && DiscountLimit.over?(order, @actor.limit_for("discounts.apply"))
    end

    # The edit took the manual discounts above the member's limit: a fixed Rs 450 given on Rs 4,580 is the whole of
    # the order once it is cut to one Rs 450 burger (29 Dec 2026 review, orders-payments-server-4). That needs
    # discounts.above_limit, the member's own or a manager's PIN, whose name then goes on the discounts. An order
    # already above the limit before this edit (one from before the rule) is not held up by it. A guest's round has no
    # actor and only adds lines.
    def guard_discount_limit!
      return unless discounts_over_limit?
      unless can?(DiscountLimit::ABOVE)
        raise Api::Errors.approval_required([ DiscountLimit::ABOVE ], "The discount on #{order.label} is now above your limit for an order this size. Ask a manager for a PIN, or put the items back.")
      end
      DiscountLimit.back!(order, approvals[DiscountLimit::ABOVE])
    end

    def cancel_item!(item, reason:)
      raise Api::Errors.approval_required([ "orders.edit_after_send" ], "Removing a sent item needs orders.edit_after_send", code: "permission.denied") if item.sent_at && !can?("orders.edit_after_send")
      raise Api::Errors.approval_required([ "DELETE_ORDER_ITEM" ], "Deleting a line on a reopened order needs DELETE_ORDER_ITEM", code: "permission.denied") if order.reopened? && !can?("DELETE_ORDER_ITEM")
      item.update!(status: "cancelled", cancelled_reason: reason)
      @removed << item
    end

    def assign_table!(table_id)
      table = DiningTable.active.find(table_id)
      if table.current_order_id && table.current_order_id != order.id && Order.open.where(id: table.current_order_id).exists?
        # An order rung up offline has happened: refused, the sale stayed out of the books until the table was free
        # (31 Dec 2026 audit). It keeps its table and stands beside the running order (DiningTable#release!).
        return if till_prices
        raise Api::Errors::Conflict.new("table.occupied", "Table #{table.code} has an open order")
      end
      table.occupy!(order)
      # The order's waiter is the table's waiter too, so the floor plan and the next round agree with the order.
      table.update!(waiter_membership_id: order.waiter_membership_id) if order.waiter_membership_id && table.waiter_membership_id != order.waiter_membership_id
    end

    private

    # A guest (storefront, QR) has no actor and holds no permission: only a recorded approval allows a guarded step.
    # A refusal of a step a manager's PIN can allow names its permission (Api::Errors.approval_required), so the till's
    # dialog can show it and approve exactly that.
    def can?(code)
      return approvals[code].present? if @actor.nil?
      @actor.can?(code) || approvals[code].present?
    end

    def update_existing!(item, line, idx)
      changes = {}
      changes[:quantity] = line[:quantity].to_d if line.key?(:quantity) && line[:quantity].to_d != item.quantity
      changes[:notes] = line[:notes] if line.key?(:notes)
      changes[:course] = line[:course].to_i if line.key?(:course) && line[:course].to_i.positive?
      changes[:sort_order] = idx
      if line.key?(:price_override_minor) && line[:price_override_minor].present? && line[:price_override_minor].to_i != item.unit_price_minor
        authorize_override!
        changes.merge!(unit_price_minor: line[:price_override_minor].to_i, price_overridden: true, override_approved_by_id: approvals["prices.override"]&.id)
      end
      label_changes!(item, line, changes)
      return if changes.except(:sort_order).empty?
      raise Api::Errors.approval_required([ "orders.edit_after_send" ], "Changing a sent item needs orders.edit_after_send", code: "permission.denied") if item.sent_at && !can?("orders.edit_after_send") && changes.except(:sort_order, :notes).any?
      raise Api::Errors.approval_required([ "MODIFY_REOPEN_DECREASE_QTY" ], "Lowering a quantity on a reopened order needs MODIFY_REOPEN_DECREASE_QTY", code: "permission.denied") if order.reopened? && changes.key?(:quantity) && changes[:quantity] < item.quantity_was.to_d && !can?("MODIFY_REOPEN_DECREASE_QTY")
      before = item.quantity.to_d # after update! the dirty tracking is reset, so quantity_was would equal the new value
      item.update!(changes)
      @added << item if item.sent_at && changes.key?(:quantity) && changes[:quantity] > before
    end

    def build_item(line, idx)
      if line[:deal_id].present?
        build_deal_item(line, idx)
      elsif line[:open_item].present?
        raise Api::Errors.approval_required([ "items.open" ], "Open items need the items.open permission", code: "permission.denied") unless can?("items.open")
        oi = line[:open_item]
        OrderItem.new(order: order, name_snapshot: oi[:name].presence || "Open item", unit_price_minor: oi[:price_minor].to_i, quantity: (line[:quantity].presence || 1).to_d,
                      open_item: true, tax_rate_snapshot: tax_for(nil)&.rate || 0, tax_inclusive_snapshot: tax_for(nil)&.inclusive || false, notes: line[:notes], course: (line[:course].presence || 1).to_i, sort_order: idx, station_id: line[:station_id])
      else
        product = Product.includes(:product_prices, :variants, :tax_rate).find(line[:product_id])
        raise Api::Errors::Unprocessable.new("product.inactive", "#{product.name} is not available") unless product.active && product.archived_at.nil?
        variant = line[:variant_id].present? ? product.variants.find { |v| v.id == line[:variant_id] } : nil
        price = product.price_for(order_type: order.order_type, variant: variant, branch_id: @branch.id)
        tax = tax_for(product.tax_rate)
        item = OrderItem.new(order: order, product: product, variant: variant, name_snapshot: variant ? "#{product.name} (#{variant.name})" : product.name,
                             unit_price_minor: price, quantity: (line[:quantity].presence || 1).to_d, unit: product.sold_by_weight ? product.weight_unit : nil,
                             tax_rate_snapshot: tax&.rate || 0, tax_inclusive_snapshot: tax&.inclusive || false, notes: line[:notes],
                             course: (line[:course].presence || 1).to_i, sort_order: idx, station_id: product.station_id || product.category.station_id)
        if line[:price_override_minor].present? && line[:price_override_minor].to_i != price
          authorize_override!
          item.unit_price_minor = line[:price_override_minor].to_i
          item.price_overridden = true
          item.override_approved_by_id = approvals["prices.override"]&.id
        elsif (label = Builder.label_price(line, product))
          item.label_price_minor = label
          item.quantity = label_weight!(item, label)
        end
        item
      end
    end

    # The deals the lines name, with what build_deal_item reads of them (each part's product and its category for the
    # station, the deal's tax rate, and its business for the time zone of available_at?), loaded once for all the
    # lines: read one at a time, an order with deals loaded the business and tax rate of every deal and the category of
    # every part (L3, 7 Nov 2026).
    def deals_for(lines)
      ids = Array(lines).filter_map { |l| l.to_h.with_indifferent_access[:deal_id].presence&.to_s }.uniq
      ids.empty? ? {} : Deal.active.includes(:business, :tax_rate, deal_items: { product: :category }).where(id: ids).index_by(&:id)
    end

    def build_deal_item(line, idx)
      deal = @deals&.dig(line[:deal_id].to_s) || Deal.active.includes(deal_items: :product).find(line[:deal_id])
      raise Api::Errors::Unprocessable.new("deal.unavailable", "#{deal.name} is not available now") unless deal.available_at?(Time.current)
      components = deal.deal_items.map do |di|
        next if di.choice_group
        { product_id: di.product_id, variant_id: di.variant_id, quantity: di.quantity, name: di.product.name, station_id: di.product.station_id || di.product.category.station_id }
      end.compact
      # A choice must be one the deal offers (a deal item in a choice group); the deal, not the client, sets its quantity.
      options = deal.deal_items.select(&:choice_group)
      picked = Hash.new(0)
      Array(line[:deal_choices]).each do |c|
        c = c.to_h.with_indifferent_access
        option = options.find { |di| di.product_id == c[:product_id] && (c[:variant_id].blank? || di.variant_id.nil? || di.variant_id == c[:variant_id]) }
        raise Api::Errors::Unprocessable.new("deal.choice_invalid", "#{deal.name} does not offer that choice") unless option
        product = option.product
        qty = option.quantity.to_d.positive? ? option.quantity : (c[:quantity].presence || 1).to_d
        picked[option.choice_group] += 1
        # choice_group on the part says it was chosen: the screens read the customer's choice back from it.
        components << { product_id: product.id, variant_id: c[:variant_id].presence || option.variant_id, quantity: qty, name: product.name, station_id: product.station_id || product.category.station_id,
                        choice_group: option.choice_group }
      end
      # One choice for every group, no more (30 Dec 2026, the client's report: wrong ingredient deductions in deals
      # with optional products). No screen asked which option the customer took, so a deal line carried its fixed
      # items only: the drink that was chosen never left stock and never reached the kitchen. A sale replayed from a
      # till that was offline (till_prices) is taken as it was rung up: it happened, and may predate the picker.
      unless till_prices
        options.map(&:choice_group).uniq.each do |group|
          next if picked[group] == 1
          raise Api::Errors::Unprocessable.new(picked[group].zero? ? "deal.choice_missing" : "deal.choice_invalid",
                                               picked[group].zero? ? "#{deal.name}: choose one #{group}" : "#{deal.name}: choose only one #{group}", details: { deal_id: deal.id, choice_group: group })
        end
      end
      tax = tax_for(deal.tax_rate)
      OrderItem.new(order: order, deal: deal, name_snapshot: deal.name, unit_price_minor: deal.price_minor, quantity: (line[:quantity].presence || 1).to_d,
                    tax_rate_snapshot: tax&.rate || 0, tax_inclusive_snapshot: tax&.inclusive || false, notes: line[:notes], course: (line[:course].presence || 1).to_i,
                    sort_order: idx, deal_components: components, station_id: components.map { |c| c[:station_id] }.compact.first)
    end

    # 29 Dec 2026 review: an extra was taken from any product of the business and with any quantity, so "Extra hot" at
    # quantity -22 took a Rs 450 burger down to Rs 10, for a guest on the QR page or the storefront as for a cashier
    # without prices.override. An extra is one the line's product offers, in a whole number from 1; one that lowers the
    # price counts once; and the extras never take a line below zero.
    def build_modifiers!(item, mods)
      mods = Array(mods)
      offered = mods.any? ? offered_modifiers(item) : {}
      mods.each do |m|
        m = m.to_h.with_indifferent_access
        modifier = offered[m[:modifier_id].to_s] or raise Api::Errors::Unprocessable.new("modifier.unavailable", unavailable_modifier(item, m[:modifier_id]))
        # What the line is charged for it: the menu's price, or the till's for an order rung up offline (Orders::TillPrices).
        price = till_prices ? till_prices.modifier_price(m, modifier, item) : modifier.price_minor
        most = price.negative? ? 1 : MAX_MODIFIER_QUANTITY
        quantity = Builder.whole_number(m[:quantity].presence || 1, max: most)
        raise Api::Errors::Unprocessable.new("modifier.quantity", "#{modifier.name} on #{item.name_snapshot} takes a whole number from 1 to #{most}") unless quantity
        OrderItemModifier.create!(order_item: item, modifier_id: modifier.id, name_snapshot: modifier.name, price_minor_snapshot: price, quantity: quantity)
      end
      item.modifiers.reload
      return item.modifiers unless item.unit_price_minor + item.modifiers.sum { |x| (x.price_minor_snapshot * x.quantity).round } < 0
      raise Api::Errors::Unprocessable.new("modifier.below_zero", "The extras chosen for #{item.name_snapshot} take more off than it costs: choose them again")
    end

    # The extras a line may carry, by id: the modifiers of the groups its product is linked to (a deal or an open item
    # has none). A guest's menu is read live, so a guest takes only what is on it now. A till may still list an extra
    # the owner removed since its last sync, and an order rung up offline already carries it: a staff line keeps it.
    def offered_modifiers(item)
      return {} unless item.product_id
      groups = ModifierGroup.active.where(id: ProductModifierGroup.where(product_id: item.product_id).select(:modifier_group_id))
      scope = Modifier.where(modifier_group_id: groups.select(:id))
      scope = scope.where(active: true) if @actor.nil?
      scope.index_by(&:id)
    end

    def unavailable_modifier(item, id)
      name = id.to_s.match?(UUID) ? Modifier.find_by(id: id)&.name : nil
      return "#{item.name_snapshot} takes no extras: add it without them" if item.product_id.nil?
      "#{name || 'One of the extras'} is not offered with #{item.name_snapshot} now: choose the extras again"
    end

    # SPEC: tax rates are linked to finance accounts; the cashier picks No Tax or the rate. Re-snapshots every line.
    def self.apply_tax_choice!(order, tax_rate: nil, none: false)
      raise Api::Errors::Conflict.new("order.not_editable", "This order can no longer be changed") unless order.editable?
      raise Api::Errors::Conflict.new("tax.disabled", "Tax is switched off in Settings, Charges & Tax") if !none && !TaxRate.enabled?(order.business)
      Order.transaction do
        order.items.reject(&:cancelled?).each do |i|
          i.tax_rate_snapshot = none ? 0 : tax_rate.rate
          i.tax_inclusive_snapshot = none ? false : tax_rate.inclusive
        end
        order.tax_choice = none ? "none" : "rate"
        order.tax_rate_id = none ? nil : tax_rate.id
        Pricing.recalculate!(order)
        Pricing.save_all!(order)
      end
      order
    end

    def reprice_lines!
      order.items.each do |i|
        next if i.cancelled? || i.open_item || i.price_overridden || i.product.nil?
        i.unit_price_minor = i.product.price_for(order_type: order.order_type, variant: i.variant, branch_id: @branch.id)
        i.keep_product_discount(force: true) # priced afresh for the new order type: today's discount with today's price
        # A scale label keeps its printed price; the weight it stands for follows the new unit price, as on the till.
        weight = i.label_price_minor ? Builder.label_weight(i.label_price_minor, i.unit_price_minor) : 0
        i.quantity = weight if weight.positive?
      end
    end

    # A scale-label line keeps its printed price and the weight that price buys at the line's unit price, whatever
    # quantity the line sends; label_price_minor null, or a price override, makes it an ordinary line priced by weight.
    # Absent, the label stays as it was (the QR flow re-sends lines without it); the same label sent again stays even
    # if the product has stopped being sold by weight since, so a later save never reprices a sale already made.
    def label_changes!(item, line, changes)
      asked = line.key?(:label_price_minor) ? Builder.label_amount(line[:label_price_minor]) : item.label_price_minor
      label = asked == item.label_price_minor || item.product&.sold_by_weight ? asked : nil
      label = nil if changes[:price_overridden] || item.price_overridden
      changes[:label_price_minor] = label if label != item.label_price_minor
      return unless label
      weight = label_weight!(item, label)
      if weight == item.quantity
        changes.delete(:quantity)
      else
        changes[:quantity] = weight
      end
    end

    def label_weight!(item, label)
      weight = Builder.label_weight(label, item.unit_price_minor)
      return weight if weight.positive?
      raise Api::Errors::Unprocessable.new("label.no_weight", "The scale label for #{item.name_snapshot} is less than 0.001 #{item.unit.presence || 'kg'} at its price")
    end

    def authorize_override!
      raise Api::Errors.approval_required([ "prices.override" ], "A manager PIN is required to override a price") unless can?("prices.override")
    end

    # The item's own rate while active, else the default; none at all while the owner has tax switched off. The
    # cashier's choice for the order comes first (No Tax, or the rate linked to a finance account): it re-priced only
    # the lines the order had when it was made, so a chai added to a No Tax order was charged 16 percent while the
    # order still said No Tax (29 Dec 2026 review, orders-payments-server-6; docs/FLOWS.md 2.8).
    def tax_for(own)
      return nil if order.tax_choice == "none"
      chosen = chosen_tax_rate
      return chosen if chosen
      @tax_for ||= {}
      @tax_for.fetch(own&.id) { @tax_for[own&.id] = TaxRate.for_sale(own, @branch.business) }
    end

    # The rate the cashier chose for this order, as apply_tax_choice! snapshots it; nil when the order has none, when
    # the rate is gone, or while tax is switched off (new lines then carry no tax, as on any order).
    def chosen_tax_rate
      return nil unless order.tax_choice == "rate" && order.tax_rate_id && TaxRate.enabled?(@branch.business)
      return @chosen_tax_rate if defined?(@chosen_tax_rate)
      @chosen_tax_rate = TaxRate.find_by(id: order.tax_rate_id)
    end
  end
end
