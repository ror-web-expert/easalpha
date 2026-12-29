require "rails_helper"

# 29 Dec 2026 review (payroll-screens-3): a payslip could be stored below zero (absent on all 27 working days of a
# 31-day month under Fixed divisor 26 costs 27/26 of the salary). The run's net, which is the Net payable card, the
# Pay button and the PIN prompt, subtracted it, while paying the run paid every other payslip in full: Rs 30,000 left
# the account under a button that read Rs 28,846. A payslip now stops at zero: what the month earned covers the
# salary components first, then the fines, then the absence, and the run's net is what Pay hands out.
RSpec.describe "A payslip never goes below zero", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:branch) { within(biz) { Branch.order(:created_at).first } }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def h = auth_headers(owner)

  def employee!(name, extra = {})
    api_post "/api/v1/employees", { name: name, base_salary_minor: 3_000_000, pay_frequency: "monthly", joined_on: "2026-01-01" }.merge(extra), headers: h
    expect(response).to have_http_status(:created), response.body
    json[:id]
  end

  def mark!(id, days, status)
    days.each do |d|
      api_post "/api/v1/attendance/mark", { employee_id: id, business_day: d.to_s, status: status }, headers: h
      expect(response).to have_http_status(:ok), response.body
    end
  end

  let(:october) { Date.new(2026, 10, 1)..Date.new(2026, 10, 31) }

  it "caps the absence at what the month earned, and pays out exactly the run's net" do
    travel_to Time.zone.parse("2026-11-01 12:00 +0500") do
      api_patch "/api/v1/payroll/settings", { salary_method: "fixed_divisor", fixed_divisor: 26 }, headers: h
      full = employee!("Full")
      gone = employee!("Gone")
      mark!(full, october, "present")
      mark!(gone, october.reject(&:sunday?), "absent") # 27 working days, none worked

      api_post "/api/v1/payroll/runs", { month: "2026-10" }, headers: h
      expect(response).to have_http_status(:created), response.body
      run = json
      slip = run[:payslips].find { |p| p[:employee_id] == gone }
      expect(slip).to include(base_minor: 3_000_000, days_absent: 27, absence_minor: 3_000_000, net_minor: 0)
      expect(slip[:detail]).to include(absence_days: 27.0, uncapped: { absence_minor: 3_115_385 }) # 30,000 / 26 x 27
      expect(run).to include(gross_minor: 6_000_000, deductions_minor: 3_000_000, net_minor: 3_000_000)

      api_post "/api/v1/payroll/runs/#{run[:id]}/pay", { method_code: "cash" }, headers: h
      expect(response).to have_http_status(:ok), response.body
      expect(json).to include(status: "paid", net_minor: 3_000_000)
      within(biz) do
        expect(Expense.where(source: "payroll_sync").sum(:amount_minor)).to eq(3_000_000)
        expect(Payslip.where("net_minor < 0")).to be_empty
      end
      get "/api/v1/employees/#{gone}/statement?from=2026-10-01&to=2026-11-30", headers: h
      expect(response).to have_http_status(:ok), response.body
      expect(json[:entries].map { |e| [ e[:kind], e[:credit_minor], e[:debit_minor] ] }).to eq([ [ "salary", 0, 0 ], [ "salary_paid", 0, 0 ] ])
      expect(json[:closing_balance_minor]).to eq(0)
    end
  end

  it "takes the salary components first, then the fines, and never more than was earned" do
    travel_to Time.zone.parse("2026-11-01 12:00 +0500") do
      api_post "/api/v1/employees/components", { name: "EOBI", kind: "deduction", default_amount_minor: 50_000 }, headers: h
      eobi = json[:id]
      api_put "/api/v1/employees/rules", { rules_enabled: true, shift_start: "10:00", shift_end: "22:00", late_after_minutes: 15, late_penalty: "fine_only", late_fine_minor: 80_000, working_days: [ 1, 2, 3, 4, 5, 6 ] }, headers: h
      expect(response).to have_http_status(:ok), response.body
      # Joined on the last day of the month on Rs 31,000: one day's pay, Rs 1,000, against Rs 500 of EOBI and a Rs 800 late fine.
      id = employee!("LastDay", base_salary_minor: 3_100_000, joined_on: "2026-10-31", components: [ { salary_component_id: eobi } ])
      within(biz) { Attendance.create!(employee_id: id, business_day: Date.new(2026, 10, 31), status: "late", late_minutes: 30, source: "manual", marked_by_membership_id: owner.id) }

      api_post "/api/v1/payroll/runs", { month: "2026-10" }, headers: h
      expect(response).to have_http_status(:created), response.body
      slip = json[:payslips].first
      expect(slip).to include(base_minor: 100_000, deductions_minor: 50_000, late_fines_minor: 50_000, absence_minor: 0, net_minor: 0)
      expect(slip[:detail][:uncapped]).to eq(late_fines_minor: 80_000)
      expect(json).to include(net_minor: 0)
    end
  end

  it "cuts a salary component that is more than the month earned, and keeps what was asked on the line" do
    travel_to Time.zone.parse("2026-11-01 12:00 +0500") do
      api_post "/api/v1/employees/components", { name: "Loan", kind: "deduction", default_amount_minor: 150_000 }, headers: h
      loan = json[:id]
      employee!("LastDay", base_salary_minor: 3_100_000, joined_on: "2026-10-31", components: [ { salary_component_id: loan } ])
      api_post "/api/v1/payroll/runs", { month: "2026-10" }, headers: h
      expect(response).to have_http_status(:created), response.body
      slip = json[:payslips].first
      expect(slip).to include(base_minor: 100_000, deductions_minor: 100_000, net_minor: 0)
      expect(slip[:detail][:components]).to eq([ { name: "Loan", kind: "deduction", amount_minor: 100_000, full_amount_minor: 150_000 } ])
    end
  end

  # A run generated before this fix may hold a payslip below zero. Paying it hands over the positive payslips only,
  # so the paid run's net says that figure and not the sum that subtracted the negative one.
  it "counts a payslip an older run left below zero as nothing when the run's totals are taken again" do
    travel_to Time.zone.parse("2026-11-01 12:00 +0500") do
      full = employee!("Full")
      short = employee!("Short")
      mark!(full, october, "present")
      mark!(short, october, "present")
      api_post "/api/v1/payroll/runs", { month: "2026-10" }, headers: h
      run = json
      within(biz) do
        Payslip.find_by!(employee_id: short).update_columns(absence_minor: 3_115_385, net_minor: -115_385)
        PayrollRun.find(run[:id]).update_columns(net_minor: 2_884_615)
      end
      api_post "/api/v1/payroll/runs/#{run[:id]}/pay", { method_code: "cash" }, headers: h
      expect(response).to have_http_status(:ok), response.body
      expect(json).to include(status: "paid", net_minor: 3_000_000)
      expect(within(biz) { Expense.where(source: "payroll_sync").sum(:amount_minor) }).to eq(3_000_000)
    end
  end
end
