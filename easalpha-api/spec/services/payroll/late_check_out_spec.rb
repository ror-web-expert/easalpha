require "rails_helper"

# 29 Dec 2026 review (payroll-server-8, jobs-under-rls-8). A night shift's check-out scan made after the business
# day's end (02:01 by default) closed the shift as a missing punch, with no overtime, and was recorded as the new
# day's check-in; the next arrival then answered check_out and the day could never be late or earn overtime. A scan
# that is still yesterday's shift (before today's shift starts and nearer to yesterday's shift end than to that
# start) now checks yesterday out, also when the 30-minute job closed the row first. And the job closed a row left
# open for days at the end of yesterday instead of the end of the row's own day.
# Second review, same day: a shift that starts after midnight but before the business day ends (00:00 to 08:00) was
# placed on the wrong date, so its check-out was still lost; and the rule took an early arrival, hours after the
# day's end, for the check-out of a shift nobody had checked out.
RSpec.describe "Checking out after the business day's end", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }

  # An evening shift that ends after midnight, an hour before the business day does.
  def night_rules
    { rules_enabled: true, shift_start: "16:00", shift_end: "01:00", late_after_minutes: 15, half_day_after_minutes: 120, absent_after_minutes: nil, overtime_enabled: true, overtime_rate_minor_per_hour: 20_000,
      working_days: [ 0, 1, 2, 3, 4, 5, 6 ], no_scan_counts_absent: true, late_penalty: "fine_only", half_day_penalty: "lose_day", absent_penalty: "lose_day", late_fine_minor: 50_000, checkout_gap_minutes: 5 }
  end

  def h = auth_headers(owner)

  def waiter!(rules = night_rules)
    if rules
      api_put "/api/v1/employees/rules", rules, headers: h
      expect(response).to have_http_status(:ok), response.body
    end
    api_post "/api/v1/employees", { name: "Waiter", base_salary_minor: 3_000_000, pay_frequency: "monthly", joined_on: "2026-01-01" }, headers: h
    expect(response).to have_http_status(:created), response.body
    id = json[:id]
    api_post "/api/v1/attendance/enrol", { employee_id: id, fingerprint_id: "77" }, headers: h
    expect(response).to have_http_status(:ok), response.body
    id
  end

  def scan_at(time)
    travel_to(Time.zone.parse("#{time} +0500")) do
      api_post "/api/v1/attendance/scan", { fingerprint_id: "77" }, headers: h
      expect(response).to have_http_status(:ok), response.body
      json[:result]
    end
  end

  def rows(id)
    within(biz) do
      Attendance.where(employee_id: id).order(:business_day).map do |a|
        z = ->(t) { t&.in_time_zone("Asia/Karachi")&.strftime("%d %H:%M") }
        [ a.business_day.day, a.status, z.call(a.checked_in_at), z.call(a.checked_out_at), a.late_minutes, a.overtime_minutes, a.missing_punch ]
      end
    end
  end

  it "checks yesterday's shift out, with its overtime, and leaves the new day for the next arrival" do
    id = waiter!
    expect(scan_at("2026-12-10 16:00")).to eq("check_in")
    expect(scan_at("2026-12-11 02:20")).to eq("check_out") # 19 minutes after the day ended, 1h20 after the shift
    expect(rows(id)).to eq([ [ 10, "present", "10 16:00", "11 02:20", 0, 80, false ] ])
    expect(scan_at("2026-12-11 02:21")).to eq("already_marked") # a second tap must not start the new day
    expect(scan_at("2026-12-11 19:00")).to eq("check_in") # three hours late
    expect(scan_at("2026-12-12 01:00")).to eq("check_out")
    expect(rows(id)).to eq([ [ 10, "present", "10 16:00", "11 02:20", 0, 80, false ], [ 11, "half_day", "11 19:00", "12 01:00", 180, 0, false ] ])
  end

  it "does the same when the 30-minute job closed the row before he scanned out" do
    id = waiter!
    scan_at("2026-12-10 16:00")
    travel_to(Time.zone.parse("2026-12-11 02:05 +0500")) { AttendanceAutoCloseJob.new.perform }
    expect(rows(id)).to eq([ [ 10, "present", "10 16:00", "11 02:01", 0, 0, true ] ])
    expect(scan_at("2026-12-11 02:20")).to eq("check_out")
    expect(rows(id)).to eq([ [ 10, "present", "10 16:00", "11 02:20", 0, 80, false ] ])
    within(biz) { expect(Attendance.find_by!(employee_id: id).auto_closed).to be(false) }
  end

  it "still takes a scan near the start of today's shift as today's check-in and closes yesterday as a missing punch" do
    id = waiter!
    scan_at("2026-12-10 16:00")
    expect(scan_at("2026-12-11 15:50")).to eq("check_in") # forgot to scan out; ten minutes early for today
    expect(rows(id)).to eq([ [ 10, "present", "10 16:00", "11 02:01", 0, 0, true ], [ 11, "present", "11 15:50", nil, 0, 0, false ] ])
  end

  it "does not take the next morning's arrival for a forgotten check-out of a day shift" do
    id = waiter!(night_rules.merge(shift_start: "08:00", shift_end: "17:00", overtime_enabled: false))
    scan_at("2026-12-10 08:00")
    expect(scan_at("2026-12-11 07:50")).to eq("check_in")
    expect(rows(id)).to eq([ [ 10, "present", "10 08:00", "11 02:01", 0, 0, true ], [ 11, "present", "11 07:50", nil, 0, 0, false ] ])
  end

  # His only scan yesterday came an hour after the shift had ended, so that record is still open in the morning.
  it "takes the morning's arrival as a check-in when yesterday's only scan came after the shift's end" do
    id = waiter!(night_rules.merge(shift_start: "10:00", shift_end: "22:00", overtime_enabled: false))
    expect(scan_at("2026-12-10 23:00")).to eq("check_in")
    expect(scan_at("2026-12-11 09:50")).to eq("check_in")
    expect(rows(id).map { |r| [ r[0], r[2], r[3], r[6] ] }).to eq([ [ 10, "10 23:00", "11 02:01", true ], [ 11, "11 09:50", nil, false ] ])
  end

  it "reads the business hours as the shift when no rules are saved" do
    id = waiter!(nil) # the day runs 06:01 to 02:01
    scan_at("2026-12-10 16:00")
    expect(scan_at("2026-12-11 02:20")).to eq("check_out")
    expect(scan_at("2026-12-11 05:40")).to eq("check_in") # an early start, nearer to 06:01 than to 02:01
    # With no rules the day's start, 06:01, is the shift start, so a 16:00 arrival reads late.
    expect(rows(id).map { |r| r.first(4) }).to eq([ [ 10, "late", "10 16:00", "11 02:20" ], [ 11, "present", "11 05:40", nil ] ])
  end

  # The business day of 10 Dec runs to 02:01 on the 11th, so the shift that starts at 00:00 on the 11th is its shift.
  it "checks out a shift that starts at midnight, before the business day's end, and takes the next arrival as a check-in" do
    id = waiter!(night_rules.merge(shift_start: "00:00", shift_end: "08:00"))
    expect(scan_at("2026-12-11 00:00")).to eq("check_in")
    travel_to(Time.zone.parse("2026-12-11 02:05 +0500")) { AttendanceAutoCloseJob.new.perform } # two hours into the shift
    expect(scan_at("2026-12-11 08:10")).to eq("check_out")
    expect(rows(id)).to eq([ [ 10, "present", "11 00:00", "11 08:10", 0, 10, false ] ])
    expect(scan_at("2026-12-11 08:11")).to eq("already_marked")
    expect(scan_at("2026-12-11 23:50")).to eq("check_in") # ten minutes early, before midnight: not a day late
    expect(scan_at("2026-12-12 08:00")).to eq("check_out")
    expect(scan_at("2026-12-13 00:20")).to eq("check_in") # twenty minutes late
    expect(rows(id)).to eq([ [ 10, "present", "11 00:00", "11 08:10", 0, 10, false ], [ 11, "present", "11 23:50", "12 08:00", 0, 0, false ], [ 12, "late", "13 00:20", nil, 20, 0, false ] ])
  end

  # He forgot to check out, the job closed the day, and he comes in at 08:00 for an event: nearer to yesterday's
  # 01:00 than to today's 16:00, but nobody leaves seven hours after the shift. It read as yesterday's check-out
  # with 420 minutes of overtime, and his leaving scan that night answered check_in.
  it "takes an early arrival as the new day's check-in when yesterday was never checked out" do
    id = waiter!
    scan_at("2026-12-10 16:00")
    travel_to(Time.zone.parse("2026-12-11 02:05 +0500")) { AttendanceAutoCloseJob.new.perform }
    expect(scan_at("2026-12-11 08:00")).to eq("check_in")
    expect(scan_at("2026-12-12 01:00")).to eq("check_out")
    expect(rows(id)).to eq([ [ 10, "present", "10 16:00", "11 02:01", 0, 0, true ], [ 11, "present", "11 08:00", "12 01:00", 0, 0, false ] ])
  end

  it "still checks out someone who leaves a few hours after the day's end" do
    id = waiter!
    scan_at("2026-12-10 16:00")
    travel_to(Time.zone.parse("2026-12-11 02:05 +0500")) { AttendanceAutoCloseJob.new.perform }
    expect(scan_at("2026-12-11 05:30")).to eq("check_out") # four and a half hours after the shift's end
    expect(rows(id)).to eq([ [ 10, "present", "10 16:00", "11 05:30", 0, 270, false ] ])
  end

  it "closes a row left open for days at the end of its own business day" do
    id = waiter!(nil)
    travel_to(Time.zone.parse("2026-12-25 14:00 +0500")) do
      api_post "/api/v1/attendance/check_in", { employee_id: id }, headers: h
      expect(response).to have_http_status(:created), response.body
    end
    # The job worker was down until the 29th.
    travel_to(Time.zone.parse("2026-12-29 10:00 +0500")) { as_app_role { AttendanceAutoCloseJob.perform_now } }
    within(biz) do
      a = Attendance.find_by!(employee_id: id)
      expect(a.checked_out_at).to eq(Time.zone.parse("2026-12-26 02:01 +0500"))
      expect(a).to have_attributes(worked_minutes: 721, missing_punch: true, auto_closed: true, overtime_minutes: 0)
      expect(AttendanceScan.find_by!(attendance_id: a.id, result: "auto_close").scanned_at).to eq(Time.zone.parse("2026-12-26 02:01 +0500"))
    end
  end
end
