module Payroll
  # One employee's account with the business: what they earned (monthly salary after deductions, wages with bonuses),
  # what they were paid, and advances given. Balance above zero is still owed to the employee; below zero is advance
  # money the employee owes. Recovering an advance from pay shows in the pay line, so it is not counted twice.
  module Statement
    module_function

    def build(employee, from:, to:)
      all = entries(employee)
      before = all.select { |e| e[:date] < from }
      inside = all.select { |e| e[:date] >= from && e[:date] <= to }
      opening = before.sum { |e| e[:credit_minor] - e[:debit_minor] }
      balance = opening
      inside.each { |e| balance += e[:credit_minor] - e[:debit_minor]; e[:balance_minor] = balance }
      { employee: { id: employee.id, name: employee.name, phone: employee.phone, designation: employee.designation, pay_frequency: employee.pay_frequency, rate_minor: employee.base_salary_minor },
        from: from, to: to, brought_forward_minor: opening, closing_balance_minor: balance, entries: inside,
        totals: { earned_minor: inside.select { |e| e[:kind].in?(%w[salary wage]) }.sum { |e| e[:credit_minor] },
                  paid_minor: inside.select { |e| e[:kind].in?(%w[salary_paid wage_paid]) }.sum { |e| e[:debit_minor] },
                  advances_minor: inside.select { |e| e[:kind] == "advance" }.sum { |e| e[:debit_minor] },
                  recovered_minor: inside.sum { |e| e[:recovered_minor].to_i } },
        advances_outstanding_minor: outstanding_on(all, to), advances_outstanding_now_minor: Advance.where(employee_id: employee.id, status: "paid").sum(:outstanding_minor) }
    end

    # Advances still owed at the end of `to`: given on or before it, less what pay recovered on or before it. It sat
    # beside "Balance on <to>" as today's figure, so a past month's statement mixed two dates.
    def outstanding_on(entries, to)
      upto = entries.select { |e| e[:date] <= to }
      [ upto.select { |e| e[:kind] == "advance" }.sum { |e| e[:debit_minor] } - upto.sum { |e| e[:recovered_minor].to_i }, 0 ].max
    end

    def entries(employee)
      rows = []
      branch = employee.branch
      # Dates follow the branch business day, so a wage paid after midnight lands on the day it belongs to.
      day_of = ->(t) { branch ? branch.business_day_for(t) : t.to_date }
      Payslip.includes(:payroll_run).where(employee_id: employee.id).where.not(payroll_runs: { status: "cancelled" }).references(:payroll_runs).each do |p|
        run = p.payroll_run
        earned = p.base_minor + p.earnings_minor - p.deductions_minor - p.absence_minor - p.late_fines_minor
        rows << { date: run.month.end_of_month, at: run.created_at, kind: "salary", label: "Salary #{run.month.strftime('%B %Y')}", ref: run.label, credit_minor: earned, debit_minor: 0,
                  detail: "Gross #{rs(p.base_minor + p.earnings_minor)}, deductions #{rs(p.deductions_minor + p.absence_minor + p.late_fines_minor)}" }
        next unless p.paid_at
        rows << { date: day_of.call(p.paid_at), at: p.paid_at, kind: "salary_paid", label: "Salary paid", ref: run.label, credit_minor: 0, debit_minor: p.net_minor, recovered_minor: p.advances_recovered_minor,
                  detail: p.advances_recovered_minor.positive? ? "Advance recovered #{rs(p.advances_recovered_minor)}" : nil }
      end
      WagePayment.where(employee_id: employee.id, status: "paid").each do |w|
        period = w.period_from == w.period_to ? w.period_from.strftime("%-d %b") : "#{w.period_from.strftime('%-d %b')} to #{w.period_to.strftime('%-d %b')}"
        paid_on = day_of.call(w.paid_at || w.created_at)
        # A week paid before it ends is earned and paid on the same day, so a month-end statement never shows the pay without the wage.
        rows << { date: [ w.period_to, paid_on ].min, at: w.paid_at || w.created_at, kind: "wage", label: "Wage #{period}", ref: w.label, credit_minor: w.gross_minor + w.bonus_minor - w.deductions_minor, debit_minor: 0,
                  detail: [ days(w.days_worked), (w.bonus_minor.positive? ? "bonus #{rs(w.bonus_minor)}" : nil), (w.deductions_minor.positive? ? "deductions #{rs(w.deductions_minor)}" : nil) ].compact.join(", ") }
        rows << { date: paid_on, at: (w.paid_at || w.created_at) + 1, kind: "wage_paid", label: "Wage paid", ref: w.label, credit_minor: 0, debit_minor: w.net_minor,
                  recovered_minor: w.advance_recovered_minor, detail: w.advance_recovered_minor.positive? ? "Advance recovered #{rs(w.advance_recovered_minor)}" : nil }
      end
      Advance.where(employee_id: employee.id, status: %w[paid repaid]).where.not(paid_at: nil).each do |a|
        rows << { date: day_of.call(a.paid_at), at: a.paid_at, kind: "advance", label: "Advance #{a.label}", ref: a.label, credit_minor: 0, debit_minor: a.amount_minor, detail: a.reason }
      end
      rows.sort_by { |e| [ e[:date], e[:at] ] }
    end

    def rs(minor) = "Rs #{Customers::Notify.rupees(minor)}"

    # 1 day, 0.5 day, 6 days
    def days(d)
      n = d.to_d
      n = n.to_i if n.frac.zero?
      "#{n} #{n == 1 || (n.is_a?(BigDecimal) && n < 1) ? 'day' : 'days'}"
    end
  end
end
