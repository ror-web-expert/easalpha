module Customers
  # Opening balances and balance corrections on a customer account. Every change is a new insert-only row with a reason,
  # who entered it and who approved it, a journal voucher and an audit record; a mistake is reversed, never edited.
  module Accounts
    module_function

    # kind: "opening" (the balance carried over from a paper register) or "adjustment" (a correction).
    # amount_minor is signed: positive means the customer owes more, negative means they owe less.
    def adjust!(customer, kind:, amount_minor:, reason:, actor:, branch:, approver: nil, effective_on: nil)
      BusinessModules.require!(customer.business, "customer_accounts")
      raise Api::Errors::BadRequest.new("adjustment.kind", "Kind must be opening or adjustment") unless kind.to_s.in?(%w[opening adjustment])
      raise Api::Errors::Conflict.new("khata.walk_in", "The walk-in customer has no khata. Pick a named customer") if customer.is_walk_in
      amount = Integer(amount_minor.to_s, exception: false)
      raise Api::Errors::BadRequest.new("adjustment.amount", "Enter an amount more than zero") if amount.nil? || amount.zero?
      raise Api::Errors::BadRequest.new("adjustment.reason", "A reason is required") if reason.to_s.strip.blank?
      today = branch.business_day_for(Time.current)
      on = effective_on.present? ? Date.parse(effective_on.to_s) : today
      raise Api::Errors::BadRequest.new("adjustment.date", "The date cannot be in the future") if on > today
      # The statement day and the voucher day (today) are both closed to new money once locked. An old balance from the
      # paper register is not money taken on its day (on a closed day its voucher is dated today), so only today's lock applies to it.
      days = kind.to_s == "opening" ? [ today ] : [ on, today ].uniq
      days.each { |d| raise Api::Errors::Conflict.new("day.locked", "#{d.strftime('%-d %b %Y')} is closed. A manager must reopen that day first, or pick another date.") if DayClose.locked?(branch.id, d) }
      if kind.to_s == "opening" && (existing = open_opening(customer).first)
        raise Api::Errors::Conflict.new("khata.opening_exists", "#{customer.name} already has an old balance (#{existing.label}). A customer has only one: reverse that entry first to enter it again, or use Add debit / credit.")
      end
      record!(customer, kind: kind.to_s, amount: amount, reason: reason.to_s.strip, actor: actor, approver: approver, branch: branch, on: on, today: today)
    end

    # Reverses an opening balance or an adjustment with a new row of the opposite amount, dated today.
    def reverse!(adjustment, reason:, actor:, branch:, approver: nil)
      BusinessModules.require!(adjustment.customer.business, "customer_accounts")
      raise Api::Errors::Conflict.new("adjustment.reversal", "A reversal cannot be reversed; enter a new adjustment instead") if adjustment.kind == "reversal"
      raise Api::Errors::Conflict.new("adjustment.reversed", "#{adjustment.label} is already reversed") if adjustment.reversed?
      raise Api::Errors::BadRequest.new("adjustment.reason", "A reason is required") if reason.to_s.strip.blank?
      today = branch.business_day_for(Time.current)
      refuse_closed_day!(adjustment, branch, today)
      record!(adjustment.customer, kind: "reversal", amount: -adjustment.amount_minor, reason: reason.to_s.strip, actor: actor, approver: approver, branch: branch, on: today, today: today, reverses: adjustment)
    end

    # 29 Dec 2026 review: the reversal and its voucher are dated today, so a closed today refuses it as it refuses a
    # new adjustment; before, the reversal changed the balance and the books of a day that was already locked. Two
    # branches count: the one the reversal is made from, where its row is filed, and the one the entry was made at,
    # because the reversing voucher goes into the books of the voucher it reverses (Finance::Journal.reverse!). With
    # only the first checked, a reversal made from another branch still wrote a voucher into the closed day.
    def refuse_closed_day!(adjustment, branch, today)
      closed = [ branch.id, adjustment.branch_id ].compact.uniq.select { |id| DayClose.locked?(id, today) }
      return if closed.empty?
      day = today.strftime("%-d %b %Y")
      at = Branch.where(id: closed).order(:created_at).pluck(:name).to_sentence.presence || "the branch of the entry"
      if closed == [ branch.id ]
        raise Api::Errors::Conflict.new("day.locked", "#{day} is closed at #{at}, and a reversal is dated today. A manager must reopen the day first, or reverse it on the next open day.")
      end
      raise Api::Errors::Conflict.new("day.locked", "#{day} is closed at #{at}. A reversal is dated today, and it also goes into the books of the branch where #{adjustment.label} was entered. " \
                                                    "A manager must reopen the day at #{at} first, or reverse it on the next open day.")
    end

    def open_opening(customer)
      CustomerAdjustment.where(customer_id: customer.id, kind: "opening").where.not(id: CustomerAdjustment.where.not(reverses_id: nil).select(:reverses_id))
    end

    def record!(customer, kind:, amount:, reason:, actor:, approver:, branch:, on:, today:, reverses: nil)
      adj = nil
      previous = nil
      Customer.transaction do
        customer.lock!
        previous = customer.balance_minor
        customer.update!(balance_minor: customer.balance_minor + amount)
        adj = CustomerAdjustment.create!(customer: customer, branch_id: branch.id, number: DocumentCounter.next!("customer_adjustment"), kind: kind, amount_minor: amount, reason: reason,
                                         effective_on: on, business_day: today, by_membership_id: actor&.id, approved_by_membership_id: approver&.id, reverses: reverses)
        post_journal!(adj, reverses)
        AuditLog.record(action: kind == "reversal" ? "reverse" : "create", record: adj, approved_by: approver&.user,
                        after: { customer: customer.name, khata_no: customer.khata_no, kind: kind, amount_minor: amount, reason: reason, effective_on: on, balance_before_minor: previous, balance_after_minor: customer.balance_minor, reverses: reverses&.label })
      end
      notify_adjustment(adj, previous)
      adj
    end

    # The entry is saved by now: a WhatsApp message that cannot be made is logged, never turned into an error for a
    # charge, credit or reversal that went through (9 Dec 2026: the owner saw "Could not add the charge" for saved ones).
    def notify_adjustment(adj, previous)
      Customers::Notify.adjustment!(adj, previous_balance_minor: previous)
    rescue StandardError => e
      Rails.logger.error("[khata] adjustment message failed for #{adj.label}: #{e.class}: #{e.message}")
      Sentry.capture_exception(e) if defined?(Sentry)
      []
    end

    # Opening: receivable against owner's capital. Correction up: receivable against other income; down: sales
    # discounts against receivable. A reversal reverses the original voucher.
    def post_journal!(adj, reverses)
      return Finance::Journal.reverse_for!(reverses, business_day: adj.business_day) if reverses
      amount = adj.amount_minor.abs
      counter = adj.kind == "opening" ? "3010" : (adj.amount_minor.positive? ? "4100" : "4900")
      lines = adj.amount_minor.positive? ? [ { account: "1100", debit_minor: amount }, { account: counter, credit_minor: amount } ] : [ { account: counter, debit_minor: amount }, { account: "1100", credit_minor: amount } ]
      day, note = book_day(adj)
      Finance::Journal.post!(business_day: day, lines: lines, ref: adj, branch_id: adj.branch_id,
                             description: "#{adj.kind == 'opening' ? 'Old balance' : 'Account adjustment'} #{adj.customer.name}: #{adj.reason}#{note}")
    end

    # An old balance goes into the books on the day it is an old balance of, as it stands on the statement (khata audit
    # of 30 Dec 2026, finding 07: dated today, receivables on the days between did not agree with the khatas). When that
    # day is closed the books are not opened again for it: the voucher is dated today and says which day it is for.
    def book_day(adj)
      return [ adj.business_day, nil ] if adj.kind != "opening" || adj.effective_on.nil? || adj.effective_on >= adj.business_day
      return [ adj.effective_on, nil ] unless DayClose.locked?(adj.branch_id, adj.effective_on)
      [ adj.business_day, " (balance of #{adj.effective_on.strftime('%-d %b %Y')}, a closed day, so entered today)" ]
    end
  end
end
