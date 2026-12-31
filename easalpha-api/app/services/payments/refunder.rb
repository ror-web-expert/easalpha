module Payments
  # Refunds part or all of a paid order back through a payment method. Manager only.
  class Refunder
    # What was put on the customer's account goes back to the account: refunding it in cash or by card would pay out money
    # the customer never paid (QA 6 Nov 2026). Cash, card, wallet and bank are interchangeable (a card sale refunded in
    # cash is fine), and an account refund of a cash sale is store credit, allowed when the order has a customer.
    # Returns the customer an account refund credits (nil for a money refund).
    def self.check_method!(order, method, amount_minor, customer_id: nil)
      return khata_customer!(order, customer_id, amount_minor) if method.khata?
      # What can still go back as money: what the order holds less what still sits on accounts. That is the money paid
      # less the money refunded, less any of it already taken back as credit on an account, so a cash sale taken back
      # as store credit is not paid out again in cash while a sharer's part stays on their account (29 Dec 2026 review).
      other = held_minor(order) - on_accounts(order).values.sum
      return nil if amount_minor <= other
      raise Api::Errors::Conflict.new("refund.method", other.positive? ? "Only #{other / 100} of order #{order.label} was paid in money; refund the rest to the customer's account" : "Order #{order.label} was put on the customer's account: refund it to the account, not in money")
    end

    # Each person's part of this order on account, and what went back to their account. A row that names nobody (from
    # before a part named its payer, 8 Dec 2026) is the order's customer's.
    def self.khata_sums(order)
      own = ->(sums) { sums.each_with_object(Hash.new(0)) { |(id, minor), h| h[id || order.customer_id] += minor } }
      [ own.(Payment.by_method_kind("khata").where(order_id: order.id, status: "captured").group(:customer_id).sum(:amount_minor)),
        own.(Refund.by_method_kind("khata").where(order_id: order.id).group(:customer_id).sum(:amount_minor)) ]
    end

    # What each account still carries of this order: charged less returned, for the accounts where something is left.
    def self.on_accounts(order)
      charged, returned = khata_sums(order)
      charged.to_h { |id, minor| [ id, minor - returned[id] ] }.select { |_, left| left.positive? }
    end

    # Whose account an account refund credits (docs/FLOWS.md 2.10: it goes back to the account the money came from).
    # Named: that person. Nobody named: the one account that still carries part of this order; when several do, the
    # cashier says whose; when none does, the order's customer, as store credit for a money sale. A sharer who is not
    # the order's customer gets back at most what their share put on their account, less what already went back to
    # them. The order's own customer gets back at most what the order holds less what is on other people's accounts.
    # 29 Dec 2026 review (ledger-server-0): with nobody named this always credited the order's customer, with no cap,
    # so the host of a split bill took a credit for a share that stayed owing on another person's account.
    def self.khata_customer!(order, customer_id, amount_minor)
      charged, returned = khata_sums(order)
      left = on_accounts(order)
      id = customer_id.presence
      if id.blank? && left.size > 1
        names = Customer.where(id: left.keys).order(:name).pluck(:name)
        raise Api::Errors::Conflict.new("refund.customer", "Order #{order.label} is on #{names.size} accounts (#{names.join(', ')}): say whose account this refund goes to")
      end
      id ||= left.keys.first || order.customer_id
      raise Api::Errors::Conflict.new("refund.method", "Order #{order.label} has no customer to credit") if id.blank?
      customer = Customer.find_by(id: id) or raise Api::Errors::Conflict.new("refund.customer", "That person is not one of your customers")
      raise Api::Errors::Conflict.new("refund.customer", "#{customer.name} has no account to credit: refund in cash, by card, wallet or bank") if customer.is_walk_in
      rs = ->(minor) { "Rs #{Customers::Notify.rupees(minor)}" }
      if customer.id == order.customer_id
        own = [ held_minor(order) - left.except(customer.id).values.sum, 0 ].max
        return customer if amount_minor <= own
        raise Api::Errors::Conflict.new("refund.too_much", "Only #{rs.(own)} of order #{order.label} can go back to #{customer.name}'s account: the rest is on other people's accounts and goes back to them",
                                        details: { refundable_minor: own })
      end
      raise Api::Errors::Conflict.new("refund.customer", "No part of order #{order.label} is on #{customer.name}'s account") unless charged.key?(customer.id)
      mine = charged[customer.id] - returned[customer.id]
      if amount_minor > mine
        raise Api::Errors::Conflict.new("refund.too_much", "Only #{rs.(mine)} of order #{order.label} is left on #{customer.name}'s account", details: { refundable_minor: mine })
      end
      customer
    end

    # The money an order still holds: what was captured less what went back. paid_minor is not that once a settled
    # order was part refunded (see below), so whether anything is left to give back is read from here.
    def self.held_minor(order)
      Payment.where(order_id: order.id, status: "captured").sum(:amount_minor) - Refund.where(order_id: order.id).sum(:amount_minor)
    end

    # On an open order, money goes back as money, not as a correction of the sale. A part payment on an order never
    # completed (no paid_at) can go back, whole or in part: the order stays open and owes it again, and once it holds
    # nothing it can be voided (the customer left; ledger#0). A reopened order keeps a paid order's rules: only what it
    # was paid beyond its total goes back while it is open (completing it waits for that, order.overpaid); the rest is
    # refunded once it is completed again.
    def self.check_open!(order, amount_minor)
      return if order.paid_minor < order.total_minor && order.paid_at.nil?
      excess = Orders::Transitions.overpaid_minor(order) # what it still holds above its total, not money already given back
      return if excess.positive? && amount_minor <= excess
      raise Api::Errors::Conflict.new("refund.order_open", "Order #{order.label} is open: complete it before refunding.") unless excess.positive?
      raise Api::Errors::Conflict.new("refund.order_open", "Order #{order.label} is still #{order.status}: only the Rs #{Customers::Notify.rupees(excess)} paid above its total can be refunded before it is completed.")
    end

    # internal: the system refunding by an internal method (a cancelled canteen meal's company share); a user's refund,
    # online or from the sync queue, never may (final round, item 14).
    # customer_id: for an account refund of a split order, whose account the money goes back to (Payments::Processor
    # put each person's share on their own account); left out, the order's customer.
    # restock: the cashier says the order was cancelled before it was made (punched by mistake and already paid), so
    # its items go back to stock. Left out, a refund never gives stock back: the food was made (owner's rule, 30 Dec 2026).
    def self.call(order, amount_minor:, method_code:, reason:, actor:, approver: nil, device: nil, shift: nil, id: nil, internal: false, customer_id: nil, restock: false)
      method = PaymentMethod.active.find_by!(code: method_code)
      raise Api::Errors::Unprocessable.new("refund.method_internal", "#{method.name} is the system's own method: refund in cash, by card, wallet or bank, or to the account") if method.internal? && !internal
      refund = nil
      refunded = captured = full = nil
      Order.transaction do
        # Row lock first: a second refund of the same order waits here, then sees this one and is refused below.
        order.lock!
        return Refund.find(id) if id && Refund.exists?(id: id)
        raise Api::Errors::Conflict.new("refund.not_paid", "Only a paid order can be refunded") unless held_minor(order).positive?
        settled = order.status.in?(%w[paid closed refunded])
        check_open!(order, amount_minor) unless settled
        # The refund is dated to the day the money goes back, not the day of the sale (the sale stays on its own day)
        # nor the shift's opening day: a shift past the cutoff spans two days (review ledger#2). The shift keeps the drawer.
        day = order.branch.business_day_for(Time.current)
        raise Api::Errors::Conflict.new("day.locked", "#{day} is locked. A manager must reopen it first.") if DayClose.locked?(order.branch_id, day)
        refunded = Refund.where(order_id: order.id).sum(:amount_minor)
        captured = Payment.where(order_id: order.id, status: "captured").sum(:amount_minor)
        if amount_minor <= 0 || refunded + amount_minor > captured
          # A part refunded order still reads paid in full, so the screens offer too much: say what is left.
          raise Api::Errors::Conflict.new("refund.too_much", "Refund exceeds what was paid: Rs #{Customers::Notify.rupees(captured - refunded)} is left to refund on #{order.label}",
                                          details: { refundable_minor: captured - refunded })
        end
        credited = check_method!(order, method, amount_minor, customer_id: customer_id) # the customer an account refund goes back to
        refund = Refund.create!(id: id, order: order, branch_id: order.branch_id, payment_method: method, payment_account: method.payment_account, amount_minor: amount_minor, customer_id: credited&.id,
                                reason: reason, by_membership_id: actor&.id, approved_by_membership_id: approver&.id, shift_id: shift&.id, business_day: day, refunded_at: Time.current)
        account = method.cash? && shift&.drawer_account ? shift.drawer_account : method.payment_account
        refund.update_column(:payment_account_id, account.id) if account
        account&.post!(kind: "refund", amount_minor: -amount_minor, business_day: refund.business_day, ref: refund, description: "Refund #{order.label}: #{reason}", by: actor, shift_id: shift&.id, branch_id: order.branch_id)
        if method.khata? && credited
          customer = Customer.lock.find(credited.id)
          customer.update!(balance_minor: customer.balance_minor - amount_minor)
          Finance::Journal.khata_refund!(refund) # khata has no payment account, so the journal is posted here
        end
        Finance::Journal.internal_refund!(refund) if method.internal? # nor has an internal method (the canteen subsidy)
        # Money refunded is not money owed (QA T8). On a settled order a part refund corrects the sale (a cold dish): the
        # order stays paid, nothing is due, and a reopen does not ask for it again; reports and the journal take the
        # refund off the sale. Money given back on an open order is owed again.
        order.paid_minor -= amount_minor unless settled
        # An open order handing back its excess stays open, even a zero-total one (a staff meal) refunded in full.
        full = settled && refunded + amount_minor >= captured
        if full
          order.paid_minor = 0 # nothing paid, nothing owed
          order.status = "refunded"
          OrderStatusEvent.create!(order: order, from_status: "paid", to_status: "refunded", membership_id: actor&.id, device_id: device&.id, reason: reason, occurred_at: Time.current)
          Orders::Story.record!(order, "cancelled", actor: actor, device: device, amount_before: order.total_minor, amount_after: 0, note: "refunded: #{reason}")
          # The sale is gone: the points it earned are taken back and the points spent on it are returned, as a void
          # returns them (29 Dec 2026 review, orders-payments-server-8).
          Loyalty.reverse_on_refund!(order)
          # Owner's rule (30 Dec 2026): a refund is for food that was made, so what the order took stays out of stock
          # and its cost stands (the client's report: refunded prepared food went back to raw material). Stock comes
          # back only when the cashier says the order was cancelled before it was made, and only while Return stock
          # on cancellation is on, as for a void. Until this date every full refund returned the stock with that
          # setting on, cooked or not.
          if order.stock_deducted_at
            if restock && InventorySetting.current.return_on_cancel
              Stock::Deduction.return!(order, actor: actor, reason: "refund: cancelled before it was made")
              stock_action = "returned"
            else
              Stock::Deduction.waste!(order, reason: "refund: #{reason}")
              stock_action = "waste"
            end
          end
        end
        unless full
          Orders::Story.record!(order, "refund", actor: actor, device: device, note: "Rs #{ActiveSupport::NumberHelper.number_to_delimited((amount_minor / 100.0).round(2)).delete_suffix('.0')} by #{method.name}: #{reason}")
        end
        # The same rule as pricing: a reopened order whose excess was refunded is paid, not stranded as partial.
        order.payment_status = Orders::Pricing.payment_status_for(order)
        order.save!
        # The customer's spend counted the order when it was first paid in full (paid_at); a part payment going back on an
        # order never completed was never counted.
        Orders::PayerShares.refund!(order, amount_minor, credited_id: credited&.id) if order.paid_at
        refund.stock_action = stock_action || "none"
        AuditLog.record(action: "refund", record: order, after: { amount_minor: amount_minor, method: method.code, reason: reason, full: full, stock_action: refund.stock_action, **(credited ? { customer_id: credited.id, customer: credited.name } : {}) }, approved_by: approver&.user)
      end
      Realtime.order_changed(order)
      refund
    end
  end
end
