require "rails_helper"

# 29 Dec 2026 review (payroll-server-7, payroll-screens-7): a holiday saved with "Paid holiday" unticked was paid
# like a paid one. The flag was stored and shown ("paid holidays keep the day's pay") and read by nothing. An unpaid
# holiday now costs a monthly employee one day at the payroll divisor, as unpaid leave does, and a weekly wage does
# not pay it; a paid holiday keeps the day's pay as before.
RSpec.describe "A holiday saved as unpaid", type: :request do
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

  def mark!(id, days)
    days.each do |d|
      api_post "/api/v1/attendance/mark", { employee_id: id, business_day: d.to_s, status: "present" }, headers: h
      expect(response).to have_http_status(:ok), response.body
    end
  end

  def holiday!(day, paid:, name: "Closed for repairs")
    api_post "/api/v1/employees/holidays", { name: name, on_date: day, paid: paid, branch_id: nil }, headers: h
    expect(response).to have_http_status(:created), response.body
  end

  def payslip!
    api_post "/api/v1/payroll/runs", { month: "2026-11" }, headers: h
    expect(response).to have_http_status(:created), response.body
    json[:payslips].first
  end

  def november_but(*days) = (Date.new(2026, 11, 1)..Date.new(2026, 11, 30)).reject { |d| days.include?(d.day) }

  it "deducts one day's pay from a monthly employee, and nothing for a paid holiday" do
    id = employee!("Hina", 3_000_000)
    mark!(id, november_but(10, 17))
    holiday!("2026-11-10", paid: false)
    holiday!("2026-11-17", paid: true, name: "Founder's day")
    p = payslip!
    expect(p).to include(base_minor: 3_000_000, absence_minor: 100_000, net_minor: 2_900_000, days_absent: 0) # 30,000 / 30 for the unpaid day
    expect(p[:detail]).to include(absence_days: 1.0, lost_days: 0.0)
    expect(p[:detail][:attendance]).to include(holiday: 2, unpaid_holiday: 1, absent: 0)
  end

  it "does not deduct an unpaid holiday the employee worked, or one that falls on their weekly off" do
    id = employee!("Hina", 3_000_000)
    mark!(id, november_but(15)) # worked the 10th; the 15th is a Sunday, the weekly off
    holiday!("2026-11-10", paid: false)
    holiday!("2026-11-15", paid: false, name: "Sunday closure")
    p = payslip!
    expect(p).to include(absence_minor: 0, net_minor: 3_000_000)
    expect(p[:detail][:attendance]).to include(unpaid_holiday: 0)
  end

  it "deducts it for someone who keeps no attendance too, as a day the business was closed without pay" do
    employee!("NoScan", 3_000_000)
    holiday!("2026-11-10", paid: false)
    expect(payslip!).to include(absence_minor: 100_000, net_minor: 2_900_000, days_absent: 0)
  end

  it "does not pay a weekly wage for the unpaid holiday, and pays a paid one" do
    id = employee!("Weekly", 700_000, "weekly")
    mark!(id, (Date.new(2026, 11, 9)..Date.new(2026, 11, 14)).reject { |d| d.day == 10 }) # Monday to Saturday but the 10th; Sunday is off
    holiday!("2026-11-10", paid: false)
    get "/api/v1/wages/preview?employee_id=#{id}&from=2026-11-09&to=2026-11-15", headers: h
    expect(response).to have_http_status(:ok), response.body
    expect(json[:attendance].map { |a| a[:status] }).to eq(%w[present holiday present present present present weekly_off])
    expect(json).to include(days_worked: 6.0, gross_minor: 600_000)

    within(biz) { Holiday.update_all(paid: true) }
    get "/api/v1/wages/preview?employee_id=#{id}&from=2026-11-09&to=2026-11-15", headers: h
    expect(json).to include(days_worked: 7.0, gross_minor: 700_000)
  end

  # Second review, same day: where nobody keeps attendance the monthly run deducted the unpaid holiday (the example
  # above) while Pay Wages still counted every day of the period, so the weekly employee was paid for it.
  it "does not pay a weekly or a daily wage for it to someone who keeps no attendance either" do
    weekly = employee!("Weekly", 700_000, "weekly")
    daily = employee!("Daily", 150_000, "daily")
    holiday!("2026-11-10", paid: false)
    holiday!("2026-11-15", paid: false, name: "Sunday closure") # the weekly off: paid as ever
    get "/api/v1/wages/preview?employee_id=#{weekly}&from=2026-11-09&to=2026-11-15", headers: h
    expect(response).to have_http_status(:ok), response.body
    expect(json).to include(attendance_tracked: false, days_worked: 6.0, gross_minor: 600_000)
    get "/api/v1/wages/preview?employee_id=#{daily}&from=2026-11-10&to=2026-11-10", headers: h
    expect(json).to include(attendance_tracked: false, days_worked: 0.0, gross_minor: 0)
    get "/api/v1/wages/preview?employee_id=#{daily}&from=2026-11-11&to=2026-11-11", headers: h
    expect(json).to include(days_worked: 1.0, gross_minor: 150_000)

    within(biz) { Holiday.update_all(paid: true) }
    get "/api/v1/wages/preview?employee_id=#{weekly}&from=2026-11-09&to=2026-11-15", headers: h
    expect(json).to include(attendance_tracked: false, days_worked: 7.0, gross_minor: 700_000)
  end
end
