module Payroll
  # ARFAPOS Payroll Ledger (24 Dec 2026): one line per movement on every employee's account for a range of days,
  # typed the way the spec filters them. Credits are what the business owes the employee (a salary or wage earned,
  # an advance repaid); debits are what it gave or held back (salary paid, advance given, absence, fines, payslip
  # deductions). The cards are the period's advances given and repaid, the salary paid, and the advance balance every
  # employee still owes today. Payroll volumes are small, so the range is listed whole (capped) with its totals.
  # An advance recovered from pay is two lines: the amount held back from the pay (a debit) and the advance it repaid
  # (a credit). 29 Dec 2026 review: only the credit was posted, so Credits stood above Debits by every recovery and
  # the ledger disagreed with the Employee Statement.
  module LedgerEntries
    module_function

    LIMIT = 2000
    TYPES = %w[wage_earned salary_paid unpaid_absence late_fine payslip_deduction advance_given advance_repaid advance_reversed adjustment_credit adjustment_debit salary_earned].freeze

    def build(from:, to:, employee_id: nil, type: nil)
      rows = []
      # Dates follow the employee's branch business day (the main branch's for an employee with none), as the statement does.
      main = Branch.order(is_main: :desc, created_at: :asc).first
      day_of = ->(branch, t) { (branch || main) ? (branch || main).business_day_for(t) : t.to_date }
      slips = Payslip.joins(:payroll_run).includes(:payroll_run, employee: :branch).where.not(payroll_runs: { status: "cancelled" })
      slips = slips.where(employee_id: employee_id) if employee_id.present?
      slips.where(payroll_runs: { month: (from - 1.month)..to }).or(slips.where(paid_at: (from - 1).beginning_of_day..(to + 1).end_of_day)).find_each do |p|
        run = p.payroll_run
        earned_on = run.month.end_of_month
        if earned_on.between?(from, to)
          rows << line(p, earned_on, run.created_at, "salary_earned", "Salary #{run.month.strftime('%B %Y')} (#{run.label})", credit: p.base_minor + p.earnings_minor)
          rows << line(p, earned_on, run.created_at, "unpaid_absence", "#{p.days_absent} absent day#{'s' unless p.days_absent == 1} (#{run.label})", debit: p.absence_minor) if p.absence_minor.positive?
          rows << line(p, earned_on, run.created_at, "late_fine", "Late fines (#{run.label})", debit: p.late_fines_minor) if p.late_fines_minor.positive?
          rows << line(p, earned_on, run.created_at, "payslip_deduction", "Salary components deducted (#{run.label})", debit: p.deductions_minor) if p.deductions_minor.positive?
        end
        next unless p.paid_at
        paid_on = day_of.call(p.employee.branch, p.paid_at)
        next unless paid_on.between?(from, to)
        rows << line(p, paid_on, p.paid_at, "salary_paid", "Salary paid (#{run.label})", debit: p.net_minor)
        next unless p.advances_recovered_minor.positive?
        rows << line(p, paid_on, p.paid_at, "payslip_deduction", "Advance recovery deducted from #{run.label}", debit: p.advances_recovered_minor, key: "advance_deducted")
        rows << line(p, paid_on, p.paid_at, "advance_repaid", "Advance recovered from #{run.label}", credit: p.advances_recovered_minor)
      end
      wages = WagePayment.includes(employee: :branch).where(status: "paid")
      wages = wages.where(employee_id: employee_id) if employee_id.present?
      wages.where(period_to: from..to).or(wages.where(paid_at: (from - 1).beginning_of_day..(to + 1).end_of_day)).find_each do |w|
        paid_on = day_of.call(w.employee.branch, w.paid_at || w.created_at)
        earned_on = [ w.period_to, paid_on ].min
        period = w.period_from == w.period_to ? w.period_from.strftime("%-d %b") : "#{w.period_from.strftime('%-d %b')} to #{w.period_to.strftime('%-d %b')}"
        if earned_on.between?(from, to)
          rows << line(w, earned_on, w.paid_at || w.created_at, "wage_earned", "Wage #{period} (#{w.label})", credit: w.gross_minor + w.bonus_minor)
          rows << line(w, earned_on, w.paid_at || w.created_at, "payslip_deduction", "Wage deductions (#{w.label})", debit: w.deductions_minor) if w.deductions_minor.positive?
        end
        next unless paid_on.between?(from, to)
        rows << line(w, paid_on, (w.paid_at || w.created_at) + 1, "salary_paid", "Wage paid (#{w.label})", debit: w.net_minor)
        next unless w.advance_recovered_minor.positive?
        rows << line(w, paid_on, (w.paid_at || w.created_at) + 1, "payslip_deduction", "Advance recovery deducted from #{w.label}", debit: w.advance_recovered_minor, key: "advance_deducted")
        rows << line(w, paid_on, (w.paid_at || w.created_at) + 1, "advance_repaid", "Advance recovered from #{w.label}", credit: w.advance_recovered_minor)
      end
      advances = Advance.includes(employee: :branch).where(status: %w[paid repaid]).where.not(paid_at: nil)
      advances = advances.where(employee_id: employee_id) if employee_id.present?
      advances.where(paid_at: (from - 1).beginning_of_day..(to + 1).end_of_day).find_each do |a|
        on = day_of.call(a.employee.branch, a.paid_at)
        rows << line(a, on, a.paid_at, "advance_given", "Advance #{a.label}#{a.reason.present? ? ": #{a.reason}" : ''}", debit: a.amount_minor) if on.between?(from, to)
      end
      rows = rows.select { |r| r[:type] == type } if type.present?
      rows.sort_by! { |r| [ r[:business_day], r[:at] ] }
      rows.reverse!
      totals = { debit_minor: rows.sum { |r| r[:debit_minor] }, credit_minor: rows.sum { |r| r[:credit_minor] },
                 advances_given_minor: rows.select { |r| r[:type] == "advance_given" }.sum { |r| r[:debit_minor] },
                 advances_repaid_minor: rows.select { |r| r[:type] == "advance_repaid" }.sum { |r| r[:credit_minor] },
                 salary_paid_minor: rows.select { |r| r[:type] == "salary_paid" }.sum { |r| r[:debit_minor] } }
      outstanding = Advance.where(status: "paid")
      outstanding = outstanding.where(employee_id: employee_id) if employee_id.present?
      { from: from, to: to, count: rows.size, truncated: rows.size > LIMIT, data: rows.first(LIMIT), totals: totals, advance_balance_minor: outstanding.sum(:outstanding_minor), types: TYPES }
    end

    # key: what tells two lines of one type on one record apart (the page keys its rows on the id).
    def line(record, day, at, type, note, debit: 0, credit: 0, key: type)
      { id: "#{record.class.table_name}-#{record.id}-#{key}", employee_id: record.employee_id, employee_name: record.employee.name, business_day: day, at: at, type: type, note: note,
        ref: record.respond_to?(:label) ? record.label : nil, debit_minor: debit, credit_minor: credit }
    end
  end
end
