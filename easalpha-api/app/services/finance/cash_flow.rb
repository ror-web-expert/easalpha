module Finance
  # ARFAPOS Financial Statements > Cash Flow (24 Dec 2026): money that actually moved through the payment accounts
  # in the range, grouped the way a cash flow statement reads. Operating: cash from sales (per account), customer
  # account collections, paid to suppliers, expenses, payroll (expenses recorded by payroll and wages) and other
  # movements; investing: fixed assets bought and sold; financing: the owner's deposits and withdrawals (the journal
  # books them to 3010 and 3020) and opening balances. Transfers between accounts are left out; opening and closing
  # cash are the sum of every entry before and through the range, tills included.
  module CashFlow
    module_function

    def run(from:, to:)
      entries = AccountEntry.where(business_day: from..to).where.not(kind: %w[transfer_in transfer_out])
      accounts = PaymentAccount.where(id: entries.distinct.pluck(:payment_account_id)).index_by(&:id)
      sales = entries.where(kind: %w[order_payment refund])
      payroll_expense_ids = Expense.where(source: "payroll_sync", id: entries.where(kind: "expense", ref_table: "expenses").select(:ref_id)).select(:id)
      payroll = entries.where(kind: "expense", ref_table: "expenses", ref_id: payroll_expense_ids)
      expenses = entries.where(kind: "expense").where.not(id: payroll.select(:id))
      assets = entries.where(ref_table: "fixed_assets")
      owner = entries.where(kind: %w[deposit withdrawal opening]).where.not(id: assets.select(:id))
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
      financing = { contributions_minor: owner.where("amount_minor > 0").sum(:amount_minor), withdrawals_minor: owner.where("amount_minor < 0").sum(:amount_minor), liabilities_minor: 0 }
      financing[:total_minor] = financing[:contributions_minor] + financing[:withdrawals_minor]

      opening = AccountEntry.where(business_day: ...from).sum(:amount_minor)
      net = operating[:total_minor] + investing[:total_minor] + financing[:total_minor]
      transfers = AccountEntry.where(business_day: from..to, kind: %w[transfer_in transfer_out]).sum(:amount_minor)
      { from: from, to: to, operating: operating, investing: investing, financing: financing, net_change_minor: net,
        opening_cash_minor: opening, closing_cash_minor: opening + net + transfers, transfers_net_minor: transfers,
        accounts_balance_minor: PaymentAccount.active.sum(:current_balance_minor) }
    end
  end
end
