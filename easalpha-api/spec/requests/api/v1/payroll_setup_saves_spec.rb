require "rails_helper"

# 29 Dec 2026 review. Three payroll set-up defects, each with the body the admin sends:
# - payroll-screens-0: before a business had saved its attendance rules, GET /employees/rules served nothing and the
#   Defaults tab showed invented blanks (a no-scan day not absent, no weekly off, gap 0), while payroll ran on the
#   rule a new row holds (a no-scan day absent, Sunday off, gap 5);
# - payroll-screens-4, payroll-server-3: a Percent salary component could not be added (default_amount_minor: null
#   into a NOT NULL column, HTTP 500);
# - payroll-screens-5, payroll-server-3: attendance rules with a blank shift time could not be saved (HTTP 500).
RSpec.describe "Payroll set-up saves", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }

  # What rulesPayload (payroll-helpers.ts) posted for the form of a business with no rules saved, before this fix.
  def rules_body(extra = {})
    { rules_enabled: true, shift_start: nil, shift_end: nil, late_after_minutes: 15, half_day_after_minutes: nil, absent_after_minutes: nil, overtime_enabled: false, overtime_rate_minor_per_hour: 0,
      working_days: [ 1, 2, 3, 4, 5, 6 ], no_scan_counts_absent: true, free_lates: 0, free_half_days: 0, free_absents: 0, late_penalty: "fine_only", half_day_penalty: "lose_day", absent_penalty: "lose_day",
      late_fine_minor: 0, half_day_fine_minor: 0, absent_fine_minor: 0, fine_cap_minor: nil, checkout_gap_minutes: 5 }.merge(extra)
  end

  describe "the attendance rules before any are saved" do
    it "serves the Defaults rule payroll runs on, marked as not saved" do
      get "/api/v1/employees/rules", headers: headers
      expect(response).to have_http_status(:ok), response.body
      expect(json[:data].size).to eq(1)
      defaults = json[:data].first
      expect(defaults).to include(id: nil, employee_id: nil, rules_enabled: true, no_scan_counts_absent: true, working_days: [ 1, 2, 3, 4, 5, 6 ], checkout_gap_minutes: 5,
                                  shift_start: "10:00", shift_end: "22:00", late_penalty: "fine_only", half_day_penalty: "lose_day", absent_penalty: "lose_day")
      # The same rule Payroll Settings and the run's snapshot already show.
      get "/api/v1/payroll/settings", headers: headers
      expect(json[:defaults_rule]).to eq(defaults)
      expect(within(biz) { AttendanceRule.count }).to eq(0) # reading saves nothing
    end

    it "serves the saved Defaults once there are some, and an employee's own rules after them" do
      api_put "/api/v1/employees/rules", rules_body(shift_start: "09:00", shift_end: "21:00", no_scan_counts_absent: false), headers: headers
      expect(response).to have_http_status(:ok), response.body
      api_post "/api/v1/employees", { name: "Ali", base_salary_minor: 3_000_000 }, headers: headers
      ali = json[:id]
      api_put "/api/v1/employees/rules", rules_body(employee_id: ali, shift_start: "12:00", shift_end: "20:00"), headers: headers
      expect(response).to have_http_status(:ok), response.body

      get "/api/v1/employees/rules", headers: headers
      expect(json[:data].map { |r| [ r[:employee_id], r[:shift_start], r[:no_scan_counts_absent] ] }).to eq([ [ nil, "09:00", false ], [ ali, "12:00", true ] ])
      expect(json[:data].map { |r| r[:id] }).to all(be_present)
    end

    it "still serves the Defaults in force when only an employee has rules of their own" do
      api_post "/api/v1/employees", { name: "Ali", base_salary_minor: 3_000_000 }, headers: headers
      ali = json[:id]
      api_put "/api/v1/employees/rules", rules_body(employee_id: ali, shift_start: "12:00", shift_end: "20:00"), headers: headers
      get "/api/v1/employees/rules", headers: headers
      expect(json[:data].map { |r| [ r[:id].present?, r[:employee_id], r[:shift_start] ] }).to eq([ [ false, nil, "10:00" ], [ true, ali, "12:00" ] ])
    end
  end

  describe "attendance rules saved with a blank shift time" do
    it "saves the first Defaults, with the shift a new rule holds" do
      api_put "/api/v1/employees/rules", rules_body, headers: headers
      expect(response).to have_http_status(:ok), response.body
      expect(json).to include(shift_start: "10:00", shift_end: "22:00", late_after_minutes: 15)
      expect(within(biz) { AttendanceRule.count }).to eq(1)
    end

    it "keeps the saved time when the field is cleared, and saves the rest" do
      api_put "/api/v1/employees/rules", rules_body(shift_start: "09:00", shift_end: "21:00"), headers: headers
      expect(response).to have_http_status(:ok), response.body
      api_put "/api/v1/employees/rules", rules_body(shift_start: nil, shift_end: "", late_after_minutes: 20), headers: headers
      expect(response).to have_http_status(:ok), response.body
      expect(json).to include(shift_start: "09:00", shift_end: "21:00", late_after_minutes: 20)
    end

    it "creates an employee's override with only the shift end blank" do
      api_post "/api/v1/employees", { name: "Ali", base_salary_minor: 3_000_000 }, headers: headers
      api_put "/api/v1/employees/rules", rules_body(employee_id: json[:id], shift_start: "12:00", shift_end: nil), headers: headers
      expect(response).to have_http_status(:ok), response.body
      expect(json).to include(shift_start: "12:00", shift_end: "22:00")
    end

    it "still clears a threshold and the fine cap, which may be blank" do
      api_put "/api/v1/employees/rules", rules_body(shift_start: "09:00", shift_end: "21:00", late_after_minutes: 15, fine_cap_minor: 50_000), headers: headers
      api_put "/api/v1/employees/rules", rules_body(shift_start: "09:00", shift_end: "21:00", late_after_minutes: nil, fine_cap_minor: nil), headers: headers
      expect(response).to have_http_status(:ok), response.body
      expect(json).to include(late_after_minutes: nil, fine_cap_minor: nil)
    end
  end

  describe "adding a salary component" do
    it "adds a Percent component sent with a null default amount, as the panel sent it" do
      api_post "/api/v1/employees/components", { name: "EOBI", kind: "deduction", is_percent: true, default_amount_minor: nil, percent: 1 }, headers: headers
      expect(response).to have_http_status(:created), response.body
      expect(json).to include(name: "EOBI", kind: "deduction", is_percent: true, default_amount_minor: 0)
      expect(json[:percent].to_f).to eq(1.0)
      get "/api/v1/employees/components", headers: headers
      expect(json[:data].map { |c| c[:name] }).to eq([ "EOBI" ])
    end

    it "adds a Fixed component as before, and still asks for a name" do
      api_post "/api/v1/employees/components", { name: "House rent", kind: "earning", is_percent: false, default_amount_minor: 500_000, percent: nil }, headers: headers
      expect(response).to have_http_status(:created), response.body
      expect(json).to include(default_amount_minor: 500_000, is_percent: false, percent: nil)
      api_post "/api/v1/employees/components", { name: "", kind: "earning", is_percent: false, default_amount_minor: 0, percent: nil }, headers: headers
      expect(response.status).to eq(422), response.body
      expect(json[:error][:message]).to include("Name")
    end
  end
end
