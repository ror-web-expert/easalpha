require "rails_helper"

# 29 Dec 2026 review (payroll-screens-9): the Payroll ledger posted an advance recovered from pay as a credit
# ("Advance repaid") with no debit for the amount held back from the pay, so its Credits total stood above its
# Debits by every recovery and disagreed with the Employee Statement, which closed at zero. The amount held back is
# now a debit of its own, for a salary and for a wage.
RSpec.describe "Payroll ledger: an advance recovered from pay", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def h = auth_headers(owner)

  def employee!(attrs)
    api_post "/api/v1/employees", { joined_on: "2026-01-01" }.merge(attrs), headers: h
    expect(response).to have_http_status(:created), response.body
    json[:id]
  end

  def advance!(id, amount)
    api_post "/api/v1/payroll/advances", { employee_id: id, amount_minor: amount, reason: "Medical" }, headers: h
    expect(response).to have_http_status(:created), response.body
    adv = json[:id]
    api_post "/api/v1/payroll/advances/#{adv}/decide", { approve: true }, headers: h
    api_post "/api/v1/payroll/advances/#{adv}/pay", { method_code: "cash" }, headers: h
    expect(response).to have_http_status(:ok), response.body
  end

  def ledger(from, to, **params)
    get "/api/v1/payroll/ledger_entries", params: { from: from, to: to }.merge(params), headers: h
    expect(response).to have_http_status(:ok), response.body
    json
  end

  it "balances debits and credits for a salary that recovered an advance, as the statement does" do
    id = nil
    travel_to(Time.zone.parse("2026-10-10 12:00 +0500")) do
      id = employee!(name: "Sana", base_salary_minor: 5_000_000, pay_frequency: "monthly")
      advance!(id, 1_000_000)
      within(biz) { (Date.new(2026, 10, 1)..Date.new(2026, 10, 31)).each { |d| Attendance.create!(employee_id: id, business_day: d, status: "present", source: "manual") } }
    end
    travel_to(Time.zone.parse("2026-11-02 12:00 +0500")) do
      api_post "/api/v1/payroll/runs", { month: "2026-10" }, headers: h
      expect(response).to have_http_status(:created), response.body
      expect(json[:payslips].first).to include(advances_recovered_minor: 1_000_000, net_minor: 4_000_000)
      api_post "/api/v1/payroll/runs/#{json[:id]}/pay", { method_code: "cash" }, headers: h
      expect(response).to have_http_status(:ok), response.body

      l = ledger("2026-10-01", "2026-11-30")
      lines = l[:data].map { |r| [ r[:type], r[:note], r[:debit_minor], r[:credit_minor] ] }
      expect(lines).to contain_exactly(
        [ "advance_given", "Advance ADV-1: Medical", 1_000_000, 0 ],
        [ "salary_earned", "Salary October 2026 (PAY-2026-10)", 0, 5_000_000 ],
        [ "salary_paid", "Salary paid (PAY-2026-10)", 4_000_000, 0 ],
        [ "payslip_deduction", "Advance recovery deducted from PAY-2026-10", 1_000_000, 0 ],
        [ "advance_repaid", "Advance recovered from PAY-2026-10", 0, 1_000_000 ]
      )
      expect(l[:data].map { |r| r[:id] }.uniq.size).to eq(5) # the page keys its rows on the id
      expect(l[:totals]).to include(debit_minor: 6_000_000, credit_minor: 6_000_000, advances_given_minor: 1_000_000, advances_repaid_minor: 1_000_000, salary_paid_minor: 4_000_000)
      expect(l[:advance_balance_minor]).to eq(0)

      get "/api/v1/employees/#{id}/statement?from=2026-10-01&to=2026-11-30", headers: h
      expect(json).to include(closing_balance_minor: 0, advances_outstanding_minor: 0)
      # The Payslip Deduction filter lists the amount held back too.
      expect(ledger("2026-10-01", "2026-11-30", type: "payslip_deduction")[:totals]).to include(debit_minor: 1_000_000, credit_minor: 0)
    end
  end

  it "does the same for a wage that recovered an advance" do
    travel_to(Time.zone.parse("2026-10-10 12:00 +0500")) do
      id = employee!(name: "Akram", base_salary_minor: 150_000, pay_frequency: "daily")
      advance!(id, 50_000)
      api_post "/api/v1/wages", { employee_id: id, from: "2026-10-10", advance_recovery_minor: 20_000 }, headers: h
      expect(response).to have_http_status(:created), response.body
      label = json[:label]

      l = ledger("2026-10-01", "2026-10-31")
      lines = l[:data].map { |r| [ r[:type], r[:note], r[:debit_minor], r[:credit_minor] ] }
      expect(lines).to include([ "payslip_deduction", "Advance recovery deducted from #{label}", 20_000, 0 ], [ "advance_repaid", "Advance recovered from #{label}", 0, 20_000 ],
                               [ "salary_paid", "Wage paid (#{label})", 130_000, 0 ])
      expect(l[:data].map { |r| r[:id] }.uniq.size).to eq(l[:data].size)
      # Advance 500 out, wage 1,500 earned, 1,300 paid, 200 held back and put against the advance: 300 of it is still owed.
      expect(l[:totals]).to include(debit_minor: 200_000, credit_minor: 170_000, advances_repaid_minor: 20_000, salary_paid_minor: 130_000)
      expect(l[:advance_balance_minor]).to eq(30_000)
    end
  end
end
