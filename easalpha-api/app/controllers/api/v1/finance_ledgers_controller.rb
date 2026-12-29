module Api
  module V1
    # ARFAPOS finance screens (24 Dec 2026): the Combined Ledger of payment-account entries with its totals, a payment
    # account's Verify, the Journal Voucher cards, the Equity transactions and the Cash Flow statement.
    class FinanceLedgersController < BaseController
      include CashBranchGuard # Verify opens one payment account by its id, as the Payment Accounts page does

      before_action :authenticate!
      before_action -> { require_permission!("finance.view", "reports.view_all", "settings.manage") }

      # GET /finance/account_ledger?from=&to=&account_id=&cashier_id=&kind=&q=&cursor=&limit=
      def account_ledger
        # A member limited to some branches is refused another branch's drawer or safe asked for by its id, and the
        # register of every account leaves those out, as the Payment Accounts page does (29 Dec 2026 check: this
        # register still handed over the entries and the balance that page refused).
        asked = PaymentAccount.find_by(id: params[:account_id]) if params[:account_id].present?
        guard_account_branch!(asked) if asked
        f = ledger_filters
        rows, cursor = Paginator.call(Finance::AccountLedger.scope(**f), cursor: params[:cursor], limit: params[:limit], order_column: :occurred_at)
        accounts = PaymentAccount.where(id: rows.map(&:payment_account_id).uniq).index_by(&:id)
        cashiers = Finance::AccountLedger.cashier_names(rows.map(&:by_membership_id))
        render json: { data: rows.map { |e| Finance::AccountLedger.row(e, accounts: accounts, cashiers: cashiers) }, next_cursor: cursor, totals: Finance::AccountLedger.totals(**f) }
      end

      # GET /payment_accounts/:id/verify
      def verify_account = render(json: Finance::AccountLedger.verify(guard_account_branch!(PaymentAccount.find(params[:id]))))

      # GET /finance/journal_summary?from=&to=&kind=&account_id=&q=&ref_table=&reversed=  the Journal Voucher cards
      def journal_summary
        scope = JournalEntry.all
        scope = scope.where(business_day: Date.parse(params[:from])..) if params[:from].present?
        scope = scope.where(business_day: ..Date.parse(params[:to])) if params[:to].present?
        scope = scope.where(kind: params[:kind]) if params[:kind].present?
        scope = scope.where(ref_table: params[:ref_table].to_s.split(",")) if params[:ref_table].present?
        scope = scope.where.not(reversed_by_id: nil) if params[:reversed].present?
        scope = scope.where(id: JournalLine.where(gl_account_id: params[:account_id]).select(:journal_entry_id)) if params[:account_id].present?
        scope = scope.where("description ILIKE ?", ApplicationRecord.contains_pattern(params[:q])) if params[:q].present?
        render json: { vouchers: scope.count, total_posted_minor: JournalLine.where(journal_entry_id: scope.select(:id)).sum(:debit_minor), reversed: scope.where.not(reversed_by_id: nil).count }
      end

      # GET /finance/equity_transactions?type=contribution|withdrawal&account_id=&q=&cursor=
      def equity_transactions
        f = { type: params[:type].presence, account_id: params[:account_id].presence, q: params[:q].presence }
        rows, cursor = Paginator.call(Finance::EquityLedger.scope(**f).includes(:gl_account, :journal_entry), cursor: params[:cursor], limit: params[:limit])
        render json: { data: rows.map { |l| Finance::EquityLedger.row(l) }, next_cursor: cursor, totals: Finance::EquityLedger.totals(**f, as_of: today) }
      end

      # GET /finance/cash_flow?from=&to=
      def cash_flow = render(json: Finance::CashFlow.run(from: range.begin, to: range.end))

      private

      def ledger_filters
        { from: range.begin, to: range.end, account_id: params[:account_id].presence, cashier_id: params[:cashier_id].presence, kind: params[:kind].presence, q: params[:q].presence,
          visible: (own_branch_accounts(PaymentAccount.all) unless current_membership.all_branches) }
      end
    end
  end
end
