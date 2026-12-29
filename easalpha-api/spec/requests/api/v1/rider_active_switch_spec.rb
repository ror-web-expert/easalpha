require "rails_helper"

# 29 Dec 2026 review (screens-ops-1): the Active switch on Delivery Boy Management was one-way. A rider switched off
# left every list, could not be switched on again, and a float the rider held could be neither returned nor settled
# and dropped out of the vault figures.
RSpec.describe "The Active switch on a rider", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:headers) { auth_headers(owner) }
  let(:today) { today_for(biz) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def new_rider(name = "Asad", phone = "03122222222")
    api_post "/api/v1/riders", { name: name, phone: phone, vehicle: "bike" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  # What the switch sends (manage/page.tsx).
  def switch(rider, active)
    api_patch "/api/v1/riders/#{rider[:id]}", { id: rider[:id], active: active }, headers: headers
  end

  def listed(query = "")
    get "/api/v1/riders?temporary=false#{query}", headers: headers
    expect(response).to have_http_status(:ok), response.body
    json[:data]
  end

  it "keeps a rider who was switched off on the management list, and switches back on" do
    rider = new_rider
    switch(rider, false)
    expect(response).to have_http_status(:ok), response.body
    expect(json[:active]).to be(false)

    # The pick lists (the till's Delivery tab, the delivery board) get only riders who can be assigned.
    expect(listed).to eq([])
    row = listed("&include_inactive=true").find { |r| r[:id] == rider[:id] }
    expect(row).to include(name: "Asad", active: false)

    switch(rider, true)
    expect(response).to have_http_status(:ok), response.body
    expect(json[:active]).to be(true)
    expect(listed.map { |r| r[:id] }).to eq([ rider[:id] ])
  end

  it "refuses to switch off a rider who holds float, with what to do" do
    rider = new_rider
    api_post "/api/v1/riders/#{rider[:id]}/float", { kind: "issue", amount_minor: 200_000, reason: "Morning float" }, headers: headers
    switch(rider, false)
    expect(response).to have_http_status(:conflict), response.body
    expect(json.dig(:error, :code)).to eq("rider.has_float")
    expect(json.dig(:error, :message)).to eq("Asad still holds Rs 2000; settle first")
    expect(within(biz) { Rider.find(rider[:id]).active }).to be(true)

    # Other changes to the same rider are not held up.
    api_patch "/api/v1/riders/#{rider[:id]}", { id: rider[:id], vehicle_no: "LEA-1234", active: true }, headers: headers
    expect(response).to have_http_status(:ok), response.body

    api_post "/api/v1/riders/#{rider[:id]}/settle", { handed_in_minor: 200_000 }, headers: headers
    expect(response).to have_http_status(:created), response.body
    switch(rider, false)
    expect(response).to have_http_status(:ok), response.body
  end

  it "refuses to switch off a rider with delivered orders not settled yet" do
    rider = new_rider
    api_post "/api/v1/customers", { name: "Omar", phone: "03009998877", addresses: [ { line1: "Flat 3", area: "Gulberg" } ] }, headers: headers
    customer = json
    api_post "/api/v1/orders", { order_type: "delivery", customer_id: customer[:id], address_id: customer[:addresses].first[:id], lines: [ { product_id: m[:chai].id } ], place: true }, headers: headers
    order = json
    api_post "/api/v1/orders/#{order[:id]}/delivery/assign", { rider_id: rider[:id] }, headers: headers
    api_post "/api/v1/orders/#{order[:id]}/delivery/status", { status: "picked_up" }, headers: headers
    api_post "/api/v1/orders/#{order[:id]}/delivery/status", { status: "delivered", cash_collected_minor: order[:total_minor] }, headers: headers
    expect(response).to have_http_status(:ok), response.body

    switch(rider, false)
    expect(response).to have_http_status(:conflict), response.body
    expect(json.dig(:error, :code)).to eq("rider.has_deliveries")
  end

  # As the live server holds them: switched off before this fix while holding company cash.
  it "lets a rider who was switched off while holding float be seen, settled and counted" do
    rider = new_rider
    api_post "/api/v1/riders/#{rider[:id]}/float", { kind: "issue", amount_minor: 200_000, reason: "Morning float" }, headers: headers
    within(biz) { Rider.where(id: rider[:id]).update_all(active: false) }

    get "/api/v1/riders/summary?from=#{today}&to=#{today}", headers: headers
    expect(json[:cards]).to include(out_with_riders_minor: 200_000, issued_minor: 200_000)
    expect(json[:riders].map { |r| r[:rider_id] }).to include(rider[:id])
    expect(listed("&include_inactive=true").map { |r| r[:float_minor] }).to eq([ 200_000 ])

    api_post "/api/v1/riders/#{rider[:id]}/float", { kind: "return", amount_minor: 50_000, reason: "Back" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/riders/#{rider[:id]}/settle", { handed_in_minor: 150_000 }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(json[:rider]).to include(float_minor: 0, active: false)

    # Still not someone a delivery can go to.
    api_post "/api/v1/customers", { name: "Omar", phone: "03009998877", addresses: [ { line1: "Flat 3", area: "Gulberg" } ] }, headers: headers
    customer = json
    api_post "/api/v1/orders", { order_type: "delivery", customer_id: customer[:id], address_id: customer[:addresses].first[:id], lines: [ { product_id: m[:chai].id } ], place: true }, headers: headers
    api_post "/api/v1/orders/#{json[:id]}/delivery/assign", { rider_id: rider[:id] }, headers: headers
    expect(response).to have_http_status(:not_found)

    delete "/api/v1/riders/#{rider[:id]}", headers: headers
    expect(response).to have_http_status(:no_content), response.body
  end

  it "keeps a deleted rider out of every list and every action" do
    rider = new_rider
    api_post "/api/v1/riders/#{rider[:id]}/float", { kind: "issue", amount_minor: 10_000 }, headers: headers
    api_post "/api/v1/riders/#{rider[:id]}/float", { kind: "return", amount_minor: 10_000 }, headers: headers
    delete "/api/v1/riders/#{rider[:id]}", headers: headers
    expect(response).to have_http_status(:no_content), response.body
    expect(within(biz) { Rider.find(rider[:id]).archived_at }).to be_present

    expect(listed("&include_inactive=true")).to eq([])
    switch(rider, true)
    expect(response).to have_http_status(:not_found)
    api_post "/api/v1/riders/#{rider[:id]}/float", { kind: "issue", amount_minor: 10_000 }, headers: headers
    expect(response).to have_http_status(:not_found)
    api_post "/api/v1/riders/#{rider[:id]}/settle", { handed_in_minor: 0 }, headers: headers
    expect(response).to have_http_status(:not_found)
  end
end
