require "rails_helper"

# ARFAPOS people screens (24 Dec 2026): Customers Duplicates tab, Cashier Sessions, Sign out of all devices, rider summary.
RSpec.describe "People pages: duplicates, cashier sessions, revoke all, rider summary", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  it "groups customers whose names match once spaces, case and dots are ignored, and who share a guardian phone" do
    api_post "/api/v1/customers", { name: "Ali Raza", phone: "03001234567", guardian_phone: "03451111111" }, headers: headers
    api_post "/api/v1/customers", { name: "Bilal", phone: "03009999999", guardian_phone: "03451111111" }, headers: headers
    api_post "/api/v1/customers", { name: "Sana Khan", phone: "03111111111" }, headers: headers
    api_post "/api/v1/customers", { name: "sana  khan.", phone: "03122222222" }, headers: headers
    api_post "/api/v1/customers", { name: "Unique Person", phone: "03133333333" }, headers: headers
    get "/api/v1/customers/duplicate_groups", headers: headers
    expect(response).to have_http_status(:ok)
    groups = json[:data]
    expect(groups.map { |g| g[:reason] }).to contain_exactly("Same name", "Same guardian phone")
    expect(groups.find { |g| g[:reason] == "Same name" }[:customers].map { |c| c[:name] }).to contain_exactly("Sana Khan", "sana  khan.")
    expect(groups.find { |g| g[:reason] == "Same guardian phone" }[:customers].map { |c| c[:name] }).to contain_exactly("Ali Raza", "Bilal")
    expect(groups.flat_map { |g| g[:customers] }.map { |c| c[:name] }).not_to include("Unique Person")
  end

  it "lists cashier sessions as till shifts with cards that match the rows, filtered by status and settlement" do
    api_post "/api/v1/shifts", { opening_cash_minor: 100_000 }, headers: headers
    expect(response).to have_http_status(:created)
    shift_id = json[:id]
    get "/api/v1/staff/cashier_sessions", headers: headers
    expect(response).to have_http_status(:ok)
    expect(json[:cards]).to eq({ total: 1, active: 1, ended: 0, cashiers: 1 })
    expect(json[:data].first).to include(id: shift_id, status: "open", settlement_status: "pending", cashier_name: owner.user.name)
    expect(json[:data].first[:duration_seconds]).to be >= 0
    expect(json[:data].first).not_to have_key(:movements)
    get "/api/v1/staff/cashier_sessions", params: { status: "closed" }, headers: headers
    expect(json[:cards][:total]).to eq(0)
    get "/api/v1/staff/cashier_sessions", params: { settlement: "settled" }, headers: headers
    expect(json[:data]).to eq([])
    get "/api/v1/staff/cashier_sessions", params: { q: owner.user.name[0, 4], sort: "duration" }, headers: headers
    expect(json[:data].size).to eq(1)
    get "/api/v1/staff/cashier_sessions", params: { q: "nobody-by-this-name" }, headers: headers
    expect(json[:cards][:total]).to eq(0)
  end

  it "signs a member out of every device at once" do
    cashier_role = within(biz) { Role.find_by!(system_key: "cashier") }
    api_post "/api/v1/staff", { name: "Haroon", email: "h@x.com", role_id: cashier_role.id }, headers: headers
    cashier = within(biz) { Membership.find(json[:id]) }
    within(biz) do
      RefreshToken.issue!(user: cashier.user, membership: cashier, app: "pos", user_agent: "Till/1.0", ip: "10.0.0.5")
      RefreshToken.issue!(user: cashier.user, membership: cashier, app: "pos", user_agent: "Till/2.0", ip: "10.0.0.6")
    end
    api_post "/api/v1/staff/#{cashier.id}/revoke_sessions", {}, headers: headers
    expect(response).to have_http_status(:ok)
    expect(json[:revoked]).to eq(2)
    expect(within(biz) { RefreshToken.where(membership_id: cashier.id).valid.count }).to eq(0)
    api_post "/api/v1/staff/#{cashier.id}/revoke_sessions", {}, headers: auth_headers(cashier)
    expect(response).to have_http_status(:forbidden)
  end

  it "sums the vault movements and deliveries per rider for the range" do
    api_post "/api/v1/riders", { name: "Bilal", phone: "03111111111", vehicle: "bike" }, headers: headers
    rider = json
    api_post "/api/v1/riders/#{rider[:id]}/float", { kind: "issue", amount_minor: 200_000 }, headers: headers
    api_post "/api/v1/riders/#{rider[:id]}/float", { kind: "spend", amount_minor: 30_000, reason: "Petrol" }, headers: headers
    api_post "/api/v1/riders/#{rider[:id]}/float", { kind: "return", amount_minor: 20_000 }, headers: headers
    get "/api/v1/riders/summary", headers: headers
    expect(response).to have_http_status(:ok)
    expect(json[:cards]).to include(issued_minor: 200_000, spent_minor: 30_000, returned_minor: 20_000, adjustment_minor: 0, out_with_riders_minor: 150_000, deliveries: 0, charges_minor: 0)
    expect(json[:riders]).to eq([ { rider_id: rider[:id], deliveries: 0, completed: 0, charges_minor: 0 } ])
    get "/api/v1/riders/summary", params: { from: "2020-01-01", to: "2020-01-02" }, headers: headers
    expect(json[:cards][:issued_minor]).to eq(0)
  end

  it "searches customer payments and names who collected them" do
    api_post "/api/v1/customers", { name: "Sana Khan", phone: "03111111111" }, headers: headers
    customer = json
    api_post "/api/v1/customers/#{customer[:id]}/payments", { amount_minor: 5_000, method_code: "cash", reference: "CHQ-77" }, headers: headers
    expect(response).to have_http_status(:created)
    get "/api/v1/customer_payments", params: { q: "sana" }, headers: headers
    expect(json[:data].map { |p| p[:collected_by_name] }).to eq([ owner.user.name ])
    expect(json[:totals]).to include(count: 1, customers: 1)
    get "/api/v1/customer_payments", params: { q: "CHQ-77" }, headers: headers
    expect(json[:data].size).to eq(1)
    get "/api/v1/customer_payments", params: { q: "zzz" }, headers: headers
    expect(json[:data]).to eq([])
  end
end
