require "rails_helper"

RSpec.describe "Payroll ledger totals and the employee statement's advances", type: :request do
  # Pinned to 12:00 in Karachi: from 00:00 to about 05:00 PKT the UTC date and the branch's business day differ, and
  # these examples compare the two, so they failed only when CI ran at night.
  around(:each, :midday) { |ex| travel_to(Time.utc(2026, 6, 15, 7)) { ex.run } }

  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:today) { today_for(biz) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def employee!(attrs = {})
    api_post "/api/v1/employees", { name: "Akram", phone: "+923004445566", base_salary_minor: 150_000, pay_frequency: "daily", joined_on: (today - 60).to_s }.merge(attrs), headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  it "totals every payslip in the range, splits the deductions and says when the list is cut short" do
    a = employee!(name: "Asad", pay_frequency: "monthly", base_salary_minor: 3_000_000, joined_on: "2026-01-01")
    b = employee!(name: "Bilal", pay_frequency: "monthly", base_salary_minor: 2_000_000, joined_on: "2026-01-01")
    api_post "/api/v1/payroll/runs", { month: "2026-09" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    within(biz) do
      Payslip.find_by!(employee_id: a[:id]).update_columns(base_minor: 3_000_000, earnings_minor: 100_000, deductions_minor: 50_000, absence_minor: 20_000, late_fines_minor: 10_000, advances_recovered_minor: 5_000, net_minor: 3_015_000)
      Payslip.find_by!(employee_id: b[:id]).update_columns(base_minor: 2_000_000, earnings_minor: 0, deductions_minor: 10_000, absence_minor: 0, late_fines_minor: 0, advances_recovered_minor: 0, net_minor: 1_990_000)
    end

    stub_const("Api::V1::PayrollController::LEDGER_LIMIT", 1)
    get "/api/v1/payroll/ledger", params: { from: "2026-09", to: "2026-09" }, headers: headers
    expect(json[:data].size).to eq(1)
    expect(json).to include(count: 2, limit: 1, truncated: true)
    expect(json[:totals]).to include(gross_minor: 5_100_000, component_deductions_minor: 60_000, absence_minor: 20_000, fines_minor: 10_000, advances_minor: 5_000, deductions_minor: 95_000, net_minor: 5_005_000)

    get "/api/v1/payroll/ledger", params: { employee_id: b[:id] }, headers: headers
    expect(json).to include(count: 1, truncated: false)
    expect(json[:totals]).to include(gross_minor: 2_000_000, deductions_minor: 10_000)
  end

  it "gives advances outstanding as of the statement's last day, and today's figure apart", :midday do
    emp = employee!
    api_post "/api/v1/payroll/advances", { employee_id: emp[:id], amount_minor: 50_000, reason: "Family need" }, headers: headers
    adv = json
    api_post "/api/v1/payroll/advances/#{adv[:id]}/decide", { approve: true }, headers: headers
    api_post "/api/v1/payroll/advances/#{adv[:id]}/pay", { method_code: "cash" }, headers: headers
    api_post "/api/v1/wages", { employee_id: emp[:id], from: today.to_s, advance_recovery_minor: 20_000 }, headers: headers
    expect(response).to have_http_status(:created), response.body

    get "/api/v1/employees/#{emp[:id]}/statement", params: { from: (today - 30).to_s, to: (today - 1).to_s }, headers: headers
    expect(json).to include(advances_outstanding_minor: 0, advances_outstanding_now_minor: 30_000)
    get "/api/v1/employees/#{emp[:id]}/statement", params: { from: (today - 30).to_s, to: today.to_s }, headers: headers
    expect(json).to include(advances_outstanding_minor: 30_000, advances_outstanding_now_minor: 30_000)
  end
end
