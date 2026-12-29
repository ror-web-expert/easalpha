require "rails_helper"

# 29 Dec 2026 review (payroll-server-5): a day a payroll run had filled as absent stayed absent when leave was
# approved or a holiday added for it afterwards, because fill_absences! skipped any day that had a row. The day was
# still deducted after the run was cancelled and generated again, and an unpaid leave day was deducted twice (once as
# the absence, once as the leave). An absence the run wrote on its own is now read again; one a manager marked, or a
# late scan recorded, is left as it is.
RSpec.describe "Leave or a holiday recorded after the day was filled absent", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  around { |example| travel_to(Time.zone.parse("2026-12-05 12:00 +0500")) { example.run } }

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

  def run!
    api_post "/api/v1/payroll/runs", { month: "2026-11" }, headers: h
    expect(response).to have_http_status(:created), response.body
    json
  end

  def cancel!(run)
    api_post "/api/v1/payroll/runs/#{run[:id]}/cancel", {}, headers: h
    expect(response).to have_http_status(:ok), response.body
  end

  def leave!(id, kind, day = "2026-11-10")
    api_post "/api/v1/employees/leaves", { employee_id: id, kind: kind, from_date: day, to_date: day, reason: "Fever" }, headers: h
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/employees/leaves/#{json[:id]}/decide", { approve: true }, headers: h
    expect(response).to have_http_status(:ok), response.body
  end

  def status_of(id, day = Date.new(2026, 11, 10)) = within(biz) { Attendance.find_by(employee_id: id, business_day: day)&.status }

  # Present every day of November but the 10th, a Tuesday.
  def worker!(name = "Sana")
    id = employee!(name, 3_000_000)
    mark!(id, (Date.new(2026, 11, 1)..Date.new(2026, 11, 30)).reject { |d| d.day == 10 })
    id
  end

  it "stops deducting the day once paid leave is approved for it" do
    id = worker!
    first = run!
    expect(first[:payslips].first).to include(absence_minor: 100_000, net_minor: 2_900_000, days_absent: 1)
    cancel!(first)
    leave!(id, "paid")
    p = run![:payslips].first
    expect(status_of(id)).to eq("leave")
    expect(p).to include(absence_minor: 0, net_minor: 3_000_000, days_absent: 0, days_leave: 1)
  end

  it "deducts an unpaid leave day once, not as the absence and the leave" do
    id = worker!
    cancel!(run!)
    leave!(id, "unpaid")
    p = run![:payslips].first
    expect(status_of(id)).to eq("leave")
    expect(p).to include(absence_minor: 100_000, net_minor: 2_900_000, days_absent: 0, days_leave: 1)
    expect(p[:detail]).to include(absence_days: 1.0, lost_days: 0.0)
  end

  it "stops deducting the day once a paid holiday is added for it" do
    id = worker!
    cancel!(run!)
    api_post "/api/v1/employees/holidays", { name: "Iqbal Day", on_date: "2026-11-10", paid: true, branch_id: nil }, headers: h
    expect(response).to have_http_status(:created), response.body
    p = run![:payslips].first
    expect(status_of(id)).to eq("holiday")
    expect(p).to include(absence_minor: 0, net_minor: 3_000_000, days_absent: 0)
  end

  # A manager's own mark is a decision, not something the run guessed: it stays. The day still costs one day's pay,
  # not two, when unpaid leave is approved for it as well.
  it "keeps an absence a manager marked, and prices it once with unpaid leave on the same day" do
    id = worker!
    mark!(id, [ Date.new(2026, 11, 10) ], "absent")
    leave!(id, "unpaid")
    p = run![:payslips].first
    expect(status_of(id)).to eq("absent")
    expect(p).to include(absence_minor: 100_000, net_minor: 2_900_000, days_absent: 1)
    expect(p[:detail]).to include(absence_days: 1.0, lost_days: 1.0)
  end

  it "leaves an absence a manager marked alone when a holiday is added for the day" do
    id = worker!
    mark!(id, [ Date.new(2026, 11, 10) ], "absent")
    api_post "/api/v1/employees/holidays", { name: "Iqbal Day", on_date: "2026-11-10", paid: true }, headers: h
    api_post "/api/v1/attendance/fill_absences", { from: "2026-11-01", to: "2026-11-30" }, headers: h
    expect(response).to have_http_status(:ok), response.body
    expect(status_of(id)).to eq("absent")
  end

  # Second review, same day. Pay Wages reads the stored rows, and the fill runs only when a monthly run is generated
  # (or from its own endpoint): a weekly employee whose day a run had filled absent was still not paid for it after
  # paid leave was approved. The preview now reads such a row as the next fill will write it, and writes nothing.
  describe "for a weekly wage" do
    def week!
      get "/api/v1/wages/preview?employee_id=#{weekly}&from=2026-11-09&to=2026-11-15", headers: h
      expect(response).to have_http_status(:ok), response.body
      json
    end

    def fill!
      api_post "/api/v1/attendance/fill_absences", { from: "2026-11-01", to: "2026-11-15" }, headers: h # what generating a monthly run does
      expect(response).to have_http_status(:ok), response.body
    end

    # Rs 7,000 a week; present Monday 9 to Saturday 14 November but Wednesday the 11th; Sunday is the weekly off.
    let!(:weekly) { employee!("Weekly", 700_000, "weekly") }
    let(:wednesday) { Date.new(2026, 11, 11) }

    before { mark!(weekly, [ 9, 10, 12, 13, 14 ].map { |d| Date.new(2026, 11, d) }) }

    it "pays the filled absence once paid leave is approved for it, before the fill runs again" do
      fill!
      expect(status_of(weekly, wednesday)).to eq("absent")
      expect(week!).to include(days_worked: 6.0, gross_minor: 600_000)
      leave!(weekly, "paid", "2026-11-11")
      now = week!
      expect(now[:attendance].map { |a| a[:status] }).to eq(%w[present present leave present present present weekly_off])
      expect(now).to include(days_worked: 7.0, gross_minor: 700_000)
      expect(status_of(weekly, wednesday)).to eq("absent") # the preview is read only
      fill!
      expect(status_of(weekly, wednesday)).to eq("leave")
      expect(week!).to include(days_worked: 7.0, gross_minor: 700_000) # and agrees with what the fill then wrote
    end

    it "pays it once a paid holiday is added for it, and not for unpaid leave" do
      fill!
      api_post "/api/v1/employees/holidays", { name: "Iqbal Day", on_date: "2026-11-11", paid: true }, headers: h
      expect(response).to have_http_status(:created), response.body
      expect(week!).to include(days_worked: 7.0, gross_minor: 700_000)
      within(biz) { Holiday.delete_all }
      leave!(weekly, "unpaid", "2026-11-11")
      now = week!
      expect(now[:attendance].map { |a| a[:status] }).to eq(%w[present present leave present present present weekly_off])
      expect(now).to include(days_worked: 6.0, gross_minor: 600_000)
    end

    it "leaves an absence a manager marked unpaid, whatever leave is approved for the day" do
      mark!(weekly, [ wednesday ], "absent")
      leave!(weekly, "paid", "2026-11-11")
      now = week!
      expect(now[:attendance].map { |a| a[:status] }).to eq(%w[present present absent present present present weekly_off])
      expect(now).to include(days_worked: 6.0, gross_minor: 600_000)
    end
  end
end
