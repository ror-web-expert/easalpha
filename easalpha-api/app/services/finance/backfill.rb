module Finance
  # One-off corrections for money recorded before the journal covered it, run by the finance:* rake tasks (a dry run
  # unless told to write). Each step is idempotent: what is already in the journal is left alone, so a second run
  # posts nothing. Every voucher is dated to the day of the record behind it, a locked day included: the record
  # already sits on that day in the customer and supplier ledgers, and the books should agree with them there.
  module Backfill
    module_function

    # Khata refunds made before the khata refund journal existed (deploy#5): the customer's balance went down but no
    # voucher was posted, so Accounts Receivable and Sales stayed overstated.
    def khata_refunds!(dry_run: true)
      refunds = Refund.by_method_kind("khata").where.not(id: JournalEntry.where(ref_table: "refunds").select(:ref_id)).includes(:order).order(:refunded_at, :created_at)
      run(dry_run) do
        refunds.map do |r|
          e = Journal.khata_refund!(r)
          row("#{r.order.label} refund #{r.business_day} #{money(r.amount_minor)} on account#{locked(r.branch_id, r.business_day)}", e)
        end
      end
    end

    # Suppliers taken on with an opening balance before openings were journaled (QA B10): Accounts Payable fell short
    # of the supplier ledgers by every opening.
    def supplier_openings!(dry_run: true)
      suppliers = Supplier.where.not(opening_balance_minor: 0).where.not(id: JournalEntry.where(ref_table: "suppliers").select(:ref_id)).order(:created_at)
      branch = Branch.order(:created_at).first
      run(dry_run) do
        suppliers.map do |s|
          day = branch.business_day_for(s.created_at)
          e = Journal.supplier_opening!(s, business_day: day, branch_id: branch.id)
          row("#{s.name} opening #{day} #{money(s.opening_balance_minor)}#{locked(branch.id, day)}", e)
        end
      end
    end

    # Opening stock that the items import booked as an Adjustment (until 29 Dec 2026). An adjustment's counter account
    # is Waste and Spoilage, so stock the owner already had read as a gain: profit on a day with no sale (the client's
    # list of 29 Dec 2026, "opening inventory incorrectly recorded as profit"). The import now posts an Opening
    # Balance, which is the owner's capital; this books the old ones the same way:
    # - a voucher on the import's own day moves the value of the stock it brought in from Waste and Spoilage to
    #   Owner's Capital;
    # - the document becomes an Opening Balance with the next number of that type (OPB-000002, was ADJ-000001), unless
    #   the same file also took stock out (a negative opening quantity, which was a real adjustment: that document
    #   stays an Adjustment with its number).
    # The stock ledger is insert-only (the database refuses any change to a row), so its rows stay adjustment rows
    # with their quantities, values and days. Finance::ProfitLoss leaves the adjustment rows of an Opening Balance
    # document out of its stock differences, so the import is on no line of the Profit and Loss once it is rebooked.
    # A document is found by its voucher, so a second run posts nothing.
    def import_openings!(dry_run: true)
      docs = StockDocument.where(kind: "adjustment", status: "posted", reason: IMPORT_REASON)
                          .where.not(id: JournalEntry.where(ref_table: "stock_documents").where("description LIKE ?", "%#{IMPORT_VOUCHER}%").select(:ref_id)).order(:posted_at, :created_at).to_a
      run(dry_run) do
        docs.map do |doc|
          entries = StockLedgerEntry.where(ref_table: "stock_documents", ref_id: doc.id, kind: "adjustment", reverses_entry_id: nil, reversed_by_entry_id: nil)
          value = entries.where("quantity > 0").sum(:value_minor).to_i
          next unless value.positive? # an import with no cost moved no money: nothing was booked as profit
          mixed = entries.where("quantity < 0").exists?
          was = doc.label
          unless mixed
            # Documents are numbered per type, so it takes the next Opening Balance number: its Adjustment number may
            # be one an Opening Balance already has (the live dry run of 30 Dec 2026 was refused on that).
            number = DocumentCounter.next!("stock_opening_balance", after: StockDocument.where(kind: "opening_balance").maximum(:number).to_i)
            doc.update_columns(kind: "opening_balance", number: number, to_section_id: doc.to_section_id || doc.from_section_id, from_section_id: nil, updated_at: Time.current)
          end
          name = mixed ? was : "#{doc.label} (was #{was})"
          e = Journal.post!(business_day: doc.business_day, description: "#{name} #{IMPORT_VOUCHER}", ref: doc, branch_id: doc.branch_id,
                            lines: [ { account: "5200", debit_minor: value }, { account: "3010", credit_minor: value } ])
          row("#{name} opening stock #{doc.business_day} #{money(value)}#{mixed ? ' (the file also took stock out: stays an Adjustment)' : ''}#{locked(doc.branch_id, doc.business_day)}", e)
        end
      end
    end

    # Sales paid on a later business day than their order's, booked before 30 Dec 2026 with the income on the day of the
    # payment: a voucher on each of the two days moves the income to the order's day through Unpaid Orders, as
    # Journal.sale_split! books such a payment now. A payment that already has a voucher on its order's day is done, so
    # a second run posts nothing. A locked day is left as it was closed, and the payment is listed.
    def late_sales!(dry_run: true)
      codes = Journal::SALE_ACCOUNTS.values
      payments = Payment.where(status: "captured").joins(:order).where("orders.business_day < payments.business_day").includes(:order).order(:business_day, :received_at).to_a
      run(dry_run) do
        payments.flat_map do |p|
          vouchers = JournalEntry.where(reversed_by_id: nil, ref_table: "payments", ref_id: p.id)
                                 .or(JournalEntry.where(reversed_by_id: nil, ref_table: "account_entries", ref_id: AccountEntry.where(ref_table: "payments", ref_id: p.id).select(:id)))
          sale_day = p.order.business_day
          next [] if vouchers.none? || vouchers.exists?(business_day: sale_day)
          net = JournalLine.joins(:gl_account).where(journal_entry_id: vouchers.select(:id), gl_accounts: { code: codes }).group("gl_accounts.code").sum("credit_minor - debit_minor").transform_values(&:to_i).reject { |_, v| v.zero? }
          total = net.values.sum
          next [] unless total.positive?
          text = "#{p.order.label} of #{sale_day}, paid #{p.business_day}, #{money(total)}"
          shut = [ sale_day, p.business_day ].find { |d| DayClose.locked?(p.branch_id, d) }
          next [ { text: "#{text}: left as it is, #{shut} is locked", lines: [] } ] if shut
          income = net.map { |code, v| { account: code, (v.positive? ? :credit_minor : :debit_minor) => v.abs } }
          back = net.map { |code, v| { account: code, (v.positive? ? :debit_minor : :credit_minor) => v.abs } }
          what = "Order #{p.order.label}: sale of #{sale_day} paid #{p.business_day}, income moved to the day of the sale"
          [ row(text, Journal.post!(business_day: sale_day, description: what, ref: p, branch_id: p.branch_id, lines: income + [ { account: Journal::UNPAID_ORDERS, debit_minor: total } ])),
            row(text, Journal.post!(business_day: p.business_day, description: what, ref: p, branch_id: p.branch_id, lines: back + [ { account: Journal::UNPAID_ORDERS, credit_minor: total } ])) ]
        end
      end
    end

    # What the rebooking voucher says; the step finds the documents it has already done by it.
    IMPORT_VOUCHER = "opening stock import: from Waste and Spoilage to Owner's Capital".freeze

    # The reason the items import gives its opening document (Stock::Import), before and after 29 Dec 2026.
    IMPORT_REASON = "Opening stock import".freeze

    # Rider float spends and adjustments recorded before they were booked (29 Dec 2026 review): the float moved and no
    # voucher was posted, so 1030 Petty Cash drifted from what the riders hold and a spend was in no profit figure. A
    # live spend gets the voucher a spend posts now, its category out of Petty Cash. A spend voided back then lowered
    # the float all the same (the void gave nothing back), so its money is short. An adjustment is Petty Cash against
    # Cash Over and Short.
    def rider_float!(dry_run: true)
      spends = Expense.where(source: "rider_float").where.not(id: JournalEntry.where(ref_table: "expenses").select(:ref_id)).includes(category: :parent).order(:created_at).to_a
      adjustments = RiderCashMovement.where(kind: "adjust").where.not(id: JournalEntry.where(ref_table: "rider_cash_movements").select(:ref_id)).includes(:rider).order(:occurred_at, :created_at).to_a
      main_branch_id = Branch.order(:created_at).first&.id
      run(dry_run) do
        spends.map { |e| rider_spend_row(e) } + adjustments.map do |m|
          branch_id = m.rider.branch_id || main_branch_id
          e = Riders::Float.post_adjustment!(m, rider: m.rider, branch_id: branch_id)
          row("#{m.rider.name} float adjustment #{m.business_day} #{money(m.amount_minor)}#{locked(branch_id, m.business_day)}", e)
        end
      end
    end

    def rider_spend_row(expense)
      moves = RiderCashMovement.where(expense_id: expense.id, kind: "spend")
      rider = moves.order(:occurred_at, :created_at).first&.rider or return nil
      where = "#{expense.business_day} #{money(expense.amount_minor)}#{locked(expense.branch_id, expense.business_day)}"
      return row("#{rider.name} float spend #{expense.label} #{where} #{expense.category.full_name}", Riders::Float.post_spend!(expense, rider: rider)) unless expense.voided?
      # Voided since this fix, the float got the money back and nothing is left to book.
      gone = -moves.sum(:amount_minor)
      return nil unless gone.positive?
      e = Journal.post!(business_day: expense.business_day, ref: expense, branch_id: expense.branch_id, description: "Float spent by #{rider.name}: #{expense.label}, voided, the money not given back",
                        lines: [ { account: Journal::OVER_SHORT, debit_minor: gone }, { account: Riders::Float::PETTY_CASH, credit_minor: gone } ])
      row("#{rider.name} float spend #{expense.label} #{where} voided, not given back", e)
    end

    # The canteen's internal methods once had a "custom" payment account under Cash at Bank (QA B4): the company's share
    # of every meal and every salary deduction sat there as money nobody had. Each day's net moves to what it stands for
    # (Journal::INTERNAL_ACCOUNTS), the account is closed with a closing entry (no journal) and archived, and the method
    # no longer points at it. An account that also holds other money, or that another method uses, is left as it is.
    def internal_methods!(dry_run: true)
      methods = PaymentMethod.where(internal: true).where.not(payment_account_id: nil).order(:code).to_a
      run(dry_run) do
        methods.flat_map do |m|
          pa = PaymentAccount.find_by(id: m.payment_account_id)
          problem = pa && foreign_money(pa)
          if problem
            [ { text: "#{m.name}: #{pa.name} left as it is (#{problem})", lines: [] } ]
          elsif pa
            reclass!(m, pa)
          else
            m.update_columns(payment_account_id: nil)
            [ { text: "#{m.name}: its account no longer exists; the method no longer points at it", lines: [] } ]
          end
        end
      end
    end

    def reclass!(method, pa)
      mirror = GlAccount.find_by(payment_account_id: pa.id)
      target = Journal.internal_account(method)
      by_day = mirror ? JournalLine.joins(:journal_entry).where(gl_account_id: mirror.id).group("journal_entries.business_day").order("journal_entries.business_day").sum("debit_minor - credit_minor") : {}
      branch_id = pa.branch_id || Branch.order(:created_at).first&.id
      rows = by_day.reject { |_, net| net.zero? }.map do |day, net|
        lines = net.positive? ? [ { account: target, debit_minor: net }, { account: mirror, credit_minor: net } ] : [ { account: mirror, debit_minor: -net }, { account: target, credit_minor: -net } ]
        e = Journal.post!(business_day: day, lines: lines, ref: pa, branch_id: branch_id, description: "#{pa.name} to #{target}: #{method.name} moves no money")
        row("#{method.name} #{day} #{money(net)} from #{mirror.code} to #{target}", e)
      end
      if pa.current_balance_minor.nonzero?
        pa.post!(kind: "closing", amount_minor: -pa.current_balance_minor, business_day: Journal.today, description: "Closed: #{method.name} moves no money", skip_journal: true)
      end
      pa.update!(active: false, archived_at: Time.current)
      method.update_columns(payment_account_id: nil)
      rows << { text: "#{method.name}: #{pa.name} closed and archived", lines: [] }
    end

    # Why an internal method's old account cannot simply be closed: it holds entries or vouchers that are not the
    # internal methods' own, or a method that moves real money still uses it.
    def foreign_money(pa)
      return "another payment method uses it" if PaymentMethod.where(payment_account_id: pa.id, internal: false).exists?
      internal = PaymentMethod.where(internal: true).select(:id)
      own = AccountEntry.where(payment_account_id: pa.id)
                        .where("(ref_table = 'payments' AND ref_id IN (:p)) OR (ref_table = 'refunds' AND ref_id IN (:r)) OR (ref_table = 'customer_payments' AND ref_id IN (:c))",
                               p: Payment.where(payment_method_id: internal).select(:id), r: Refund.where(payment_method_id: internal).select(:id), c: CustomerPayment.where(payment_method_id: internal).select(:id))
      return "it holds other entries" if AccountEntry.where(payment_account_id: pa.id).where.not(id: own.select(:id)).exists?
      mirror = GlAccount.find_by(payment_account_id: pa.id) or return nil
      # Vouchers of those entries (the old journal referenced the entry) or of the internal records themselves.
      vouchers = JournalEntry.where("(ref_table = 'account_entries' AND ref_id IN (:e)) OR (ref_table = 'payments' AND ref_id IN (:p)) OR (ref_table = 'refunds' AND ref_id IN (:r)) OR (ref_table = 'customer_payments' AND ref_id IN (:c))",
                                    e: own.select(:id), p: Payment.where(payment_method_id: internal).select(:id), r: Refund.where(payment_method_id: internal).select(:id), c: CustomerPayment.where(payment_method_id: internal).select(:id))
      "its ledger account has other vouchers" if JournalLine.where(gl_account_id: mirror.id).where.not(journal_entry_id: vouchers.select(:id)).exists?
    end

    # Runs a step in one transaction, rolled back on a dry run so the rows show exactly what would be posted.
    def run(dry_run)
      rows = []
      ActiveRecord::Base.transaction do
        rows = yield.compact
        raise ActiveRecord::Rollback if dry_run
      end
      rows
    end

    def row(text, entry)
      { text: entry ? "#{text}: #{entry.label}" : "#{text}: nothing to post", lines: entry ? entry.lines.map { |l| "#{l.gl_account.code} #{l.gl_account.name}: Dr #{money(l.debit_minor)} Cr #{money(l.credit_minor)}" } : [] }
    end

    def locked(branch_id, day) = DayClose.locked?(branch_id, day) ? " (locked day)" : ""
    def money(minor) = format("Rs %.2f", minor.to_i / 100.0)
  end
end
