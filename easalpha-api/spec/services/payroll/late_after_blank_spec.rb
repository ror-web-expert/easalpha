require "rails_helper"

# 29 Dec 2026 review (payroll-screens-8): the rules form says a blank "Late after (minutes)" skips the late rule, but
# the server fell back to a hidden 15 minutes (grace_minutes, which no screen shows or edits). An arrival 20 minutes
# after the shift start was Late, and fined where a late fine was set. A blank field now skips the rule; a rule that
# was never saved is late after 15 minutes, which the Defaults tab shows; and saved rules with a blank field were
# given the 15 they really ran on by a migration.
RSpec.describe "A blank Late after skips the late rule", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }

  def status_after(minutes, rule) = Payroll::Attendance.status_for(rule, minutes)

  it "marks nobody late when the field is saved blank, and keeps the half day and absent rules" do
    api_put "/api/v1/employees/rules", { rules_enabled: true, shift_start: "10:00", shift_end: "22:00", late_after_minutes: nil, half_day_after_minutes: 120, late_fine_minor: 20_000 }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json).to include(late_after_minutes: nil)
    within(biz) do
      rule = AttendanceRule.find_by!(employee_id: nil)
      expect(status_after(20, rule)).to eq("present")
      expect(status_after(119, rule)).to eq("present")
      expect(status_after(120, rule)).to eq("half_day")
    end
  end

  it "is late after 15 minutes before any rule is saved, and shows that figure" do
    get "/api/v1/employees/rules", headers: headers
    expect(json[:data].first).to include(id: nil, late_after_minutes: 15)
    within(biz) do
      expect(status_after(15, AttendanceRule.new)).to eq("present")
      expect(status_after(16, AttendanceRule.new)).to eq("late")
    end
  end

  it "uses the figure typed, also 0" do
    api_put "/api/v1/employees/rules", { rules_enabled: true, late_after_minutes: 0 }, headers: headers
    within(biz) { expect(status_after(1, AttendanceRule.find_by!(employee_id: nil))).to eq("late") }
    api_put "/api/v1/employees/rules", { late_after_minutes: 30 }, headers: headers
    within(biz) do
      expect(status_after(30, AttendanceRule.find_by!(employee_id: nil))).to eq("present")
      expect(status_after(31, AttendanceRule.find_by!(employee_id: nil))).to eq("late")
    end
  end

  it "takes an older client's grace_minutes as the late threshold" do
    api_put "/api/v1/employees/rules", { grace_minutes: 5 }, headers: headers
    expect(json).to include(late_after_minutes: 5)
    api_put "/api/v1/employees/rules", { grace_minutes: 5, late_after_minutes: nil }, headers: headers
    expect(json).to include(late_after_minutes: nil)
  end
end
