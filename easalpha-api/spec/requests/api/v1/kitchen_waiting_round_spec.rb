require "rails_helper"

# 29 Dec 2026 review, online-delivery-guests-8: with cashier accept on, a guest's round on a running order waits for
# the cashier (lines "pending", no kitchen ticket), yet the kitchen display listed those lines as normal lines of the
# order, so the cook made them before the cashier accepted, and had made them when the cashier rejected.
RSpec.describe "Kitchen display: a guest's round that waits for the cashier", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz, with_tax: false) }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let(:table) { within(biz) { DiningTable.create!(branch: branch, code: "T4", seats: 4) } }
  let(:cook) do
    add_member!(biz, "kitchen", pin: "7777")
    kds = within(biz) { Device.create!(branch: branch, name: "KDS", kind: "kitchen", paired_at: Time.current) }
    api_post "/api/v1/devices/pin_login", { pin: "7777" }, headers: device_headers(kds)
    expect(response).to have_http_status(:ok), response.body
    { "Authorization" => "Bearer #{json[:access_token]}", "Content-Type" => "application/json" }
  end

  before do
    within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? }
    api_patch("/api/v1/branches/#{branch.id}", { qr_settings: { enabled: true, cashier_accept: true, guest_name: false } }, headers: headers)
  end

  def card(order_id, station: nil)
    get "/api/v1/kitchen/orders", params: { station_id: station }.compact, headers: cook
    expect(response).to have_http_status(:ok), response.body
    found = json[:data].find { |o| o[:id] == order_id }
    found && found[:items].map { |i| [ i[:name], i[:quantity].to_i, i[:status] ] }
  end

  it "shows the round only once the cashier accepts it, on the order's card and on the station's screen" do
    api_post "/api/v1/orders", { order_type: "dine_in", table_id: table.id, lines: [ { product_id: m[:burger].id } ], place: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
    till = json
    api_post "/api/v1/qr/#{table.qr_token}/orders", { client_id: SecureRandom.uuid, lines: [ { product_id: m[:chai].id, quantity: 3 } ] }
    expect(response).to have_http_status(:created), response.body
    expect(json[:qr_status]).to eq("pending")

    expect(card(till[:id])).to eq([ [ "Zinger Burger", 1, "sent" ] ])
    expect(card(till[:id], station: m[:drinks].id)).to be_nil # nothing for the Drinks station to make yet
    expect(card(till[:id], station: m[:grill].id)).to eq([ [ "Zinger Burger", 1, "sent" ] ])

    api_post "/api/v1/qr_orders/#{till[:id]}/accept", {}, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(card(till[:id])).to contain_exactly([ "Zinger Burger", 1, "sent" ], [ "Chai", 3, "sent" ])
    expect(card(till[:id], station: m[:drinks].id)).to eq([ [ "Chai", 3, "sent" ] ])
  end

  it "never shows a round the cashier rejects" do
    api_post "/api/v1/orders", { order_type: "dine_in", table_id: table.id, lines: [ { product_id: m[:burger].id } ], place: true }, headers: headers
    till = json
    api_post "/api/v1/qr/#{table.qr_token}/orders", { client_id: SecureRandom.uuid, lines: [ { product_id: m[:chai].id, quantity: 3 } ] }
    expect(card(till[:id])).to eq([ [ "Zinger Burger", 1, "sent" ] ])
    api_post "/api/v1/qr_orders/#{till[:id]}/reject", { reason: "no chai today" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(card(till[:id])).to eq([ [ "Zinger Burger", 1, "sent" ] ])
  end
end
