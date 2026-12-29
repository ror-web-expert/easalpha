require "rails_helper"

# 29 Dec 2026 review (payroll-server-0): the monthly run filled every working day without a scan as absent and
# deducted it, also for an employee who keeps no attendance at all (a new business paid Rs 5,000 of a Rs 30,000
# salary, while Pay Wages offered a weekly employee of the same business the full week), and for today, which is
# not over. The run now asks Payroll::Attendance.kept? as Wages does, and fills only the days that have ended.
RSpec.describe "A payroll run and attendance that is not kept", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def h = auth_headers(owner)

  def employee!(name, salary, freq = "monthly")
    api_post "/api/v1/employees", { name: name, base_salary_minor: salary, pay_frequency: freq, joined_on: "2026-01-01" }, headers: h
    expect(response).to have_http_status(:created), response.body
    json[:id]
  end

  def mark!(id, days, status = "present")
    days.each do |d|
      api_post "/api/v1/attendance/mark", { employee_id: id, business_day: d.to_s, status: status }, headers: h
      expect(response).to have_http_status(:ok), response.body
    end
  end

  def run!(month)
    api_post "/api/v1/payroll/runs", { month: month }, headers: h
    expect(response).to have_http_status(:created), response.body
    json
  end

  def slip(run, id) = run[:payslips].find { |p| p[:employee_id] == id }

  it "pays the whole salary to someone who keeps no attendance, and writes no absent days for them" do
    travel_to Time.zone.parse("2026-12-05 12:00 +0500") do
      monthly = employee!("Monthly", 3_000_000)
      weekly = employee!("Weekly", 700_000, "weekly")
      p = slip(run!("2026-11"), monthly)
      expect(p).to include(base_minor: 3_000_000, absence_minor: 0, late_fines_minor: 0, net_minor: 3_000_000, days_absent: 0)
      expect(p[:detail][:attendance]).to include(attendance_kept: false, absent: 0, lost_days: 0.0)
      expect(within(biz) { Attendance.where(status: "absent").count }).to eq(0)
      # Pay Wages already said so for the weekly employee of the same business.
      get "/api/v1/wages/preview?employee_id=#{weekly}&from=2026-11-02&to=2026-11-08", headers: h
      expect(json).to include(attendance_tracked: false, days_worked: 7.0, gross_minor: 700_000)
    end
  end

  it "still counts a day without a scan as absent for someone who does keep attendance" do
    travel_to Time.zone.parse("2026-12-05 12:00 +0500") do
      id = employee!("Scans", 3_000_000)
      mark!(id, (Date.new(2026, 11, 1)..Date.new(2026, 11, 30)).reject { |d| d.day == 10 })
      p = slip(run!("2026-11"), id)
      expect(p).to include(absence_minor: 100_000, net_minor: 2_900_000, days_absent: 1)
      expect(p[:detail][:attendance]).to include(attendance_kept: true, absent: 1, lost_days: 1.0)
    end
  end

  # What the runs before this fix left behind: absent rows nobody marked, for people who never scanned. The verifier
  # saw them deducted again after the owner saved the no-scan switch off and generated the month again.
  it "does not charge the absent days an earlier run wrote for someone who keeps no attendance" do
    travel_to Time.zone.parse("2026-12-05 12:00 +0500") do
      id = employee!("Monthly", 3_000_000)
      within(biz) do
        (Date.new(2026, 11, 2)..Date.new(2026, 11, 28)).each { |d| Attendance.create!(employee_id: id, business_day: d, status: "absent", source: "manual") unless d.sunday? }
      end
      p = slip(run!("2026-11"), id)
      expect(p).to include(absence_minor: 0, net_minor: 3_000_000, days_absent: 0)
      expect(p[:detail][:charges][:lost_days]).to eq(0.0)
    end
  end

  # The canteen enrols a worker's finger for meals. That alone is not attendance: when nobody in the business has a
  # scan or a marked day, nobody keeps attendance; once somebody does, an enrolled worker who never scans is absent.
  it "does not take a finger enrolled for the canteen as attendance when nobody in the business scans" do
    travel_to Time.zone.parse("2026-12-05 12:00 +0500") do
      id = employee!("Enrolled", 3_000_000)
      api_post "/api/v1/attendance/enrol", { employee_id: id, fingerprint_id: "FP-9" }, headers: h
      expect(response).to have_http_status(:ok), response.body
      first = run!("2026-11")
      expect(slip(first, id)).to include(absence_minor: 0, net_minor: 3_000_000, days_absent: 0)
      api_post "/api/v1/payroll/runs/#{first[:id]}/cancel", {}, headers: h

      other = employee!("Scans", 3_000_000)
      mark!(other, Date.new(2026, 11, 1)..Date.new(2026, 11, 30))
      second = run!("2026-11")
      expect(slip(second, other)).to include(absence_minor: 0, net_minor: 3_000_000)
      expect(slip(second, id)).to include(days_absent: 25, absence_minor: 2_500_000, net_minor: 500_000) # 25 working days of November 2026
    end
  end

  # Second review, same day. Keeping attendance was read from the last 30 days alone, so an employee marked by hand
  # who stopped coming (and whose Left on nobody set) was absent for one month and then paid in full again. Someone
  # who was ever scanned or marked keeps attendance for as long as anybody in the business still does.
  it "goes on counting someone absent who was marked by hand and then stopped coming, in the second month too" do
    gone = nil
    travel_to Time.zone.parse("2026-10-31 12:00 +0500") do
      gone = employee!("Gone", 3_000_000)
      stays = employee!("Stays", 3_000_000)
      mark!(gone, Date.new(2026, 10, 1)..Date.new(2026, 10, 31))
      mark!(stays, Date.new(2026, 10, 1)..Date.new(2026, 12, 31))
    end
    travel_to Time.zone.parse("2026-12-01 12:00 +0500") do
      expect(slip(run!("2026-11"), gone)).to include(days_absent: 25, absence_minor: 2_500_000, net_minor: 500_000)
    end
    travel_to Time.zone.parse("2027-01-02 12:00 +0500") do
      p = slip(run!("2026-12"), gone)
      expect(p[:detail][:attendance]).to include(attendance_kept: true, absent: 27)
      expect(p).to include(days_absent: 27, absence_minor: 2_612_903, net_minor: 387_097) # 30,000 x 27 / 31
    end
  end

  it "counts nobody absent once the whole business has kept no attendance for a month" do
    one = two = nil
    travel_to Time.zone.parse("2026-10-31 12:00 +0500") do
      one = employee!("One", 3_000_000)
      two = employee!("Two", 3_000_000)
      mark!(one, Date.new(2026, 10, 1)..Date.new(2026, 10, 31))
      mark!(two, Date.new(2026, 10, 1)..Date.new(2026, 10, 31))
    end
    travel_to Time.zone.parse("2027-01-02 12:00 +0500") do
      run = run!("2026-12")
      [ one, two ].each do |id|
        expect(slip(run, id)).to include(days_absent: 0, absence_minor: 0, net_minor: 3_000_000)
        expect(slip(run, id)[:detail][:attendance]).to include(attendance_kept: false)
      end
      expect(within(biz) { Attendance.where(status: "absent").count }).to eq(0)
    end
  end

  # Marked for the first time in December: that says nothing about November, when no attendance was kept for them.
  it "does not count someone absent for a month that ended before they were first marked" do
    travel_to Time.zone.parse("2026-12-05 12:00 +0500") do
      newly = employee!("Newly", 3_000_000)
      other = employee!("Scans", 3_000_000)
      mark!(other, Date.new(2026, 11, 1)..Date.new(2026, 11, 30))
      mark!(newly, Date.new(2026, 12, 1)..Date.new(2026, 12, 4))
      expect(slip(run!("2026-11"), newly)).to include(days_absent: 0, absence_minor: 0, net_minor: 3_000_000)
    end
  end

  it "does not count today as absent before the day is over" do
    id = nil
    travel_to Time.zone.parse("2026-12-30 23:00 +0500") do
      id = employee!("Evening", 3_100_000)
      mark!(id, Date.new(2026, 12, 1)..Date.new(2026, 12, 30))
    end
    # 31 Dec 09:00, an hour before the shift starts: the day has not happened yet.
    travel_to Time.zone.parse("2026-12-31 09:00 +0500") do
      r = run!("2026-12")
      expect(slip(r, id)).to include(absence_minor: 0, net_minor: 3_100_000, days_absent: 0)
      expect(within(biz) { Attendance.exists?(employee_id: id, business_day: Date.new(2026, 12, 31)) }).to be(false)
      api_post "/api/v1/payroll/runs/#{r[:id]}/cancel", {}, headers: h
    end
    # 1 Jan 01:00 is still the business day of 31 Dec (it ends at 02:01).
    travel_to Time.zone.parse("2027-01-01 01:00 +0500") do
      r = run!("2026-12")
      expect(slip(r, id)).to include(absence_minor: 0, days_absent: 0)
      api_post "/api/v1/payroll/runs/#{r[:id]}/cancel", {}, headers: h
    end
    # Once the day has ended without a scan it is absent.
    travel_to Time.zone.parse("2027-01-01 09:00 +0500") do
      expect(slip(run!("2026-12"), id)).to include(absence_minor: 100_000, net_minor: 3_000_000, days_absent: 1)
    end
  end

  it "fills no day that has not ended through the attendance endpoint either" do
    travel_to Time.zone.parse("2026-12-15 12:00 +0500") do
      id = employee!("Scans", 3_000_000)
      mark!(id, Date.new(2026, 12, 1)..Date.new(2026, 12, 12))
      api_post "/api/v1/attendance/fill_absences", { from: "2026-12-01", to: "2026-12-31" }, headers: h
      expect(response).to have_http_status(:ok), response.body
      expect(within(biz) { Attendance.where(employee_id: id).maximum(:business_day) }).to eq(Date.new(2026, 12, 14))
      expect(within(biz) { Attendance.where(employee_id: id, status: "absent").pluck(:business_day) }).to eq([ Date.new(2026, 12, 14) ]) # the 13th is a Sunday
    end
  end
end
