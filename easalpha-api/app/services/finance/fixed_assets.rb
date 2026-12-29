module Finance
  # SPEC Fixed Assets: register an asset (posting its acquisition), depreciate it straight-line month by month through
  # journal entries, and dispose of it.
  module FixedAssets
    module_function

    # The two rules every other money entry keeps (a manual voucher among them): nothing is booked ahead of the day
    # it happens, and nothing on a locked day. 29 Dec 2026 review: a purchase, a depreciation run and a disposal took
    # any date, so they wrote vouchers and account rows on locked days and on days still to come.
    # what: "purchase", "depreciation" or "disposal", for the message.
    def guard_day!(day, branch_id:, what:)
      today = Journal.today
      show = ->(d) { d.strftime("%-d %b %Y") }
      raise Api::Errors::BadRequest.new("fixed_asset.future_date", "The #{what} date cannot be after today (#{show.(today)}).") if day > today
      return unless branch_id && DayClose.locked?(branch_id, day)
      raise Api::Errors::Conflict.new("day.locked", "#{show.(day)} is locked, and the #{what} is booked on that day. Reopen it on Day close first, or choose a day that is open.")
    end

    # paid_from: a payment account id, "payable" (owed to a supplier) or "capital" (contributed by the owner)
    def create!(attrs, actor:, branch:, paid_from: nil)
      asset_account = GlAccount.active.find(attrs[:gl_account_id])
      raise Api::Errors::BadRequest.new("fixed_asset.account", "Choose an account under Fixed Assets") unless asset_account.kind == "asset" && asset_account.code.start_with?("15") && asset_account.code != "1590"
      purchased_on = attrs[:purchased_on].presence&.to_date || branch.business_day_for(Time.current)
      guard_day!(purchased_on, branch_id: branch.id, what: "purchase")
      FixedAsset.transaction do
        asset = FixedAsset.create!(name: attrs[:name], gl_account: asset_account, accumulated_account: Chart.account("1590"), expense_account: Chart.account("5900"), cost_minor: attrs[:cost_minor].to_i,
                                   salvage_minor: attrs[:salvage_minor].to_i, purchased_on: purchased_on, useful_life_months: attrs[:useful_life_months].to_i,
                                   note: attrs[:note], branch_id: branch.id)
        credit = case paid_from.to_s
        when "", "capital" then Chart.account("3010")
        when "payable" then Chart.account("2010")
        else Chart.for_payment_account(PaymentAccount.active.find(paid_from))
        end
        Journal.post!(business_day: asset.purchased_on, description: "Asset #{asset.name}", ref: asset, actor: actor, branch_id: branch.id,
                      lines: [ { account: asset_account, debit_minor: asset.cost_minor }, { account: credit, credit_minor: asset.cost_minor } ])
        if credit.payment_account
          credit.payment_account.post!(kind: "withdrawal", amount_minor: -asset.cost_minor, business_day: asset.purchased_on, ref: asset, description: "Asset #{asset.name}", by: actor, branch_id: branch.id, skip_journal: true)
        end
        asset
      end
    end

    # Whole months from the purchase date to the day. A month is over on the purchase date's day of the next month, or
    # on that month's last day when it is shorter (bought 31 Jan: 28 Feb, 31 Mar).
    def months_passed(asset, day)
      n = (day.year * 12 + day.month) - (asset.purchased_on.year * 12 + asset.purchased_on.month)
      (asset.purchased_on >> n) > day ? n - 1 : n
    end

    # Posts depreciation for every full month up to the given date: the months that have passed since the purchase,
    # less the months already booked (what is accumulated, in monthly amounts). 29 Dec 2026 review: a later run
    # counted calendar months from the last run's date, so an asset bought on 15 Jan and run through 20 Feb got its
    # second month on 1 Mar. An asset that was booked a month early that way gets nothing until that month has passed.
    def depreciate!(asset, through: nil, actor: nil)
      through ||= Journal.today
      raise Api::Errors::Conflict.new("fixed_asset.disposed", "#{asset.name} is disposed") unless asset.status == "active"
      guard_day!(through, branch_id: asset.branch_id, what: "depreciation")
      booked = asset.monthly_minor.positive? ? asset.accumulated_minor / asset.monthly_minor : 0
      months = months_passed(asset, through) - booked
      return asset if months <= 0
      amount = [ asset.monthly_minor * months, asset.depreciable_minor - asset.accumulated_minor ].min
      return asset if amount <= 0
      FixedAsset.transaction do
        Journal.post!(business_day: through, description: "Depreciation #{asset.name} (#{months} months)", ref: asset, actor: actor, branch_id: asset.branch_id,
                      lines: [ { account: asset.expense_account, debit_minor: amount }, { account: asset.accumulated_account, credit_minor: amount } ])
        asset.update!(accumulated_minor: asset.accumulated_minor + amount, depreciated_through: through)
      end
      asset
    end

    def dispose!(asset, actor:, on: nil, proceeds_minor: 0, proceeds_account_id: nil)
      on ||= Journal.today
      raise Api::Errors::Conflict.new("fixed_asset.disposed", "#{asset.name} is already disposed") unless asset.status == "active"
      guard_day!(on, branch_id: asset.branch_id, what: "disposal")
      FixedAsset.transaction do
        lines = [ { account: asset.accumulated_account, debit_minor: asset.accumulated_minor }, { account: asset.gl_account, credit_minor: asset.cost_minor } ]
        book = asset.book_value_minor
        if proceeds_minor.to_i.positive? && proceeds_account_id
          pa = PaymentAccount.active.find(proceeds_account_id)
          lines << { account: Chart.for_payment_account(pa), debit_minor: proceeds_minor.to_i }
          pa.post!(kind: "deposit", amount_minor: proceeds_minor.to_i, business_day: on, ref: asset, description: "Sold #{asset.name}", by: actor, branch_id: asset.branch_id, skip_journal: true)
        end
        gain = proceeds_minor.to_i - book
        lines << (gain.negative? ? { account: "5190", debit_minor: -gain } : { account: "4100", credit_minor: gain }) unless gain.zero?
        Journal.post!(business_day: on, description: "Disposal #{asset.name}", ref: asset, actor: actor, branch_id: asset.branch_id, lines: lines)
        asset.update!(status: "disposed", disposed_at: Time.current)
      end
      asset
    end
  end
end
