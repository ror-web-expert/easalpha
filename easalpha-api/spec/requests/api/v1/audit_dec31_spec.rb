require "rails_helper"

# Faults found by the audit of 31 Dec 2026, before the first clients.
RSpec.describe "Audit of 31 Dec 2026", type: :request do
  let!(:owner) { signup_business(whole_rupees: true) }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  describe "two tills that opened an order on one table while offline" do
    let!(:m) { build_menu!(biz) }
    let(:cashier) { add_member!(biz, "cashier", pin: "1111") }
    let(:table) { within(biz) { DiningTable.create!(branch: Branch.first, code: "T1", seats: 4) } }

    def pos(code) = auth_headers(cashier, app: "pos", device: within(biz) { Device.create!(branch: Branch.first, name: code, kind: "till", paired_at: Time.current, code: code) })

    def push(headers, serial, id = SecureRandom.uuid)
      api_post "/api/v1/sync/push", { records: [ { type: "order", id: id, membership_id: cashier.id, payload: {
        order_type: "dine_in", table_id: table.id, source: "till", till_serial: serial, client_created_at: 5.minutes.ago.iso8601, status: "placed",
        lines: [ { id: SecureRandom.uuid, product_id: m[:burger].id, quantity: 1 } ] } } ] }, headers: headers
      expect(json[:results].first).to include(status: "accepted"), response.body
      id
    end

    def void!(id) = api_post("/api/v1/orders/#{id}/void", { reason: "left" }, headers: headers)

    it "takes both, and the table is free only when both are done" do
      first, second = push(pos("T1"), "T1-001"), push(pos("T2"), "T2-001")
      within(biz) do
        expect(Order.where(id: [ first, second ]).order(:serial).pluck(:serial)).to eq([ 1, 2 ])
        expect(Order.find(second).table_id).to eq(table.id)
        expect(table.reload.current_order_id).to eq(first)
      end
      void!(first)
      expect(response).to have_http_status(:ok), response.body
      within(biz) { expect(table.reload).to have_attributes(status: "occupied", current_order_id: second) }
      void!(second)
      within(biz) { expect(table.reload).to have_attributes(status: "available", current_order_id: nil) }
    end

    it "leaves the running order on the table when the other is done first" do
      first, second = push(pos("T1"), "T1-001"), push(pos("T2"), "T2-001")
      void!(second)
      within(biz) { expect(table.reload).to have_attributes(status: "occupied", current_order_id: first) }
    end

    it "still refuses a second order on the table online" do
      push(pos("T1"), "T1-001")
      api_post "/api/v1/orders", { order_type: "dine_in", table_id: table.id, lines: [ { product_id: m[:burger].id, quantity: 1 } ] }, headers: headers
      expect(response).to have_http_status(:conflict)
      expect(json.dig(:error, :code)).to eq("table.occupied")
    end
  end

  it "shows pay on Expenses only to those who run payroll or read the finances" do
    api_post "/api/v1/employees", { name: "Bilal", base_salary_minor: 3_000_000, pay_frequency: "monthly", joined_on: "2026-01-01" }, headers: headers
    api_post "/api/v1/payroll/advances", { employee_id: json[:id], amount_minor: 500_000, reason: "Medical" }, headers: headers
    adv = json[:id]
    api_post "/api/v1/payroll/advances/#{adv}/decide", { approve: true }, headers: headers
    api_post "/api/v1/payroll/advances/#{adv}/pay", { method_code: "cash" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    pay_id = within(biz) { Advance.find(adv).expense_id }
    category = within(biz) { ExpenseCategory.seed_defaults!; ExpenseCategory.where(parent_id: nil).first }
    api_post "/api/v1/expenses", { category_id: category.id, amount_minor: 10_000, method_code: "cash", note: "Ice" }, headers: headers
    expect(response).to have_http_status(:created), response.body

    cashier = add_member!(biz, "cashier", pin: "1111")
    within(biz) { cashier.role.role_permissions.find_or_create_by!(permission_code: "EXPENSES") }
    till = auth_headers(cashier)
    get "/api/v1/expenses", headers: till
    expect(json[:data].map { |e| e[:amount_minor] }).to eq([ 10_000 ])
    get "/api/v1/expenses/#{pay_id}", headers: till
    expect(response).to have_http_status(:not_found)
    get "/api/v1/expenses/summary", headers: till
    expect(json[:total_minor]).to eq(10_000)
    get "/api/v1/expenses/export", headers: till
    expect(response.body).not_to include("Bilal")

    get "/api/v1/expenses", headers: headers
    expect(json[:data].size).to eq(2)
  end

  it "refuses a rider's hand-in when nothing is due" do
    rider = within(biz) { Rider.create!(name: "Ali", phone: "03001234567") }
    api_post "/api/v1/riders/#{rider.id}/settle", { handed_in_minor: 8_000 }, headers: headers
    expect(response).to have_http_status(:conflict)
    expect(json.dig(:error, :code)).to eq("settle.nothing_due")
    within(biz) { expect(RiderSettlement.count).to eq(0) }
  end

  it "serves today's menu in an all-day canteen that opens at midnight" do
    within(biz) do
      branch = Branch.first
      day = MealSession.create!(branch: branch, name: "All day", starts_at: "00:00", ends_at: "23:59")
      tz = ActiveSupport::TimeZone[branch.time_zone]
      expect(Canteen::Sessions.day_for(branch, day, tz.parse("2026-12-31 16:00"))).to eq(Date.new(2026, 12, 31))
      expect(Canteen::Sessions.day_for(branch, day, tz.parse("2026-12-31 00:30"))).to eq(Date.new(2026, 12, 31))
    end
  end

  it "starts a new business with cash waiting for an open shift" do
    within(biz) { expect(biz.reload.setting("pos.shift.required_for_cash")).to be(true) }
  end
end
