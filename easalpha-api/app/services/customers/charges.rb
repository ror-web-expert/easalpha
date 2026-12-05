module Customers
  # Products put on a customer's khata from the admin (Customers > Ledger, Charge products). It is a sale like one at
  # the till: a real takeaway order for the customer on the current branch, priced by Orders::Builder, placed without a
  # kitchen ticket (nothing is cooked to order), paid in full by the khata method through Payments::Processor (the
  # credit limit, the credit hold, the account balance, the journal and the per-sale message, as at the till) and
  # completed, which deducts its stock. The ledger then lists it as a charge with its items, like any till order.
  module Charges
    module_function

    LINE_KEYS = %w[product_id variant_id quantity notes modifiers].freeze

    # lines: [{ product_id, quantity, variant_id?, notes?, modifiers?: [{ modifier_id, quantity }] }]
    # effective_on: a past business day to date the sale to (default today); approver: the manager whose PIN allowed it.
    def charge!(customer, lines:, actor:, branch:, note: nil, effective_on: nil, approver: nil, device: nil)
      method, rows, on = check!(customer, lines, branch, effective_on)
      order = nil
      Order.transaction do
        order = build!(customer, rows, on, actor: actor, branch: branch, device: device, note: note)
        total = order.total_minor
        check_limit!(customer.reload, total)
        Orders::Transitions.place!(order, actor: actor, device: device, kitchen: false)
        Payments::Processor.new(order, actor: actor, device: device).call(payments: [ { method_code: method.code, amount_minor: total } ], business_day: on)
        order.reload
        Orders::Transitions.close!(order, actor: actor, device: device)
        AuditLog.record(action: "khata_charge", record: order, approved_by: approver&.user,
                        after: { customer: customer.name, khata_no: customer.khata_no, amount_minor: total, business_day: on, note: order.notes,
                                 items: order.items.map { |i| { name: i.name_snapshot, quantity: i.quantity.to_s("F"), line_total_minor: i.line_total_minor } },
                                 balance_after_minor: customer.reload.balance_minor })
      end
      order
    end

    # What charge! would put on the account, priced by the same Builder, without keeping anything: the order is built
    # inside a transaction that is rolled back. The admin dialog shows these figures before it saves. Refuses what
    # charge! refuses, except the khata limit, which comes back as limit_message so the dialog can say it.
    def preview(customer, lines:, actor:, branch:, effective_on: nil)
      _, rows, on = check!(customer, lines, branch, effective_on)
      out = nil
      Order.transaction do
        order = build!(customer, rows, on, actor: actor, branch: branch)
        after = customer.balance_minor + order.total_minor
        out = { lines: order.items.reject(&:cancelled?).sort_by(&:sort_order).map { |i| { product_id: i.product_id, name: i.name_snapshot, quantity: i.quantity.to_s("F"), unit_price_minor: i.unit_price_minor, line_total_minor: i.line_total_minor } },
                subtotal_minor: order.subtotal_minor, discount_minor: order.discount_minor, tax_minor: order.tax_minor, service_charge_minor: order.service_charge_minor, total_minor: order.total_minor,
                balance_before_minor: customer.balance_minor, balance_after_minor: after, credit_limit_minor: customer.credit_limit_minor, business_day: on,
                limit_message: customer.over_limit?(order.total_minor) ? limit_message(customer, order.total_minor) : nil }
        raise ActiveRecord::Rollback
      end
      out
    end

    # Everything checked before an order is built: the module, the customer, the khata method, the lines and the day.
    def check!(customer, lines, branch, effective_on)
      BusinessModules.require!(customer.business, "customer_accounts")
      raise Api::Errors::Conflict.new("khata.walk_in", "The walk-in customer has no account. Pick a named customer to charge.") if customer.is_walk_in
      raise Api::Errors::Conflict.new("customer.pending", "#{customer.name} is waiting for approval. Approve the customer first.") if customer.status == "pending_approval"
      raise Api::Errors::Conflict.new("customer.deactivated", "#{customer.name} is deactivated. Turn the customer back on first.") if customer.status == "deactivated"
      method = khata_method or raise Api::Errors::Conflict.new("khata.no_method", "No khata payment method is set up. Add one in Settings > Payment methods.")
      rows = clean_lines(lines)
      check_products!(rows)
      on = day(effective_on, branch.business_day_for(Time.current))
      raise Api::Errors::Conflict.new("day.locked", "#{show_day(on)} is locked. A manager must reopen it first.") if DayClose.locked?(branch.id, on)
      [ method, rows, on ]
    end

    # A takeaway order for the customer, priced as the till prices one (Orders::Builder: catalogue and order-type
    # prices, tax, product and regular-customer discounts, rounding).
    def build!(customer, rows, on, actor:, branch:, device: nil, note: nil)
      attrs = { order_type: "takeaway", source: "till", customer_id: customer.id, notes: note.to_s.strip.presence, business_day: on }
      order = Orders::Builder.create!(attrs, lines: rows, actor: actor, device: device, branch: branch).order
      raise Api::Errors::BadRequest.new("charge.zero", "These products add up to Rs 0, so there is nothing to put on the khata.") unless order.total_minor.positive?
      order
    end

    # The business's khata method: the one coded "khata" when there is one, else the first active method of that kind.
    def khata_method
      scope = PaymentMethod.active.where(kind: "khata")
      scope.find_by(code: "khata") || scope.order(:created_at).first
    end

    def clean_lines(lines)
      plain = ->(v) { (v.respond_to?(:to_unsafe_h) ? v.to_unsafe_h : v.to_h).with_indifferent_access }
      rows = Array(lines).map { |l| plain.call(l).slice(*LINE_KEYS) }.select { |l| l[:product_id].present? }
      raise Api::Errors::BadRequest.new("charge.empty", "Pick at least one product to charge.") if rows.empty?
      rows.map do |l|
        l[:modifiers] = Array(l[:modifiers]).map { |m| plain.call(m).slice("modifier_id", "quantity").to_h } if l.key?(:modifiers)
        l.to_h.symbolize_keys
      end
    end

    # Each product must exist and be on sale, and each quantity must be more than zero; the Builder would refuse too,
    # but this answer says which product and what to do about it.
    def check_products!(rows)
      products = Product.where(id: rows.map { |l| l[:product_id] }).index_by(&:id)
      rows.each do |l|
        product = products[l[:product_id].to_s]
        raise Api::Errors::BadRequest.new("charge.product_missing", "One of the products was not found. It may have been deleted; pick it again.") unless product
        raise Api::Errors::Conflict.new("product.archived", "#{product.name} has been deleted from the menu. Remove it from the list.") if product.archived_at
        raise Api::Errors::Conflict.new("product.inactive", "#{product.name} is switched off. Turn it on in Products first, or remove it from the list.") unless product.active
        qty = BigDecimal(l[:quantity].to_s.presence || "1", exception: false)
        raise Api::Errors::BadRequest.new("charge.quantity", "The quantity of #{product.name} must be more than 0.") unless qty&.positive?
        raise Api::Errors::BadRequest.new("charge.quantity", "The quantity of #{product.name} must be a whole number.") if qty.frac.nonzero? && !product.sold_by_weight
        l[:quantity] = qty
      end
    end

    def day(value, today)
      return today if value.blank?
      on = begin
        Date.iso8601(value.to_s)
      rescue Date::Error
        raise Api::Errors::BadRequest.new("charge.date", "The date must be YYYY-MM-DD.")
      end
      raise Api::Errors::BadRequest.new("charge.date", "#{show_day(on)} is in the future. Pick today or an earlier day.") if on > today
      on
    end

    # The same rule as the till (Customer#over_limit?), with the figures in the answer.
    def check_limit!(customer, total)
      return unless customer.over_limit?(total)
      raise Api::Errors::Conflict.new("khata.over_limit", limit_message(customer, total),
                                      details: { credit_limit_minor: customer.credit_limit_minor, balance_minor: customer.balance_minor, charge_minor: total })
    end

    def limit_message(customer, total)
      rs = ->(minor) { "Rs #{Customers::Notify.rupees((minor / 100.0).round * 100)}" } # whole rupees, as the till shows money
      "This would take #{customer.name} past the khata limit of #{rs.(customer.credit_limit_minor)} (the balance would be #{rs.(customer.balance_minor + total)}). " \
        "Raise the limit on the customer or take a payment first."
    end

    def show_day(date) = date.strftime("%-d %b %Y")
  end
end
