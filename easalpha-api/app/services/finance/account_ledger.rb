module Finance
  # ARFAPOS Combined Ledger (24 Dec 2026): every payment-account entry in one register for a range of business days,
  # with the balance the account held after each line, the range's totals, the ledger's order payments against the
  # paid orders the POS recorded, and a per-account verification of the stored balance against the ledger's sum.
  module AccountLedger
    module_function

    ORDER_KINDS = %w[order_payment refund].freeze
    RUNNING = "SUM(amount_minor) OVER (PARTITION BY payment_account_id ORDER BY occurred_at, created_at, id)".freeze

    # Filters shared by the page and the totals. The window runs over every entry of the business, so the balance
    # after a line is the account's real one however the register is filtered.
    # visible: the payment accounts the reader may see, for a member limited to some branches (CashBranchGuard); nil
    # is every account. Without it the register handed such a member the drawer and safe entries of the other
    # branches, which the account's own page refuses (29 Dec 2026 check).
    def scope(from:, to:, account_id: nil, cashier_id: nil, kind: nil, q: nil, visible: nil)
      s = AccountEntry.from(AccountEntry.select("account_entries.*, #{RUNNING} AS running_minor"), :account_entries).where(business_day: from..to)
      s = s.where(payment_account_id: visible.select(:id)) if visible
      s = s.where(payment_account_id: account_id) if account_id.present?
      s = s.where(by_membership_id: cashier_id) if cashier_id.present?
      s = s.where(kind: kind) if kind.present?
      s = s.where("description ILIKE ?", ApplicationRecord.contains_pattern(q)) if q.present?
      s
    end

    def row(e, accounts:, cashiers:)
      a = accounts[e.payment_account_id]
      PaymentSerializers.entry(e).merge(account: a&.name, account_kind: a&.kind, cashier: cashiers[e.by_membership_id],
                                        in_minor: [ e.amount_minor, 0 ].max, out_minor: [ -e.amount_minor, 0 ].max, balance_after_minor: e.attributes["running_minor"].to_i)
    end

    def cashier_names(ids)
      Membership.where(id: ids.compact.uniq).includes(:user).to_h { |m| [ m.id, m.user.name ] }
    end

    # Totals for the filtered range. Total Balance is what the accounts hold now (the chosen one, else every active
    # account), the rest is the range: in, out, net, order payments in the ledger against paid orders at the POS.
    def totals(from:, to:, account_id: nil, cashier_id: nil, kind: nil, q: nil, visible: nil)
      s = scope(from: from, to: to, account_id: account_id, cashier_id: cashier_id, kind: kind, q: q, visible: visible).unscope(:order)
      accounts = PaymentAccount.active
      accounts = accounts.where(id: visible.select(:id)) if visible
      accounts = accounts.where(id: account_id) if account_id.present?
      everyone = AccountEntry.where(business_day: from..to) # who the Cashier filter offers
      everyone = everyone.where(payment_account_id: visible.select(:id)) if visible
      in_minor = s.where("amount_minor > 0").sum(:amount_minor)
      out_minor = -s.where("amount_minor < 0").sum(:amount_minor)
      orders_in_ledger = s.where(kind: ORDER_KINDS).sum(:amount_minor)
      paid_orders = pos_paid_orders(from, to, visible: visible)
      # Ledger minus Orders compares the range, whatever narrows the register: the POS side knows no account, cashier,
      # type or search. 29 Dec 2026 review: it took the filtered ledger from the whole range's POS total, so any
      # filter turned books that agree into "Should be zero".
      compared = [ account_id, cashier_id, kind, q ].any?(&:present?) ? everyone.where(kind: ORDER_KINDS).sum(:amount_minor) : orders_in_ledger
      names = PaymentAccount.where(id: s.distinct.pluck(:payment_account_id)).index_by(&:id)
      { total_balance_minor: accounts.sum(:current_balance_minor), total_in_minor: in_minor, total_out_minor: out_minor, net_change_minor: in_minor - out_minor,
        order_payments_minor: orders_in_ledger, paid_orders_minor: paid_orders, ledger_minus_orders_minor: compared - paid_orders, entries: s.count,
        by_kind: s.group(:kind).sum(:amount_minor), by_account: s.group(:payment_account_id).sum(:amount_minor).map { |id, v| { account_id: id, account: names[id]&.name, net_minor: v } },
        cashiers: cashier_names(everyone.distinct.pluck(:by_membership_id)).map { |id, name| { id: id, name: name } }.sort_by { |c| c[:name] } }
    end

    # What the POS took for orders in the range, money methods only: a sale or a refund on account, or by an internal
    # method (the canteen's company subsidy), moves no payment account, so none of them is expected in the ledger
    # (as Finance::Ledger.reconciliation).
    # For a reader who sees only some accounts, the money that went into the others is left out here as it is in the
    # ledger, so the two still compare; a payment that names no account stays in, as for everyone.
    def pos_paid_orders(from, to, visible: nil)
      payments = Payment.where(business_day: from..to, status: "captured")
      refunds = Refund.where(business_day: from..to)
      if visible
        payments = payments.where(payment_account_id: nil).or(payments.where(payment_account_id: visible.select(:id)))
        refunds = refunds.where(payment_account_id: nil).or(refunds.where(payment_account_id: visible.select(:id)))
      end
      money = ->(rows) { rows.sum(:amount_minor) - rows.by_method_kind("khata").sum(:amount_minor) - rows.where(payment_method_id: Ledger.internal_methods.select(:id)).sum(:amount_minor) }
      money.call(payments) - money.call(refunds)
    end

    # The stored balance against what the ledger adds up to. A difference means an entry was posted around post!
    # (or a balance was set by hand) and is what the Verify button is for.
    def verify(account)
      sum = account.entries.sum(:amount_minor)
      { account: PaymentSerializers.account(account), ledger_sum_minor: sum, current_balance_minor: account.current_balance_minor, difference_minor: account.current_balance_minor - sum,
        entries: account.entries.count, ok: account.current_balance_minor == sum, checked_at: Time.current }
    end
  end
end
