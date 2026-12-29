require "rails_helper"

# 29 Dec 2026 review (payroll-server-1): the Expenses screen voided the expense of a salary advance or of a paid
# payslip like any other. The cash came back, but the advance stayed outstanding (the next payslip recovered money
# that was never given) and the payslip stayed paid (the run could be neither paid again nor cancelled).
RSpec.describe "Voiding salary money on the Expenses screen", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  NOVEMBER = (Date.new(2026, 11, 1)..Date.new(2026, 11, 30)).freeze

  def cash = within(biz) { PaymentAccount.find_by!(kind: "cash").reload.current_balance_minor }

  def employee!(name, extra = {})
    api_post "/api/v1/employees", { name: name, base_salary_minor: 3_000_000, pay_frequency: "monthly", joined_on: "2026-01-01" }.merge(extra), headers: headers
    expect(response).to have_http_status(:created), response.body
    json[:id]
  end

  def present_all_november!(id)
    within(biz) { NOVEMBER.each { |d| Attendance.create!(employee_id: id, business_day: d, status: "present", source: "manual", marked_by_membership_id: owner.id) } }
  end

  def paid_advance!(id, amount, installment: nil)
    api_post "/api/v1/payroll/advances", { employee_id: id, amount_minor: amount, reason: "Medical", installment_minor: installment }, headers: headers
    expect(response).to have_http_status(:created), response.body
    adv = json[:id]
    api_post "/api/v1/payroll/advances/#{adv}/decide", { approve: true }, headers: headers
    api_post "/api/v1/payroll/advances/#{adv}/pay", { method_code: "cash" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    json
  end

  def generate!(month)
    api_post "/api/v1/payroll/runs", { month: month }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def advance(id) = within(biz) { Advance.find(id) }

  it "cancels the advance with its expense, so no payslip recovers money that was never given" do
    travel_to Time.zone.parse("2026-12-05 12:00 +0500") do
      asif = employee!("Asif")
      present_all_november!(asif)
      adv = paid_advance!(asif, 1_000_000)
      expect(cash).to eq(-1_000_000)

      api_post "/api/v1/expenses/#{adv[:expense_id]}/void", { reason: "Paid to the wrong person" }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      expect(json[:voided_at]).to be_present
      expect(cash).to eq(0)

      a = advance(adv[:id])
      expect(a.status).to eq("rejected")
      expect(a.outstanding_minor).to eq(0)
      expect(a.paid_at).to be_nil
      expect(a.reason).to include("Medical", "Paid to the wrong person")

      slip = generate!("2026-11")[:payslips].first
      expect(slip).to include(advances_recovered_minor: 0, net_minor: 3_000_000)
      get "/api/v1/employees/#{asif}/statement?from=2026-11-01&to=2026-12-31", headers: headers
      expect(json[:advances_outstanding_minor]).to eq(0)
      expect(json.dig(:totals, :advances_minor)).to eq(0)
      get "/api/v1/payroll/overview", headers: headers
      expect(json).to include(outstanding_advances: 0, outstanding_advances_minor: 0)
    end
  end

  it "refuses once pay has recovered part of the advance, and leaves the expense and the advance alone" do
    travel_to Time.zone.parse("2026-12-05 12:00 +0500") do
      asif = employee!("Asif")
      present_all_november!(asif)
      adv = paid_advance!(asif, 1_000_000, installment: 400_000)
      run = generate!("2026-11")
      api_post "/api/v1/payroll/runs/#{run[:id]}/pay", { method_code: "cash" }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      expect(advance(adv[:id]).outstanding_minor).to eq(600_000)
      before = cash

      api_post "/api/v1/expenses/#{adv[:expense_id]}/void", { reason: "Paid twice" }, headers: headers
      expect(response).to have_http_status(:conflict), response.body
      expect(json[:error][:code]).to eq("expense.advance")
      expect(json[:error][:message]).to include("ADV-", "Asif", "recovered")
      expect(within(biz) { Expense.find(adv[:expense_id]).voided? }).to be(false)
      expect(cash).to eq(before)
      expect(advance(adv[:id])).to have_attributes(status: "paid", outstanding_minor: 600_000)
    end
  end

  it "refuses while a wage has recovered part of the advance, and voids once that wage is voided" do
    today = today_for(biz)
    rafiq = employee!("Rafiq", base_salary_minor: 150_000, pay_frequency: "daily", joined_on: (today - 60).to_s)
    adv = paid_advance!(rafiq, 100_000)
    api_post "/api/v1/wages", { employee_id: rafiq, from: today.to_s, advance_recovery_minor: 30_000 }, headers: headers
    expect(response).to have_http_status(:created), response.body
    wage = json

    api_post "/api/v1/expenses/#{adv[:expense_id]}/void", { reason: "Paid twice" }, headers: headers
    expect(response).to have_http_status(:conflict), response.body
    expect(json[:error][:message]).to include("Rs 300", "Pay Wages")
    expect(advance(adv[:id])).to have_attributes(status: "paid", outstanding_minor: 70_000)

    api_post "/api/v1/wages/#{wage[:id]}/void", { reason: "Paid twice" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    api_post "/api/v1/expenses/#{adv[:expense_id]}/void", { reason: "Paid twice" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(cash).to eq(0)
    expect(advance(adv[:id])).to have_attributes(status: "rejected", outstanding_minor: 0)
    # A later wage finds nothing to recover.
    get "/api/v1/wages/preview", params: { employee_id: rafiq, from: today.to_s }, headers: headers
    expect(json[:advances_outstanding_minor]).to eq(0)
  end

  it "refuses while a payroll run that is not paid yet holds part of the advance, and voids once that run is cancelled" do
    travel_to Time.zone.parse("2026-12-05 12:00 +0500") do
      asif = employee!("Asif")
      present_all_november!(asif)
      adv = paid_advance!(asif, 1_000_000)
      run = generate!("2026-11")
      expect(run[:payslips].first[:advances_recovered_minor]).to eq(1_000_000)

      api_post "/api/v1/expenses/#{adv[:expense_id]}/void", { reason: "Paid twice" }, headers: headers
      expect(response).to have_http_status(:conflict), response.body
      expect(json[:error][:code]).to eq("expense.advance")
      expect(json[:error][:message]).to include(run[:label], "Cancel")
      expect(cash).to eq(-1_000_000)
      expect(advance(adv[:id])).to have_attributes(status: "paid", outstanding_minor: 1_000_000)

      api_post "/api/v1/payroll/runs/#{run[:id]}/cancel", {}, headers: headers
      expect(response).to have_http_status(:ok), response.body
      api_post "/api/v1/expenses/#{adv[:expense_id]}/void", { reason: "Paid twice" }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      expect(cash).to eq(0)
      expect(advance(adv[:id])).to have_attributes(status: "rejected", outstanding_minor: 0)
      expect(generate!("2026-11")[:payslips].first).to include(advances_recovered_minor: 0, net_minor: 3_000_000)
    end
  end

  it "refuses the salary expense of a paid payslip: the payroll would stay paid with the cash back" do
    travel_to Time.zone.parse("2026-12-05 12:00 +0500") do
      bina = employee!("Bina")
      present_all_november!(bina)
      run = generate!("2026-11")
      api_post "/api/v1/payroll/runs/#{run[:id]}/pay", { method_code: "cash" }, headers: headers
      expect(response).to have_http_status(:ok), response.body
      expect(cash).to eq(-3_000_000)
      get "/api/v1/payroll/runs/#{run[:id]}", headers: headers
      expense = json[:payslips].first[:expense_id]

      api_post "/api/v1/expenses/#{expense}/void", { reason: "Paid from the wrong account" }, headers: headers
      expect(response).to have_http_status(:conflict), response.body
      expect(json[:error][:code]).to eq("expense.salary")
      expect(json[:error][:message]).to include("Bina", run[:label])
      expect(within(biz) { Expense.find(expense).voided? }).to be(false)
      expect(cash).to eq(-3_000_000)
    end
  end

  # 29 Dec 2026 check: the void cancels the advance, so it needs the payroll permission as well as the expense one.
  # A Manager (expenses, no payroll) voided the expense of a Rs 10,000 advance and the employee's debt was gone.
  it "refuses a member who manages expenses but not payroll, and leaves the advance owed" do
    travel_to Time.zone.parse("2026-12-05 12:00 +0500") do
      asif = employee!("Asif")
      adv = paid_advance!(asif, 1_000_000)
      manager = add_member!(biz, "manager", pin: "4321")
      expect(within(biz) { manager.can?("expenses.manage") }).to be(true)
      expect(within(biz) { manager.can?("payroll.manage") }).to be(false)

      api_post "/api/v1/expenses/#{adv[:expense_id]}/void", { reason: "Not needed" }, headers: auth_headers(manager)
      expect(response).to have_http_status(:forbidden), response.body
      expect(json.dig(:error, :code)).to eq("expense.advance")
      expect(json.dig(:error, :message)).to include("Asif")
      expect(cash).to eq(-1_000_000)
      a = advance(adv[:id])
      expect(a.status).to eq("paid")
      expect(a.outstanding_minor).to eq(1_000_000)
    end
  end

  it "still voids an ordinary expense" do
    category = within(biz) { ExpenseCategory.create!(name: "Gas") }
    api_post "/api/v1/expenses", { category_id: category.id, amount_minor: 50_000, method_code: "cash" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/expenses/#{json[:id]}/void", { reason: "Entered twice" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(cash).to eq(0)
  end
end
