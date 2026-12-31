module Storefront
  # Online ordering from the public storefront (Website Config): a cart becomes an order with source "online" that
  # waits for the cashier like a QR order, with the customer found or created by phone and the delivery address saved.
  module Ordering
    module_function

    ORDER_TYPES = %w[delivery takeaway].freeze
    # A guest's client id is a key for "this same submit again", never the order's id (review of 6 Nov 2026, A12).
    CLIENT_ID = /\A[\w-]{8,64}\z/

    def client_ref(client_id)
      key = client_id.to_s.strip
      "online:#{key}" if key.match?(CLIENT_ID)
    end

    # The storefront has no OTP step, so a phone is a claim, not an identity. It keeps its own customer records (the
    # ones it created, source "online") and attaches an order only to one of those that never got an account at the
    # till; a phone that belongs to any other customer attaches to nobody, so a guest cannot sit on a regular's
    # history or khata by typing their number (review of 6 Nov 2026, A11). Online orders earn no regular discount
    # either way (Marketing::RegularDiscounts).
    def storefront_customer(name, phone)
      known = Customer.active.find_by(phone: phone)
      return Customer.create!(name: name, phone: phone, source: "online") if known.nil?
      known if known.source == "online" && known.credit_limit_minor.nil? && known.balance_minor.to_i.zero?
    end

    def place!(business, cfg, lines:, order_type:, customer:, notes: nil, client_id: nil)
      ref = client_ref(client_id)
      if ref && (again = Order.find_by(source: "online", aggregator_ref: ref))
        return again # a retry of the same submit: the first order stands
      end
      delivery = cfg.sections["delivery"] || {}
      check_open!(business, cfg, order_type, lines)
      c = customer.to_h.symbolize_keys
      raise Api::Errors::Unprocessable.new("online.name", "Please tell us your name") if c[:name].to_s.strip.blank?
      phone = User.normalize_phone(c[:phone].to_s)
      raise Api::Errors::Unprocessable.new("online.phone", "Please give a valid mobile number") unless phone.to_s.match?(/\A\+\d{8,}\z/)
      raise Api::Errors::Unprocessable.new("online.address", "Please give a delivery address") if order_type.to_s == "delivery" && c[:address].to_s.strip.blank?
      branch = branch!

      name = c[:name].to_s.strip
      order = nil
      tries = 0
      begin
        Order.transaction(requires_new: true) do
          cust = storefront_customer(name, phone)
          address = nil
          if cust && order_type.to_s == "delivery"
            line1 = c[:address].to_s.strip
            address = cust.addresses.find_by(line1: line1) || cust.addresses.create!(line1: line1, area: c[:area].presence, city: c[:city].presence, is_default: cust.addresses.none?)
          end
          # Attached to nobody: the guest's phone and address stay on the order itself, where the cashier, the rider and
          # the delivery board read them (sync-auth#6). Not in the notes: those go to the kitchen screen.
          typed = typed_address(c)
          attrs = { order_type: order_type.to_s, source: "online", customer_id: cust&.id, address_id: address&.id, guest_name: name, guest_phone: cust ? nil : phone,
                    delivery_address: cust || order_type.to_s != "delivery" ? nil : typed.presence, notes: notes.presence,
                    aggregator_ref: ref, qr_status: "pending", qr_guest_token: SecureRandom.hex(8) }
          order = Orders::Builder.create!(attrs.compact, lines: lines, actor: nil, device: nil, branch: branch).order
          min = delivery["min_order_minor"].to_i
          if order_type.to_s == "delivery" && min.positive? && order.subtotal_minor < min
            raise Api::Errors::Unprocessable.new("online.min_order", "Minimum order for delivery is #{business.currency} #{format('%.0f', min / 100.0)}")
          end
          waive_delivery!(order, delivery, branch)
        end
      rescue ActiveRecord::RecordNotUnique
        # Two submits at the same moment (F5, F8): the same one twice, which the submit key's unique index makes one
        # order, answered here; or two new guests with one phone, where the second finds the customer the first made.
        again = ref && Order.find_by(source: "online", aggregator_ref: ref)
        return again if again
        tries += 1
        retry if tries < 2
        raise
      end
      Notification.create!(kind: "online_order", title: "Online #{order.order_type} order from #{order.guest_name}", body: "Waiting for a cashier to accept", link: "/orders/#{order.id}")
      Realtime.order_changed(order)
      order.reload
    end

    # The bill of a cart before it is ordered: the order is built by the same code as the real one, at the same prices,
    # charges and taxes, and rolled back. 31 Dec 2026 review: the page showed only the subtotal on Place order, so a
    # guest learned the delivery charge and the tax after the order was in. No name or phone is needed; the address
    # typed so far picks the delivery zone. A minimum not met is reported, not refused, so the bill still shows.
    def quote(business, cfg, lines:, order_type:, customer: {})
      delivery = cfg.sections["delivery"] || {}
      check_open!(business, cfg, order_type, lines)
      branch = branch!
      bill = nil
      Order.transaction(requires_new: true) do
        attrs = { order_type: order_type.to_s, source: "online", guest_name: "Quote", delivery_address: order_type.to_s == "delivery" ? typed_address(customer.to_h.symbolize_keys).presence : nil }
        order = Orders::Builder.create!(attrs.compact, lines: lines, actor: nil, device: nil, branch: branch).order
        waive_delivery!(order, delivery, branch)
        bill = money(order).merge(min_order_minor: order_type.to_s == "delivery" ? delivery["min_order_minor"].to_i : 0)
        raise ActiveRecord::Rollback
      end
      bill
    end

    # What stops any online order, checked before a bill is worked out or an order taken.
    def check_open!(business, cfg, order_type, lines)
      sections = cfg.sections
      availability = sections["availability"] || {}
      delivery = sections["delivery"] || {}
      raise Api::Errors::Conflict.new("online.closed", (availability["closed_message"].presence || "Online ordering is closed right now")) if availability["online_ordering"] == false
      raise Api::Errors::Conflict.new("online.maintenance", "Ordering is paused for maintenance") if sections.dig("system", "maintenance") == true
      # 29 Dec 2026 review: a read-only business (subscription lapsed) cannot accept an order at the till, so its site
      # must not take one and leave the guest waiting for a cashier.
      raise Api::Errors::Conflict.new("online.closed", "Online ordering is closed right now") if business.read_only?
      raise Api::Errors::Unprocessable.new("online.order_type", "Choose delivery or pickup") unless ORDER_TYPES.include?(order_type.to_s)
      raise Api::Errors::Conflict.new("online.no_delivery", "Delivery is not available; choose pickup") if order_type.to_s == "delivery" && delivery["enabled"] == false
      raise Api::Errors::Unprocessable.new("online.empty", "Add at least one item") if Array(lines).empty?
      Orders::GuestMenu.check!(lines) # only what the page shows: never a dish hidden from online (29 Dec 2026 review)
      unpriced!(lines, order_type)
    end

    # A dish with no price yet was sold online for Rs 0 (31 Dec 2026 review). The page shows it with no Add button; the
    # till still sells it, where a cashier sees the price.
    def unpriced!(lines, order_type)
      products = Product.where(id: Array(lines).filter_map { |l| l[:product_id] }).includes(:variants).index_by(&:id)
      Array(lines).each do |l|
        product = products[l[:product_id].to_s] or next
        size = product.variants.find { |v| v.id == l[:variant_id].to_s }
        next if product.price_for(order_type: order_type.to_s, variant: size, branch_id: branch!.id).to_i.positive?
        raise Api::Errors::Unprocessable.new("product.no_price", "#{product.name} cannot be ordered online yet. Please ask the restaurant.")
      end
    end

    def branch! = Branch.active.order(is_main: :desc).first || raise(Api::Errors::Conflict.new("online.no_branch", "No branch takes online orders"))

    def typed_address(customer) = customer.values_at(:address, :area, :city).map { |v| v.to_s.strip }.reject(&:blank?).join(", ")

    def waive_delivery!(order, delivery, branch)
      free_above = delivery["free_above_minor"]
      return unless order.order_type == "delivery" && free_above.present? && order.subtotal_minor >= free_above.to_i && order.delivery_charge_minor.positive?
      Orders::Builder.new(order, actor: nil, branch: branch).update!(attrs: { delivery_charge_minor: 0, delivery_charge_percent: 0 })
    end

    def money(order)
      { subtotal_minor: order.subtotal_minor, discount_minor: order.discount_minor, service_charge_minor: order.service_charge_minor, delivery_charge_minor: order.delivery_charge_minor,
        tax_minor: order.tax_minor, tax_inclusive_minor: Receipts::Builder.inclusive_tax_minor(order), rounding_minor: order.rounding_minor, total_minor: order.total_minor, currency: order.business.currency }
    end

    # What the guest sees while tracking: the stage, the lines and the money.
    def guest_view(order, cfg)
      eta = (cfg.sections["delivery"] || {})["eta_minutes"]
      { id: order.id, label: order.label, guest_token: order.qr_guest_token, order_type: order.order_type, status: order.status, qr_status: order.qr_status,
        spec_status: order.spec_status, stage: stage(order), eta_minutes: order.order_type == "delivery" ? eta : nil, created_at: order.created_at, placed_at: order.placed_at, ready_at: order.ready_at,
        customer: { name: order.guest_name, address: order.address&.to_s || order.delivery_address },
        items: order.active_items.map { |i| { name: i.name_snapshot, quantity: i.quantity.to_s("F").sub(/\.0+\z/, ""), line_subtotal_minor: i.line_subtotal_minor, line_total_minor: i.line_subtotal_minor - i.line_discount_minor } } }.merge(money(order))
    end

    # One word the storefront shows: waiting, accepted, preparing, ready, on_the_way, done, rejected, cancelled.
    def stage(order)
      return "rejected" if order.qr_status == "rejected"
      return "cancelled" if order.status.in?(%w[voided cancelled])
      return "waiting" if order.qr_status == "pending"
      case order.status
      when "placed", "held", "draft" then "accepted"
      when "preparing" then "preparing"
      when "ready" then "ready"
      when "dispatched" then "on_the_way"
      else "done"
      end
    end
  end
end
