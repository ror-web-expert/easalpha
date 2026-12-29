module Finance
  # ARFAPOS Financial Statements > Cash Flow (24 Dec 2026): money that actually moved through the payment accounts
  # in the range, grouped the way a cash flow statement reads. Operating: cash from sales (per account), customer
  # account collections, paid to suppliers, expenses, payroll (expenses recorded by payroll and wages) and other
  # movements; investing: fixed assets bought and sold; financing: the owner's deposits and withdrawals (the journal
  # books them to 3010 and 3020) and opening balances. Transfers between accounts are left out; opening and closing
  # cash are the sum of every entry before and through the range, tills included.
  # A shift's float and a cash in come out of the branch's safe, and a drop goes into it (Shifts::Safe): the drawer's
  # row is an opening, a deposit or a withdrawal and only the safe's row is a transfer. The two are one move between
  # two accounts, so the safe's row is netted against the drawer's: what is left of a float or a cash in is the part
  # the safe did not hold, which the journal books to 3010 as the owner's, and nothing is left of a drop. (29 Dec
  # 2026 review: every float read as an owner contribution and every drop as an owner withdrawal.)
  module CashFlow
    module_function

    # The safe's row of such a move: it carries the same reference as the drawer's row, on the same day.
    SAFE_SIDE = <<~SQL.squish.freeze
      account_entries.ref_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM account_entries drawer
        WHERE drawer.business_id = account_entries.business_id AND drawer.ref_table = account_entries.ref_table AND drawer.ref_id = account_entries.ref_id
          AND drawer.payment_account_id <> account_entries.payment_account_id AND drawer.business_day = account_entries.business_day
          AND ((account_entries.kind = 'transfer_out' AND drawer.kind IN ('opening', 'deposit') AND drawer.amount_minor > 0)
            OR (account_entries.kind = 'transfer_in' AND drawer.kind = 'withdrawal' AND drawer.amount_minor < 0)))
    SQL

    def run(from:, to:)
      in_range = AccountEntry.where(business_day: from..to)
      entries = in_range.where.not(kind: %w[transfer_in transfer_out])
      accounts = PaymentAccount.where(id: entries.distinct.pluck(:payment_account_id)).index_by(&:id)
      sales = entries.where(kind: %w[order_payment refund])
      payroll_expense_ids = Expense.where(source: "payroll_sync", id: entries.where(kind: "expense", ref_table: "expenses").select(:ref_id)).select(:id)
      payroll = entries.where(kind: "expense", ref_table: "expenses", ref_id: payroll_expense_ids)
      expenses = entries.where(kind: "expense").where.not(id: payroll.select(:id))
      assets = entries.where(ref_table: "fixed_assets")
      owner = entries.where(kind: %w[deposit withdrawal opening]).where.not(id: assets.select(:id))
      safe_side = in_range.where(kind: %w[transfer_in transfer_out], payment_account_id: PaymentAccount.where(kind: "safe").select(:id)).where(SAFE_SIDE)
      operating_kinds = %w[order_payment refund customer_payment customer_refund supplier_payment expense]
      other = entries.where.not(kind: operating_kinds + %w[deposit withdrawal opening]).where.not(id: assets.select(:id))

      sales_by_account = sales.group(:payment_account_id).sum(:amount_minor).map { |id, v| { account_id: id, account: accounts[id]&.name, kind: accounts[id]&.kind, amount_minor: v } }.sort_by { |r| -r[:amount_minor] }
      operating = {
        sales_minor: sales.sum(:amount_minor), sales_by_account: sales_by_account,
        customer_accounts_minor: entries.where(kind: %w[customer_payment customer_refund]).sum(:amount_minor),
        suppliers_minor: entries.where(kind: "supplier_payment").sum(:amount_minor),
        expenses_minor: expenses.sum(:amount_minor), payroll_minor: payroll.sum(:amount_minor),
        other_minor: other.sum(:amount_minor), other_by_kind: other.group(:kind).sum(:amount_minor)
      }
      operating[:total_minor] = %i[sales_minor customer_accounts_minor suppliers_minor expenses_minor payroll_minor other_minor].sum { |k| operating[k] }
      investing = { purchases_minor: assets.where("amount_minor < 0").sum(:amount_minor), disposals_minor: assets.where("amount_minor > 0").sum(:amount_minor) }
      investing[:total_minor] = investing[:purchases_minor] + investing[:disposals_minor]
      financing = { contributions_minor: owner.where("amount_minor > 0").sum(:amount_minor) + safe_side.where(kind: "transfer_out").sum(:amount_minor),
                    withdrawals_minor: owner.where("amount_minor < 0").sum(:amount_minor) + safe_side.where(kind: "transfer_in").sum(:amount_minor), liabilities_minor: 0 }
      financing[:total_minor] = financing[:contributions_minor] + financing[:withdrawals_minor]

      opening = AccountEntry.where(business_day: ...from).sum(:amount_minor)
      net = operating[:total_minor] + investing[:total_minor] + financing[:total_minor]
      # The safe's rows counted above are no longer transfers, so the three blocks and the transfers still add up to the change in cash.
      transfers = in_range.where(kind: %w[transfer_in transfer_out]).where.not(id: safe_side.select(:id)).sum(:amount_minor)
      { from: from, to: to, operating: operating, investing: investing, financing: financing, net_change_minor: net,
        opening_cash_minor: opening, closing_cash_minor: opening + net + transfers, transfers_net_minor: transfers,
        accounts_balance_minor: PaymentAccount.active.sum(:current_balance_minor) }
    end
  end
end
