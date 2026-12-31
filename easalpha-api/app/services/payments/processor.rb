module Payments
  # Takes one or more payments against an order in a single transaction: rounding, change, tips, khata limits,
  # account postings, order status. Repeating a payment id is a no-op.
  class Processor
    Result = Struct.new(:order, :payments, :change_minor, keyword_init: true)

    def initialize(order, actor:, device: nil, shift: nil)
      @order, @actor, @device, @shift = order, actor, device, shift
      @business = order.business
    end

    # payments: [{ id?, method_code, amount_minor, tendered_minor?, reference?, card_terminal_ref?, tip_minor?, customer_id? }]
    # customer_id on a line: whose money or whose account that part is, when it is not the order's customer. A group
    # order (five students, one bill) is paid as one line per person: a khata line goes on that person's own account,
    # with that person's credit limit and credit hold, and the ledger lists only their share; a cash line just names who
    # paid it for the receipt. Nothing named: the order's customer, as before.
    # offline: the payments were taken on a till with no connection and arrive through the sync queue. The sale has
    # already happened, so a non-cash payment above what the server asks for is taken at the amount due instead of
    # refusing the whole order (a khata sale then puts the server's figure on the account), and one that finds nothing
    # left to pay is skipped. Either is written to the audit log with what the till sent.
    # internal: the system paying with an internal method (the canteen claim's company share); a user's payment, online
    # or from the sync queue, never may, since it moves no money (final round, item 14).
    # business_day: the day the money is dated to when it is not now (a khata charge entered in the admin for a past
    # day, Customers::Charges); the caller has made sure it is not in the future.
    # approvals: the manager approvals that came with a till's request or queued record ({ permission => member }).
    # Given, even empty, the money is taken only when the order's manual discounts are inside the limit or somebody
    # stands behind them (Orders::DiscountLimit.settle!, 29 Dec 2026 check); the system's own payments pass none.
    def call(payments:, tip_minor: 0, offline: false, internal: false, business_day: nil, approvals: nil)
      @business_day = business_day
      lines = Array(payments).map { |p| p.to_h.with_indifferent_access }
      existing = lines.map { |l| l[:id].presence && own_payment(l[:id]) }
      return Result.new(order: @order, payments: existing.compact, change_minor: 0) if lines.any? && existing.all?
      raise Api::Errors::Conflict.new("order.status", "Order is #{@order.status} and cannot be paid") unless @order.status.in?(%w[draft held placed preparing ready served dispatched])
      raise Api::Errors::Conflict.new("order.empty", "Nothing to pay") if @order.active_items.empty?
      raise Api::Errors::BadRequest.new("payment.required", "At least one payment is required") if lines.empty?
      created = []
      fresh = [] # the payments this call records, as opposed to repeats of ones it already has
      change_total = 0
      raise Api::Errors::Conflict.new("day.locked", "#{@order.business_day} is locked") if @order.business_day && DayClose.locked?(@order.branch_id, @order.business_day)
      Order.transaction do
        # Row lock: two tills paying the same order at once take turns, and the second sees the first one's payment.
        @order.lock!
        raise Api::Errors::Conflict.new("order.status", "Order is #{@order.status} and cannot be paid") unless @order.status.in?(%w[draft held placed preparing ready served dispatched])
        Orders::Transitions.place!(@order, actor: @actor, device: @device) if @order.status.in?(%w[draft held])
        @order.tip_minor += tip_minor.to_i if tip_minor.to_i.positive?
        apply_rounding!(lines)
        Orders::Pricing.recalculate!(@order)
        Orders::DiscountLimit.settle!(@order, actor: @actor, approver: approvals[Orders::DiscountLimit::ABOVE]) if approvals
        @order.save! # the journal reads the order's parts (tax, tip, rounding) from the row while each payment posts
        due = @order.total_minor - @order.paid_minor
        lines.each do |l|
          if l[:id].present? && (existing = own_payment(l[:id]))
            created << existing
            next
          end
          day = money_day(l)
          raise Api::Errors::Conflict.new("day.locked", "#{day} is locked") if DayClose.locked?(@order.branch_id, day)
          method = PaymentMethod.active.find_by!(code: l[:method_code].to_s)
          raise Api::Errors::Unprocessable.new("payment.method_internal", "#{method.name} is the system's own method, never a till's: choose cash, card, a wallet, bank or the account") if method.internal? && !internal
          amount = l[:amount_minor].to_i
          raise Api::Errors::BadRequest.new("payment.amount", "Amount must be positive") unless amount.positive?
          raise Api::Errors::BadRequest.new("payment.reference_required", "#{method.name} needs a reference") if method.needs_reference && l[:reference].blank? && l[:card_terminal_ref].blank?
          remaining = due - created.sum(&:amount_minor)
          # Cash above the due is change, as on the till; only cash with nothing left to pay counts as too much.
          if offline && amount > remaining && (!method.cash? || remaining <= 0)
            record_offline_overpayment!(l, method, amount, [ remaining, 0 ].max)
            next if remaining <= 0
            amount = remaining
          end
          raise Api::Errors::Conflict.new("payment.overpaid", "Payment exceeds the amount due") if amount > remaining && !method.cash?
          applied = [ amount, remaining ].min
          raise Api::Errors::Conflict.new("payment.overpaid", "Order is already paid") if applied <= 0
          tendered = method.cash? ? [ l[:tendered_minor].to_i, amount ].max : nil
          change = method.cash? ? [ tendered - applied, 0 ].max : 0
          change_total += change
          payer_id = payer_for(l)
          payment = Payment.new(id: l[:id].presence, order: @order, branch_id: @order.branch_id, shift_id: @shift&.id, payment_method: method, payment_account: method.payment_account,
                                method_code: method.code, amount_minor: applied, tendered_minor: tendered, change_minor: change, reference: l[:reference].presence,
                                card_terminal_ref: l[:card_terminal_ref].presence, received_by_membership_id: @actor&.id, device_id: @device&.id, customer_id: payer_id,
                                business_day: day, received_at: Time.current, client_created_at: l[:client_created_at])
          handle_khata!(method, applied, payer_id, offline: offline)
          payment.shift_id ||= @shift&.id
          payment.save!
          post_to_account!(payment)
          created << payment
          fresh << payment
        end
        # Added to what the order was paid, never reset to the captured total: money given back on an open order is
        # owed again, and a settled order's part refund is not (Payments::Refunder). Counting the captured total forgot
        # the refund, so a part payment after one completed the order (review orders-money#3).
        @order.paid_minor += fresh.sum(&:amount_minor)
        @order.payment_method_summary = Payment.where(order_id: @order.id, status: "captured").group(:method_code).sum(:amount_minor).map { |k, v| "#{k}:#{v}" }.join(",")
        Orders::Pricing.recalculate!(@order)
        @order.save!
        fresh.each do |p|
          Orders::Story.record!(@order, "payment", actor: @actor, device: @device, note: "#{p.payment_method&.name || p.method_code} Rs #{ActiveSupport::NumberHelper.number_to_delimited((p.amount_minor / 100.0).round(2)).delete_suffix('.0')}")
        end
        finalize_paid!(at: offline ? taken_at(created) : nil) if @order.payment_status == "paid"
      end
      notify_khata!(created)
      Result.new(order: @order.reload, payments: created, change_minor: change_total)
    end

    # A sale put on a customer account is messaged to the customer on WhatsApp (setting khata.notify_each_sale); a
    # split order messages each person whose account took a share, each with their own figure.
    def notify_khata!(created)
      fresh = created.select { |p| p.previously_new_record? && p.payment_method.khata? }
      return if fresh.empty?
      order = @order.reload
      fresh.map(&:customer_id).uniq.compact.each do |customer_id|
        Customers::Notify.sale!(order, customer: Customer.find_by(id: customer_id))
      rescue StandardError => e
        Rails.logger.error("[khata] sale message failed for #{@order.id} / #{customer_id}: #{e.message}")
      end
    end

    # What happens once an order is paid in full: receipt number, Paid status, customer stats, loyalty points, the tax
    # invoice and the audit row. Also used to complete an order whose payments already cover a corrected total.
    # at: when the till took the money, for a sale that arrives from the offline queue; now otherwise.
    def finalize_paid!(at: nil)
      Orders::Transitions.number!(@order)
      first_time = @order.paid_at.nil? # a reopened order paid again keeps its one count in the customer's orders and spend
      Orders::Transitions.mark_paid!(@order, actor: @actor, device: @device, at: at)
      update_customer_stats! if first_time
      Loyalty.earn!(@order)
      Tax::Invoicer.enqueue_for(@order)
      AuditLog.record(action: "create", record: @order, after: { paid_minor: @order.paid_minor, methods: @order.payment_method_summary }, table_name: "payments")
    end

    private

    # The last payment's time by the till's clock, inside the client time window and never later than now.
    def taken_at(payments)
      now = Time.current
      payments.filter_map(&:client_created_at).max&.clamp(now - Orders::ClientTime::PAST, now)
    end

    # Cash rounding (Rs 5 or Rs 10) on the first cash payment, on top of the whole-rupee total Pricing already rounded;
    # kept in cash_rounding_minor so every later recalculation keeps it. Any cash-kind method rounds, as on the till.
    def apply_rounding!(lines)
      step = @business.setting("cash_rounding").to_i * 100
      return unless step.positive? && @order.paid_minor.zero? && PaymentMethod.where(kind: "cash", code: lines.map { |l| l[:method_code].to_s }).exists?
      @order.cash_rounding_minor = 0
      Orders::Pricing.recalculate!(@order)
      @order.cash_rounding_minor = Orders::Rounding.round(@order.total_minor, step) - @order.total_minor
    end

    # The till priced the order offline and took more than the server asks for (a regular discount or a price the till
    # did not know yet). Kept in the audit log so a manager can see what the till charged against what was recorded.
    def record_offline_overpayment!(line, method, sent_minor, taken_minor)
      AuditLog.record(action: "offline_payment_adjusted", record: @order,
                      before: { payment_id: line[:id], method_code: method.code, amount_minor: sent_minor },
                      after: { amount_minor: taken_minor, order_total_minor: @order.total_minor, reason: taken_minor.zero? ? "nothing left to pay" : "more than the amount due" })
    end

    # Whose part of the bill a line is: the person it names, or the order's customer. A named person must be one of this
    # business's customers (Customer is tenanted, so a foreign id is simply not found).
    def payer_for(line)
      id = line[:customer_id].presence
      return @order.customer_id if id.nil? || id == @order.customer_id
      Customer.active.find_by(id: id)&.id or raise Api::Errors::Unprocessable.new("payment.customer", "The person named on this payment is not one of your customers")
    end

    # offline: the sale already happened on the till, so a customer over the limit is still charged, and the breach is
    # written to the audit log for a manager instead of leaving the order unpaid with nothing on the account.
    # customer_id: whose account (the line's person, or the order's customer); the limit and the hold are theirs.
    def handle_khata!(method, amount, customer_id, offline: false)
      return unless method.khata?
      BusinessModules.require!(@business, "customer_accounts")
      raise Api::Errors::Conflict.new("khata.no_customer", "Choose a customer to put this order on account") if customer_id.blank?
      customer = Customer.active.lock.find(customer_id)
      raise Api::Errors::Conflict.new("khata.walk_in", "Walk-in customers cannot buy on account") if customer.is_walk_in
      raise Api::Errors::Conflict.new("customer.pending", "#{customer.name} is waiting for approval") if customer.status == "pending_approval"
      raise Api::Errors::Conflict.new("customer.deactivated", "#{customer.name} is deactivated") if customer.status == "deactivated"
      if customer.over_limit?(amount)
        raise Api::Errors::Conflict.new("khata.over_limit", "#{customer.name} would exceed the credit limit of Rs #{ActiveSupport::NumberHelper.number_to_delimited(customer.credit_limit_minor / 100)}") unless offline
        AuditLog.record(action: "khata_over_limit_offline", record: @order,
                        after: { customer_id: customer.id, customer: customer.name, credit_limit_minor: customer.credit_limit_minor, balance_minor: customer.balance_minor, amount_minor: amount })
      end
      credit_hold!(customer, offline: offline)
      customer.update!(balance_minor: customer.balance_minor + amount)
    end

    # No new sales on account while a bill is overdue beyond khata.credit_hold_days; offline, as with the limit, the
    # sale stands and the breach goes to the audit log.
    def credit_hold!(customer, offline:)
      Customers::Overdue.check_credit!(customer, business: @business, today: @order.branch.business_day_for(Time.current))
    rescue Api::Errors::Conflict => e
      raise unless offline && e.code == "khata.overdue"
      AuditLog.record(action: "khata_overdue_offline", record: @order, after: { customer_id: customer.id, customer: customer.name, balance_minor: customer.balance_minor, reason: e.message })
    end

    # A payment id names one payment of this order; one from another order is a mistake, not a repeat.
    def own_payment(id)
      p = Payment.find_by(id: id) or return nil
      raise Api::Errors::Conflict.new("payment.foreign_id", "Payment #{id} belongs to order #{p.order.label}") unless p.order_id == @order.id
      p
    end

    # The business day the money moved: when the till took it (an offline payment, its clock kept within the client
    # time window) or now. Never the shift's opening day, which misdated a sale on a shift past the cutoff and refused
    # every payment on a shift opened on a day locked since (review ledger#2); the shift still chooses the drawer.
    def money_day(line)
      return @business_day if @business_day
      at = line[:client_created_at].present? ? (Orders::ClientTime.clamp(line[:client_created_at], table_name: "payments", record_id: line[:id].presence) rescue nil) : nil
      @order.branch.business_day_for(at || Time.current)
    end

    def post_to_account!(payment)
      return Finance::Journal.khata_sale!(payment) if payment.payment_method.khata?
      return Finance::Journal.internal_sale!(payment) if payment.payment_method.internal? # no money account: the journal only
      account = payment.payment_method.cash? && @shift&.drawer_account ? @shift.drawer_account : payment.payment_account
      return unless account
      payment.update_column(:payment_account_id, account.id)
      account.post!(kind: "order_payment", amount_minor: payment.amount_minor, business_day: payment.business_day, ref: payment,
                    description: "Order #{@order.label} #{payment.method_code}", by: @actor, shift_id: @shift&.id, branch_id: @order.branch_id)
    end

    def update_customer_stats!
      # updated_at too, so /sync/changes carries the new last order to the tills (their offline regular discount needs it).
      Orders::PayerShares.count!(@order)
    end
  end
end
