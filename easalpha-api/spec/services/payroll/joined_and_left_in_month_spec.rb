require "rails_helper"

# 29 Dec 2026 review (payroll-server-4): the run took only employees who were on the payroll on the first or the
# last day of the month, so someone who joined on the 5th and left on the 20th got no payslip for the 16 days they
# worked. It now takes everyone whose time with the business overlaps the month, pro-rated as FLOWS 9.3 says.
RSpec.describe "A payroll run and an employee who joined and left inside the month", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  around { |example| travel_to(Time.zone.parse("2026-12-05 12:00 +0500")) { example.run } }

  def h = auth_headers(owner)

  def employee!(name, joined, left = nil)
    api_post "/api/v1/employees", { name: name, base_salary_minor: 3_000_000, pay_frequency: "monthly", joined_on: joined, left_on: left }.compact, headers: h
    expect(response).to have_http_status(:created), response.body
    id = json[:id]
    days = Date.parse(joined)..(left ? Date.parse(left) : Date.new(2026, 11, 30))
    days.select { |d| d.month == 11 }.each do |d|
      api_post "/api/v1/attendance/mark", { employee_id: id, business_day: d.to_s, status: "present" }, headers: h
      expect(response).to have_http_status(:ok), response.body
    end
    id
  end

  it "pays the days worked to a joiner, a leaver and someone who was both in the same month" do
    employee!("Joiner", "2026-11-05")
    employee!("Leaver", "2026-01-01", "2026-11-20")
    employee!("ShortStay", "2026-11-05", "2026-11-20")
    employee!("LeftBefore", "2026-01-01", "2026-10-31")
    employee!("JoinsAfter", "2026-12-01")
    api_post "/api/v1/payroll/runs", { month: "2026-11" }, headers: h
    expect(response).to have_http_status(:created), response.body
    slips = json[:payslips].to_h { |p| [ p[:employee_name], p.slice(:base_minor, :absence_minor, :net_minor).values ] }
    expect(slips).to eq("Joiner" => [ 2_600_000, 0, 2_600_000 ], "Leaver" => [ 2_000_000, 0, 2_000_000 ], "ShortStay" => [ 1_600_000, 0, 1_600_000 ]) # 30,000 x 16 / 30
    short = json[:payslips].find { |p| p[:employee_name] == "ShortStay" }
    expect(short[:detail]).to include(active_days: 16, days_in_month: 30)
    expect(short).to include(days_present: 16, days_absent: 0)
  end
end
