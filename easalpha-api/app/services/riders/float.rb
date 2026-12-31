module Riders
  # Rider cash float (ArfaPOS Rider Vault): company cash issued to a rider, returned, spent on the road, adjusted, and settled at shift end.
  module Float
    module_function

    # The float out with riders in the books: an issue debits it and a return or a settlement credits it, through
    # the paying account's entry (Finance::Journal::COUNTER).
    PETTY_CASH = Finance::Journal::COUNTER.fetch("rider_float")

    # An issue and a return move money between an account and the rider. A spend and an adjustment touch no account,
    # so they post their own voucher (29 Dec 2026 review: they posted nothing, so Petty Cash kept money no rider held
    # and a spend was an expense the books and the profit never saw): a spend is its expense's category out of Petty
    # Cash, an adjustment is Petty Cash against Cash Over and Short. Only an adjustment takes a negative amount, as
    # the Rider Vault says ("Negative lowers the balance"), and never below a float of nothing.
    def move!(rider, kind:, amount_minor:, actor:, branch:, shift: nil, reason: nil, category_id: nil)
      if kind == "adjust"
        raise Api::Errors::BadRequest.new("float.amount", "Enter the amount to add, or a negative amount to take off") if amount_minor.zero?
      else
        raise Api::Errors::BadRequest.new("float.amount", "Amount must be positive") unless amount_minor.positive?
      end
      day = branch.business_day_for(Time.current)
      Rider.transaction do
        account = shift&.drawer_account || PaymentMethod.active.find_by(kind: "cash")&.payment_account
        delta = case kind
        when "issue" then amount_minor
        when "return" then -amount_minor
        when "spend" then -amount_minor
        when "adjust" then amount_minor
        else raise Api::Errors::BadRequest.new("float.kind", "Unknown movement #{kind}")
        end
        raise Api::Errors::Conflict.new("float.insufficient", "#{rider.name} holds only Rs #{rider.float_minor / 100}") if delta.negative? && rider.float_minor < -delta
        expense = nil
        if kind == "spend"
          category = category_id ? ExpenseCategory.active.find(category_id) : (ExpenseCategory.active.find_by(name: "Rider expense") || ExpenseCategory.active.find_by(name: "Transport") || ExpenseCategory.active.first || ExpenseCategory.create!(name: "Transport"))
          # Spent on the business day, as every other expense is: the UTC calendar date is yesterday for three hours a night.
          expense = Expense.create!(branch: branch, category: category, number: DocumentCounter.next!("expense"), amount_minor: amount_minor, note: "#{rider.name}: #{reason}", spent_on: day, business_day: day,
                                    source: "rider_float", by_membership_id: actor&.id, paid_to: rider.name)
        end
        m = RiderCashMovement.create!(rider: rider, kind: kind, amount_minor: kind == "adjust" ? amount_minor : (delta.negative? ? -amount_minor : amount_minor), reason: reason, payment_account_id: account&.id, expense_id: expense&.id,
                                      shift_id: shift&.id, by_membership_id: actor&.id, business_day: day, occurred_at: Time.current)
        rider.move_float!(delta)
        if kind.in?(%w[issue return]) && account
          account.post!(kind: "rider_float", amount_minor: kind == "issue" ? -amount_minor : amount_minor, business_day: day, ref: m, description: "#{kind == 'issue' ? 'Float issued to' : 'Float returned by'} #{rider.name}", by: actor, shift_id: shift&.id, branch_id: branch.id)
        end
        post_spend!(expense, rider: rider, actor: actor) if expense
        post_adjustment!(m, rider: rider, actor: actor, branch_id: branch.id) if kind == "adjust"
        AuditLog.record(action: "rider_float_#{kind}", record: m, after: { rider: rider.name, amount_minor: amount_minor, reason: reason })
        m
      end
    end

    # A spend's voucher, on the expense: its category's account out of Petty Cash, dated to the expense's business day
    # (Finance::Backfill posts the same one for a spend recorded before 29 Dec 2026).
    def post_spend!(expense, rider:, actor: nil)
      Finance::Journal.post!(business_day: expense.business_day, ref: expense, actor: actor, branch_id: expense.branch_id, description: "Float spent by #{rider.name}: #{expense.label}",
                             lines: [ { account: Finance::Chart.for_expense_category(expense.category), debit_minor: expense.amount_minor }, { account: PETTY_CASH, credit_minor: expense.amount_minor } ])
    end

    # An adjustment's voucher, on the movement: cash found on the rider that the books did not have is an overage,
    # cash the books had and the rider does not is a shortage.
    def post_adjustment!(movement, rider:, branch_id:, actor: nil)
      amount = movement.amount_minor.abs
      lines = movement.amount_minor.positive? ? [ { account: PETTY_CASH, debit_minor: amount }, { account: Finance::Journal::OVER_SHORT, credit_minor: amount } ] : [ { account: Finance::Journal::OVER_SHORT, debit_minor: amount }, { account: PETTY_CASH, credit_minor: amount } ]
      Finance::Journal.post!(business_day: movement.business_day, ref: movement, actor: actor, branch_id: branch_id, lines: lines, description: "Float adjusted for #{rider.name}#{movement.reason.present? ? ": #{movement.reason}" : ''}")
    end

    # A voided spend never happened, so the rider holds that money again: the voucher is reversed and the float goes
    # back up, with a row on the statement. A spend recorded before spends were booked has no voucher to reverse, and
    # Petty Cash still carries its money, so the float going back is the whole correction.
    def unspend!(expense, actor:, reason:)
      spends = RiderCashMovement.where(expense_id: expense.id, kind: "spend")
      amount = -spends.sum(:amount_minor)
      return unless amount.positive?
      rider = spends.order(:occurred_at, :created_at).first.rider
      raise Api::Errors::Conflict.new("expense.rider_removed", "#{expense.label} came out of #{rider.name}'s float, and #{rider.name} is no longer a rider, so the money cannot go back on the float. Leave the expense as it is") if rider.archived_at
      day = expense.branch.business_day_for(Time.current)
      Finance::Journal.reverse_for!(expense, actor: actor, business_day: day)
      m = RiderCashMovement.create!(rider: rider, kind: "spend", amount_minor: amount, reason: "Void #{expense.label}: #{reason}", expense_id: expense.id, by_membership_id: actor&.id, business_day: day, occurred_at: Time.current)
      rider.move_float!(amount)
      m
    end

    # Statement of the float: movements in order with a running balance. With a date range the balance starts from
    # what the rider held before `from` (opening_minor, printed as Brought forward), so the last balance is what the
    # rider held at the end of `to` rather than the sum of the movements inside the range.
    def statement(rider, from: nil, to: nil)
      all = RiderCashMovement.where(rider_id: rider.id)
      scope = all.order(:occurred_at, :created_at)
      scope = scope.where(business_day: from..) if from
      scope = scope.where(business_day: ..to) if to
      opening = from ? signed_sum(all.where(business_day: ...from)) : 0
      rows = scope.map { |m| { id: m.id, kind: m.kind, amount_minor: m.amount_minor, reason: m.reason, business_day: m.business_day, occurred_at: m.occurred_at, by_membership_id: m.by_membership_id, expense_id: m.expense_id, settlement_id: m.settlement_id } }
      balance = opening
      rows.each { |r| balance += r[:kind] == "settle" ? -r[:amount_minor] : r[:amount_minor]; r[:balance_minor] = balance }
      { rider: DeliverySerializers.rider(rider), float_minor: rider.float_minor, opening_minor: opening, closing_minor: balance, rows: rows }
    end

    # Settle rows store the float taken back as a positive amount; every other kind is stored with its sign.
    def signed_sum(scope) = scope.sum(Arel.sql("CASE WHEN kind = 'settle' THEN -amount_minor ELSE amount_minor END")).to_i

    PAYABLE = %w[draft held placed preparing ready served dispatched].freeze

    # Cash on delivery is counted once, as the order's cash payment (QA F1: the till took it as a payment and the
    # settlement deposited it again). An order already paid at the till was the hand-in, so the rider no longer holds
    # its cash; what the rider still owes is the cash collected on orders not paid yet, up to what each one is due.
    def owed_for(delivery)
      order = delivery.order
      return 0 unless order && order.status.in?(PAYABLE)
      delivery.cash_collected_minor.to_i.clamp(0, [ order.total_minor - order.paid_minor, 0 ].max)
    end

    # Cash a rider collected on an order is money taken from the customer: it comes in as the order's payment and
    # goes back as a refund, on record (docs/FLOWS.md 14, "Void or refund"). 29 Dec 2026 review: a void after the
    # delivery made that cash owe nothing (owed_for), so it left what the rider hands in and no shortage was ever
    # recorded. The void is refused until the cash is dealt with; Orders::Transitions.void! asks here.
    def refuse_void_with_cash_out!(order)
      delivery = Delivery.find_by(order_id: order.id)
      return unless delivery && delivery.status == "delivered" && delivery.settled_at.nil?
      owed = owed_for(delivery)
      return unless owed.positive?
      raise Api::Errors::Conflict.new("order.rider_cash", "#{delivery.rider&.name || 'The rider'} collected Rs #{owed / 100} on this order. Take the payment and refund it, or, if the customer got the cash back, set Cash collected to 0 on the delivery first. Then void")
    end

    # The same cash by another door (29 Dec 2026 check): completed unpaid through Direct Unpaid Orders, the order is
    # closed with nothing paid; a closed order owes nothing (owed_for) and takes no payment, so the settlement asked
    # the rider for nothing. Orders::Transitions.close! asks here before it completes an order unpaid. Settling the
    # rider takes the cash as the order's payment, and so does the till: either way the order ends paid, not unpaid.
    def refuse_unpaid_complete_with_cash_out!(order)
      delivery = Delivery.find_by(order_id: order.id)
      return unless delivery && delivery.status == "delivered" && delivery.settled_at.nil?
      owed = owed_for(delivery)
      return unless owed.positive?
      who = delivery.rider&.name
      raise Api::Errors::Conflict.new("order.rider_cash", "#{who || 'The rider'} collected Rs #{owed / 100} on this order and has not handed it in. Settle #{who || 'the rider'} on Rider Vault, or take the payment here, and the order is paid and done. If the customer did not pay, set Cash collected to 0 on the delivery first, then complete it")
    end

    # What the rider collected on an order that was completed unpaid after the delivery, before that was refused
    # (above), up to what the order is still due: nothing was paid for it at the till either.
    def completed_unpaid_for(delivery)
      order = delivery.order
      return 0 unless order && order.status == "closed" && order.unpaid_direct
      delivery.cash_collected_minor.to_i.clamp(0, [ order.total_minor - order.paid_minor, 0 ].max)
    end

    # Settles delivered cash-on-delivery orders: the cash still owed on them plus the float held is what the rider
    # hands in. cash_collected_minor is that cash; collected_total_minor all the cash collected, paid_at_till_minor
    # the part already taken at the till, and voided_minor the cash on orders voided after the delivery, before the
    # void was refused (above): the till took nothing for those, so it is not called paid at the till. Nor is
    # completed_unpaid_minor, the cash on orders completed unpaid after the delivery (29 Dec 2026 check).
    def preview(rider)
      # What DeliverySerializers.delivery reads of each row, loaded once for them all (the rider is this one).
      deliveries = rider.unsettled_deliveries.includes(:zone, :address, order: :customer).to_a
      collected = deliveries.sum { |d| d.cash_collected_minor.to_i }
      owed = deliveries.sum { |d| owed_for(d) }
      voided = deliveries.sum { |d| d.order&.status == "voided" ? d.cash_collected_minor.to_i : 0 }
      unpaid = deliveries.sum { |d| completed_unpaid_for(d) }
      { rider: DeliverySerializers.rider(rider), deliveries_count: deliveries.size, cash_collected_minor: owed, collected_total_minor: collected, paid_at_till_minor: collected - owed - voided - unpaid, voided_minor: voided,
        completed_unpaid_minor: unpaid, float_held_minor: rider.float_minor, expected_minor: owed + rider.float_minor, deliveries: deliveries.map { |d| DeliverySerializers.delivery(d) } }
    end

    def settle!(rider, handed_in_minor:, actor:, branch:, shift: nil, device: nil, note: nil, keep_float: false)
      day = branch.business_day_for(Time.current)
      Rider.transaction do
        p = preview(rider)
        # With nothing out, a second tap on Settle put the same cash in the drawer again as "over" (31 Dec 2026 audit).
        if p[:deliveries_count].zero? && (keep_float || p[:expected_minor].zero?)
          raise Api::Errors::Conflict.new("settle.nothing_due", "#{rider.name} has nothing to hand in: every delivery is settled and no float is out")
        end
        expected = keep_float ? p[:cash_collected_minor] : p[:expected_minor]
        account = shift&.drawer_account || PaymentMethod.active.find_by(kind: "cash")&.payment_account
        s = RiderSettlement.create!(rider: rider, shift_id: shift&.id, number: DocumentCounter.next!("rider_settlement"), deliveries_count: p[:deliveries_count], cash_collected_minor: p[:cash_collected_minor],
                                    float_held_minor: keep_float ? 0 : rider.float_minor, spent_minor: 0, expected_minor: expected, handed_in_minor: handed_in_minor, difference_minor: handed_in_minor - expected,
                                    payment_account_id: account&.id, note: note, settled_by_membership_id: actor&.id, settled_at: Time.current)
        take_cod_payments!(rider.unsettled_deliveries.includes(:order).to_a, actor: actor, device: device, shift: shift)
        rider.unsettled_deliveries.update_all(settled_at: Time.current, settlement_id: s.id)
        unless keep_float || rider.float_minor.zero?
          RiderCashMovement.create!(rider: rider, kind: "settle", amount_minor: rider.float_minor, reason: "Settled #{s.label}", settlement_id: s.id, shift_id: shift&.id, by_membership_id: actor&.id, business_day: day, occurred_at: Time.current)
          rider.update!(float_minor: 0)
        end
        if account && !keep_float && s.float_held_minor.positive?
          account.post!(kind: "rider_float", amount_minor: s.float_held_minor, business_day: day, ref: s, description: "Float returned at settlement by #{rider.name}", by: actor, shift_id: shift&.id, branch_id: branch.id)
        end
        if account && s.difference_minor != 0
          account.post!(kind: "adjustment", amount_minor: s.difference_minor, business_day: day, ref: s, description: "Rider settlement #{s.difference_minor.negative? ? 'short' : 'over'} #{rider.name}", by: actor, shift_id: shift&.id, branch_id: branch.id)
        end
        Notification.create!(kind: "rider_short", title: "#{rider.name} short by Rs #{-s.difference_minor / 100} at settlement", body: note.to_s, link: "/riders/#{rider.id}") if s.difference_minor.negative?
        AuditLog.record(action: "rider_settle", record: s, after: { rider: rider.name, expected_minor: expected, handed_in_minor: handed_in_minor, difference_minor: s.difference_minor })
        s
      end
    end

    # The cash the rider hands in for an unpaid order is that order's cash payment, into the same drawer as the rest
    # of the settlement: the sale is paid and its cash counted once, whichever comes first, the till or the settlement.
    def take_cod_payments!(deliveries, actor:, device:, shift:)
      cash = nil
      deliveries.each do |d|
        owed = owed_for(d)
        next unless owed.positive?
        cash ||= PaymentMethod.active.find_by(kind: "cash") or raise Api::Errors::Conflict.new("settle.no_cash_method", "Turn on a cash payment method to settle cash on delivery")
        Payments::Processor.new(d.order, actor: actor, device: device, shift: shift).call(payments: [ { id: SecureRandom.uuid, method_code: cash.code, amount_minor: owed, tendered_minor: owed } ])
      end
    end
  end
end
