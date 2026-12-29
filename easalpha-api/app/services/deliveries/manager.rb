module Deliveries
  # One delivery record per delivery order: zone and charge from the address, rider assignment, status chips, cash collected. Delivered never closes the order.
  module Manager
    module_function

    def ensure_for!(order)
      return nil unless order.order_type == "delivery"
      Delivery.find_by(order_id: order.id) || Delivery.create!(branch_id: order.branch_id, order: order, rider_id: order.rider_id, zone: zone_for(order), address_id: order.address_id,
                                                               charge_minor: order.delivery_charge_minor, status: order.rider_id ? "assigned" : "unassigned", assigned_at: order.rider_id && Time.current)
    end

    # The zone an order's address falls in: the customer's saved address, or the address a storefront guest typed on
    # the order (Order#delivery_address) when it is attached to nobody.
    def zone_for(order)
      text = zone_text(order)
      text.present? ? DeliveryZone.for_address(branch_id: order.branch_id, text: text) : nil
    end

    def zone_text(order)
      address = order.address_id && order.address
      address ? [ address.area, address.city, address.line1 ].compact.join(" ") : order.delivery_address.to_s
    end

    # The delivery keeps its order's address, zone and charge while it is still on its way: the cashier fixes the
    # address, or changes the charge at payment, after the order went to the kitchen.
    def follow!(order)
      d = order.order_type == "delivery" && Delivery.find_by(order_id: order.id)
      return unless d && !d.status.in?(%w[delivered failed])
      attrs = { "address_id" => order.address_id, "zone_id" => zone_for(order)&.id, "charge_minor" => order.delivery_charge_minor }
      d.update!(attrs) if attrs.any? { |k, v| d[k] != v }
    end

    # Zone lookup for the till before placing: charge and minimum order for an address text.
    def quote(branch:, text:)
      zone = DeliveryZone.for_address(branch_id: branch.id, text: text)
      { zone: zone && DeliverySerializers.zone(zone), charge_minor: zone&.charge_minor || 0, min_order_minor: zone&.min_order_minor || 0, eta_minutes: zone&.eta_minutes }
    end

    def assign!(delivery, rider:, actor:)
      raise Api::Errors::Conflict.new("delivery.status", "Delivery is #{delivery.status}") unless delivery.can_move_to?("assigned") || delivery.status == "assigned"
      raise Api::Errors::Conflict.new("rider.inactive", "#{rider.name} is not active") unless rider.active
      raise Api::Errors::Conflict.new("rider.expired", "#{rider.name} is a temporary rider whose lifetime (#{rider.lifetime_label}) is over") if rider.expired?
      Delivery.transaction do
        delivery.update!(rider: rider, status: "assigned", assigned_at: Time.current, failed_reason: nil)
        delivery.order.update_columns(rider_id: rider.id)
        delivery.events.create!(status: "assigned", by_membership_id: actor&.id, occurred_at: Time.current, note: rider.name)
        rider.update!(status: "busy") if rider.status == "available"
      end
      Realtime.order_changed(delivery.order)
      if rider.membership_id
        Push::Notifier.to_memberships([ rider.membership_id ], title: "New delivery #{delivery.order.label}", body: "Open the rider app to see the address and start the delivery.", url: "/rider", kind: "delivery_assigned", apps: %w[rider])
      end
      delivery
    end

    # Only a delivery that has not set out, or that failed, is taken off its rider (Delivery::FLOW; the till offers
    # no other). 29 Dec 2026 review: a delivered one could be unassigned through the API, which cleared its rider, so
    # the cash collected on it left that rider's settlement.
    def unassign!(delivery, actor:)
      unless delivery.can_move_to?("unassigned") || delivery.status == "unassigned"
        why = delivery.status == "delivered" ? "This order is delivered, so it stays with its rider until the rider is settled" : "This delivery is #{delivery.status.humanize.downcase}. Mark it failed first, then take it off the rider"
        raise Api::Errors::Conflict.new("delivery.status", why)
      end
      Delivery.transaction do
        delivery.update!(rider: nil, status: "unassigned", assigned_at: nil)
        delivery.order.update_columns(rider_id: nil)
        delivery.events.create!(status: "unassigned", by_membership_id: actor&.id, occurred_at: Time.current)
      end
      delivery
    end

    def move!(delivery, to:, actor:, lat: nil, lng: nil, note: nil, cash_collected_minor: nil, occurred_at: Time.current)
      raise Api::Errors::Conflict.new("delivery.status", "Cannot go from #{delivery.status} to #{to}") unless delivery.can_move_to?(to)
      Delivery.transaction do
        attrs = { status: to }
        attrs[:picked_up_at] = occurred_at if to == "picked_up"
        attrs[:delivered_at] = occurred_at if to == "delivered"
        attrs[:failed_reason] = note if to == "failed"
        attrs[:cash_collected_minor] = cash_collected_minor if cash_collected_minor
        delivery.update!(attrs)
        delivery.events.create!(status: to, lat: lat, lng: lng, note: note, by_membership_id: actor&.id, occurred_at: occurred_at)
        delivery.rider&.update!(last_lat: lat, last_lng: lng, last_seen_at: occurred_at) if lat && lng
        if to.in?(%w[delivered failed]) && delivery.rider && !Delivery.where(rider_id: delivery.rider_id, status: %w[assigned picked_up on_the_way arrived]).where.not(id: delivery.id).exists?
          delivery.rider.update!(status: "available")
        end
        Rider.where(id: delivery.rider_id).update_all("orders_used = orders_used + 1") if to == "delivered" && delivery.rider&.temporary
        order = delivery.order
        if to == "picked_up" && order.status.in?(%w[placed preparing ready])
          Orders::Transitions.serve!(order, actor: actor) # dispatched; the cashier still closes it at the till
        end
      end
      Realtime.order_changed(delivery.order)
      delivery
    end

    def failed_by_void!(order)
      d = Delivery.find_by(order_id: order.id)
      return unless d && !d.status.in?(%w[delivered failed])
      d.update!(status: "failed", failed_reason: "order voided")
      d.events.create!(status: "failed", note: "order voided", occurred_at: Time.current)
    end
  end
end
