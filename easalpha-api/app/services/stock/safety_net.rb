module Stock
  # SPEC safety net: the till deducts once, at completion. If that call is lost, a job every ten minutes finds completed
  # orders whose stock never moved and deducts them dated to the day the order was sold, never twice.
  module SafetyNet
    INTERVAL = 10.minutes
    LOOKBACK = 14.days
    module_function

    # Completed orders of this business not yet checked. An order with some movement already (a re-deduct after an
    # edit that failed half way) is a candidate too: deduct! skips every row that exists, so a retry never doubles.
    #
    # Not the orders sold while "Deduct stock on sale" was off. Their stamp is empty too, and until the 29 Dec 2026
    # review (stock-server-7) the first run after the switch came on deducted up to 14 days of those past sales from
    # the stock the owner had just counted in, although the switch reads "Off: nothing is deducted on sale". Retry on
    # Deduction Health still deducts one such order on purpose.
    def candidates
      Order.where(status: %w[paid closed]).where(stock_deducted_at: nil).where("orders.business_day >= ?", (Date.current - LOOKBACK)).where.not(SOLD_SWITCHED_OFF)
    end

    # The order's newest audit row is "skipped": the last time it was checked, the switch was off. A later row (a
    # Retry that failed, a completion after the switch came on) makes the order a candidate again. Asked per order,
    # through the index on order_id, so a business that ran for a year with the switch off costs no more to sweep.
    SOLD_SWITCHED_OFF = <<~SQL.squish.freeze
      EXISTS (SELECT 1 FROM deduction_audits skipped WHERE skipped.order_id = orders.id AND skipped.status = 'skipped'
              AND NOT EXISTS (SELECT 1 FROM deduction_audits newer WHERE newer.order_id = skipped.order_id AND newer.checked_at > skipped.checked_at))
    SQL

    def sweep!(trigger: "job", by: nil)
      run = SafetyNetRun.new(trigger: trigger, by_membership_id: by&.id, ran_at: Time.current)
      return run.tap { |r| r.detail = { reason: "deduct_stock_on_sale is off" }; r.save! } unless Deduction.enabled?
      problems = []
      candidates.includes(items: :modifiers).find_each do |order|
        run.checked += 1
        begin
          audit = Deduction.deduct!(order, actor: nil)
          run.deducted += 1 if audit.ledger_entry_ids.any?
        rescue StandardError => e
          run.errors_count += 1
          problems << { order_id: order.id, label: order.label, error: e.message }
        end
      end
      run.detail = { problems: problems.first(50) }
      run.save!
      run
    end

    def status
      last = SafetyNetRun.order(ran_at: :desc).first
      { enabled: Deduction.enabled?, interval_minutes: INTERVAL / 60, lookback_days: LOOKBACK / 1.day,
        last_run_at: last&.ran_at, last_trigger: last&.trigger, last_checked: last&.checked, last_deducted: last&.deducted, last_errors: last&.errors_count,
        # Running means a sweep within the last two intervals (and a minute's slack), i.e. the job is being scheduled.
        next_run_at: last ? last.ran_at + INTERVAL : nil, running: last.present? && last.ran_at > (INTERVAL * 2 + 1.minute).ago,
        pending: candidates.count }
    end
  end
end
