module Kitchen
  # Orders the kitchen forgot (owner's rule, 31 Dec 2026). An order nobody started is told to the till after the reminder
  # time, moves to Preparing by itself after the first limit, and one still being prepared moves to Ready after the
  # second. It runs on the server every minute, so the till, the board and the reports agree and an order moves with the
  # kitchen screen closed. The beeps are the board's own (web lib/kitchen-timer.ts), from the same settings.
  module Timer
    module_function

    AUTO_NOTE = "moved automatically".freeze

    def minutes(business, key) = business.setting("pos.kds.#{key}").to_i.then { |n| n.positive? ? n : nil }

    def run!(branch, now: Time.current)
      business = branch.business
      remind, prepare, ready = %w[reminder_minutes auto_prepare_minutes auto_ready_minutes].map { |k| minutes(business, k) }
      return 0 unless remind || prepare || ready
      today = branch.business_day_for(now)
      orders = Order.where(branch_id: branch.id).in_kitchen.due_in_kitchen.where("orders.business_day >= ? OR orders.scheduled_for IS NOT NULL", today - 1)
                    .where(id: OrderItem.where(status: %w[sent preparing]).select(:order_id)).includes(:items)
      # cooking?: only where a kitchen screen is in use. A business that cooks from printed slips never presses Start,
      # and every order there would be reported late and moved by a clock.
      orders.find_each.count { |o| OrderSerializers.cooking?(o) && check!(o, now: now, remind: remind, prepare: prepare, ready: ready) }
    end

    # One step at most each time, and an order that fails is logged and leaves the others alone.
    def check!(order, now:, remind:, prepare:, ready:)
      # A guest's round waiting for the cashier is not the kitchen's yet.
      return false if order.qr_status == "pending"
      since = waiting_since(order)
      minutes = (now - since) / 60
      if begun?(order)
        return false unless ready && minutes >= ready
        ready!(order)
      elsif prepare && minutes >= prepare
        start!(order)
      elsif remind && minutes >= remind && order.kitchen_late_at.nil?
        order.update_columns(kitchen_late_at: now, updated_at: now)
        Realtime.order_changed(order)
      else
        return false
      end
      true
    rescue StandardError => e
      Rails.logger.error("[kitchen timer] #{order.id}: #{e.class} #{e.message}")
      false
    end

    # As the board reads it (web kitchenStage): the status, or a line started or finished.
    def begun?(order) = order.status == "preparing" || order.items.any? { |i| i.status.in?(%w[preparing ready]) || Array(i.deal_components).any? { |c| c["bumped_at"] } }

    # When the wait began: the lines still to make were sent, the order was started, or a pre-order came on the screen.
    def waiting_since(order)
      sent = order.items.select { |i| i.status.in?(%w[sent preparing]) }.filter_map(&:sent_at).max
      [ sent || order.placed_at || order.created_at, order.kitchen_started_at, order.scheduled_for && order.scheduled_for - 2.hours ].compact.max
    end

    def start!(order)
      order.update_columns(kitchen_auto: "started")
      Orders::Transitions.start_cooking!(order, reason: AUTO_NOTE)
    end

    def ready!(order)
      order.update_columns(kitchen_auto: "ready")
      Orders::Transitions.ready!(order, reason: AUTO_NOTE)
    end
  end
end
