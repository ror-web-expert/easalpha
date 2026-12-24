module Finance
  # ARFAPOS Equity (24 Dec 2026): every journal line on an equity account as a transaction. A credit grows the
  # owner's stake (a contribution), a debit shrinks it (a withdrawal or drawing); the totals come from the same
  # lines, and Net Equity is the equity statement's figure with current earnings.
  module EquityLedger
    module_function

    def scope(type: nil, account_id: nil, q: nil)
      s = JournalLine.joins(:gl_account, :journal_entry).where(gl_accounts: { kind: "equity" })
      s = s.where(gl_account_id: account_id) if account_id.present?
      s = s.where("journal_lines.credit_minor > 0") if type == "contribution"
      s = s.where("journal_lines.debit_minor > 0") if type == "withdrawal"
      s = s.where("journal_entries.description ILIKE :q OR journal_lines.description ILIKE :q OR gl_accounts.name ILIKE :q", q: ApplicationRecord.contains_pattern(q)) if q.present?
      s
    end

    def row(l)
      e = l.journal_entry
      { id: l.id, journal_entry_id: e.id, voucher: e.label, kind: e.kind, business_day: e.business_day, posted_at: e.posted_at, account_id: l.gl_account_id, code: l.gl_account.code, account: l.gl_account.name,
        description: l.description || e.description, type: l.credit_minor.positive? ? "contribution" : "withdrawal", debit_minor: l.debit_minor, credit_minor: l.credit_minor, reversed: e.reversed_by_id.present? }
    end

    def totals(type: nil, account_id: nil, q: nil, as_of: Date.current)
      s = scope(type: type, account_id: account_id, q: q)
      equity = Statements.equity(as_of: as_of)
      { transactions: s.count, contributions_minor: s.sum("journal_lines.credit_minor"), withdrawals_minor: s.sum("journal_lines.debit_minor"),
        net_equity_minor: equity[:total_with_earnings_minor], equity_accounts_minor: equity[:total_minor], current_earnings_minor: equity[:current_earnings_minor] }
    end
  end
end
