require "rails_helper"

# 29 Dec 2026 review (payroll-screens-1, payroll-server-6): Payroll Settings writes the Salary Calculation Method and
# "Require fingerprint to close shift" on the business's Defaults rule only, and the Employee Rules form sends
# neither. An employee with their own rules row was priced with that row's divisor, always calendar days, under a
# run whose snapshot said Fixed divisor 26, and a cashier with their own rules closed a shift without the
# fingerprint check-in everyone else needed. Both settings are now read from the Defaults row for every employee.
RSpec.describe "Business-wide payroll settings and an employee's own rules", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  # What the Employee Rules form sends (rulesPayload in payroll-helpers.ts): no absent_rule, no fixed_divisor and no
  # require_fingerprint_to_close_shift.
  def web_rules(extra = {})
    { rules_enabled: true, shift_start: "10:00", shift_end: "22:00", late_after_minutes: nil, half_day_after_minutes: nil, absent_after_minutes: nil, overtime_enabled: false, overtime_rate_minor_per_hour: 0,
      working_days: [ 1, 2, 3, 4, 5, 6 ], no_scan_counts_absent: true, free_lates: 0, free_half_days: 0, free_absents: 0, late_penalty: "fine_only", half_day_penalty: "lose_day", absent_penalty: "lose_day",
      late_fine_minor: 0, half_day_fine_minor: 0, absent_fine_minor: 0, fine_cap_minor: nil, checkout_gap_minutes: 5 }.merge(extra)
  end

  def employee!(name, extra = {})
    api_post "/api/v1/employees", { name: name, base_salary_minor: 2_600_000, pay_frequency: "monthly", joined_on: "2026-01-01" }.merge(extra), headers: headers
    expect(response).to have_http_status(:created), response.body
    json[:id]
  end

  it "prices an employee who has their own rules with the business's Fixed Divisor" do
    api_patch "/api/v1/payroll/settings", { salary_method: "fixed_divisor", fixed_divisor: 26 }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    plain = employee!("Plain")
    own = employee!("OwnRules")
    api_put "/api/v1/employees/rules", web_rules(employee_id: own, shift_start: "09:00"), headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json).to include(absent_rule: "calendar_days") # the row's own column, which no screen sets
    within(biz) do
      [ plain, own ].each do |id|
        (Date.new(2026, 11, 1)..Date.new(2026, 11, 30)).each { |d| Attendance.create!(employee_id: id, business_day: d, status: [ 5, 6 ].include?(d.day) ? "absent" : "present", source: "manual", marked_by_membership_id: owner.id) }
      end
    end
    travel_to Time.zone.parse("2026-12-02 12:00 +0500") do
      api_post "/api/v1/payroll/runs", { month: "2026-11" }, headers: auth_headers(owner)
      expect(response).to have_http_status(:created), response.body
      expect(json[:settings_snapshot]).to include(salary_method: "fixed_26", fixed_divisor: 26)
      json[:payslips].each do |p|
        expect(p).to include(absence_minor: 200_000, net_minor: 2_400_000), p[:employee_name] # 26,000 / 26 x 2
        expect(p[:detail]).to include(absent_rule: "fixed_26", divisor: 26, daily_rate_minor: 100_000)
      end
      # The employee's own rules still apply to what they do govern: the shift.
      expect(json[:payslips].find { |p| p[:employee_id] == own }[:detail][:rule]).to include(shift_start: "09:00")
    end
  end

  it "asks a cashier with their own rules for the fingerprint check-in when Payroll Settings require it" do
    api_patch "/api/v1/payroll/settings", { require_fingerprint_to_close_shift: true }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    cashier = add_member!(biz, "cashier", pin: "1357")
    emp = employee!("Till Cashier", membership_id: cashier.id)
    api_put "/api/v1/employees/rules", web_rules(employee_id: emp, shift_start: "09:00"), headers: headers
    expect(json).to include(require_fingerprint_to_close_shift: false)
    pos = auth_headers(cashier, app: "pos")
    api_post "/api/v1/shifts", { opening_cash_minor: 100_000 }, headers: pos
    expect(response).to have_http_status(:created), response.body
    shift = json[:id]
    api_post "/api/v1/shifts/#{shift}/close", { counted_cash_minor: 100_000 }, headers: pos
    expect(response).to have_http_status(:forbidden), response.body
    expect(json[:error][:code]).to eq("shift.fingerprint_required")
    api_post "/api/v1/attendance/check_in", { employee_id: emp, source: "fingerprint" }, headers: headers
    api_post "/api/v1/shifts/#{shift}/close", { counted_cash_minor: 100_000 }, headers: pos
    expect(response).to have_http_status(:ok), response.body
  end

  it "does not ask when neither Payroll Settings nor the employee's own row require it" do
    cashier = add_member!(biz, "cashier", pin: "1357")
    emp = employee!("Till Cashier", membership_id: cashier.id)
    api_put "/api/v1/employees/rules", web_rules(employee_id: emp), headers: headers
    pos = auth_headers(cashier, app: "pos")
    api_post "/api/v1/shifts", { opening_cash_minor: 100_000 }, headers: pos
    api_post "/api/v1/shifts/#{json[:id]}/close", { counted_cash_minor: 100_000 }, headers: pos
    expect(response).to have_http_status(:ok), response.body
  end

  # The till closes a shift offline too and replays it through Sync::Push, which has its own copy of the rule.
  it "holds the same rule for a shift closed offline and replayed" do
    api_patch "/api/v1/payroll/settings", { require_fingerprint_to_close_shift: true }, headers: headers
    cashier = add_member!(biz, "cashier", pin: "1357")
    emp = employee!("Till Cashier", membership_id: cashier.id)
    api_put "/api/v1/employees/rules", web_rules(employee_id: emp), headers: headers
    device = within(biz) { Device.create!(branch: Branch.first, name: "Till", kind: "till", paired_at: Time.current, code: "T5") }
    shift = within(biz) { Shifts::Manager.open!(cashier: cashier, branch: Branch.first, device: device, opening_cash_minor: 100_000) }
    pos = auth_headers(cashier, app: "pos", device: device)
    close = { type: "shift_close", id: shift.id, membership_id: cashier.id, payload: { counted_cash_minor: 100_000 } }
    api_post "/api/v1/sync/push", { records: [ close ] }, headers: pos
    expect(json[:results].first).to include(status: "rejected", code: "shift.fingerprint_required"), response.body
    api_post "/api/v1/attendance/check_in", { employee_id: emp, source: "fingerprint" }, headers: headers
    api_post "/api/v1/sync/push", { records: [ close ] }, headers: pos
    expect(json[:results].first[:status]).to eq("accepted"), response.body
  end
end
