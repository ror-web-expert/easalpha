require "rails_helper"

# 29 Dec 2026 review (payroll-screens-2, payroll-server-2): the employee dialog lets each salary component be set as
# an Amount or as a % of base, but the payslip priced it by the component's own Fixed or Percent kind alone, so the
# dialog and the profile showed one figure and the payslip held another. A component removed from the list was still
# paid. The bodies below are the ones the admin sends (employeePayload in payroll-employees.tsx).
RSpec.describe "Salary components on an employee", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def component!(attrs)
    api_post "/api/v1/employees/components", attrs, headers: headers
    expect(response).to have_http_status(:created), response.body
    json[:id]
  end

  def employee!(name, components)
    api_post "/api/v1/employees", { name: name, base_salary_minor: 3_000_000, pay_frequency: "monthly", joined_on: "2026-01-01", components: components }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  # The month's payslip lines by name, and the payslip.
  def payslip_for(name, month = "2026-11")
    api_post "/api/v1/payroll/runs", { month: month }, headers: headers
    expect(response).to have_http_status(:created), response.body
    slip = json[:payslips].find { |p| p[:employee_name] == name }
    [ slip[:detail][:components].to_h { |c| [ c[:name], c[:amount_minor] ] }, slip ]
  end

  def served(employee) = employee[:components].to_h { |c| [ c[:name], c.slice(:amount_minor, :percent) ] }

  let(:rent) { component!(name: "House rent", kind: "earning", is_percent: false, default_amount_minor: 500_000, percent: nil) }
  let(:eobi) { component!(name: "EOBI", kind: "deduction", is_percent: true, percent: 1) }

  it "pays a fixed component the employee has as a percent, and a percent component the employee has as an amount" do
    travel_to Time.zone.parse("2026-12-05 12:00 +0500") do
      emp = employee!("Ali", [ { salary_component_id: rent, amount_minor: nil, percent: 10 }, { salary_component_id: eobi, amount_minor: 37_000, percent: nil } ])
      expect(served(emp)).to eq("House rent" => { amount_minor: nil, percent: 10.0 }, "EOBI" => { amount_minor: 37_000, percent: nil })

      lines, slip = payslip_for("Ali")
      expect(lines).to eq("House rent" => 300_000, "EOBI" => 37_000) # 10% of Rs 30,000, and Rs 370 as typed
      expect(slip).to include(earnings_minor: 300_000, deductions_minor: 37_000, net_minor: 3_000_000 + 300_000 - 37_000)
    end
  end

  it "keeps pricing an own amount on a fixed component and an own percent on a percent component" do
    travel_to Time.zone.parse("2026-12-05 12:00 +0500") do
      employee!("Ali", [ { salary_component_id: rent, amount_minor: 700_000, percent: nil }, { salary_component_id: eobi, amount_minor: nil, percent: 2 } ])
      expect(payslip_for("Ali").first).to eq("House rent" => 700_000, "EOBI" => 60_000)
    end
  end

  it "uses the component's own default where the employee has none, and serves what is in force" do
    travel_to Time.zone.parse("2026-12-05 12:00 +0500") do
      # No figure at all (the API and the demo data), and the row the dialog saved for a percent component left blank.
      emp = employee!("Ali", [ { salary_component_id: rent }, { salary_component_id: eobi, amount_minor: 0, percent: nil } ])
      expect(served(emp)).to eq("House rent" => { amount_minor: 500_000, percent: nil }, "EOBI" => { amount_minor: nil, percent: 1.0 })
      get "/api/v1/employees", headers: headers
      expect(served(json[:data].first)).to eq(served(emp))

      expect(payslip_for("Ali").first).to eq("House rent" => 500_000, "EOBI" => 30_000)
    end
  end

  it "pays nothing for a fixed component the employee has at zero, as the dialog shows" do
    travel_to Time.zone.parse("2026-12-05 12:00 +0500") do
      emp = employee!("Ali", [ { salary_component_id: rent, amount_minor: 0, percent: nil } ])
      expect(served(emp)).to eq("House rent" => { amount_minor: 0, percent: nil })
      expect(payslip_for("Ali").first).to eq("House rent" => 0)
    end
  end

  it "lets the component's kind decide when a row holds both figures, as it always did" do
    within(biz) do
      e = Employee.create!(name: "Both", base_salary_minor: 3_000_000)
      fixed = e.employee_salary_components.create!(salary_component_id: rent, amount_minor: 400_000, percent: 10)
      percent = e.employee_salary_components.create!(salary_component_id: eobi, amount_minor: 400_000, percent: 2)
      expect(fixed.amount_for(3_000_000)).to eq(400_000)
      expect(percent.amount_for(3_000_000)).to eq(60_000)
    end
  end

  it "stops paying a component removed from the list, and stops showing it on the employee" do
    travel_to Time.zone.parse("2026-12-05 12:00 +0500") do
      fuel = component!(name: "Fuel", kind: "earning", is_percent: false, default_amount_minor: 500_000, percent: nil)
      emp = employee!("Ali", [ { salary_component_id: fuel, amount_minor: 500_000, percent: nil }, { salary_component_id: eobi, amount_minor: nil, percent: 1 } ])

      delete "/api/v1/employees/components/#{fuel}", headers: headers
      expect(response).to have_http_status(:no_content)
      get "/api/v1/employees/#{emp[:id]}", headers: headers
      expect(served(json).keys).to eq([ "EOBI" ])
      get "/api/v1/employees", headers: headers
      expect(served(json[:data].first).keys).to eq([ "EOBI" ])

      lines, slip = payslip_for("Ali")
      expect(lines).to eq("EOBI" => 30_000)
      expect(slip).to include(earnings_minor: 0, net_minor: 3_000_000 - 30_000)
    end
  end
end
