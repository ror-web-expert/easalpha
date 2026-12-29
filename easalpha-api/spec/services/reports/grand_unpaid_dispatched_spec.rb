require "rails_helper"

# 29 Dec 2026 review: the Grand Report's Unpaid figure and its daily UNPAID column listed the open statuses up to
# served and left out dispatched, so a cash-on-delivery order out with the rider was missing from Unpaid while Order
# Breakdown, the Cashier Till report and the Sales overview on the same day all counted it.
RSpec.describe "Grand Report Unpaid with a delivery out with the rider", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:branch) { within(biz) { Branch.first } }
  let!(:m) { build_menu!(biz) }
  let(:day) { today_for(biz) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def h = auth_headers(owner)

  def order!(lines, **extra)
    api_post "/api/v1/orders", { order_type: "walk_in", lines: lines, place: true }.merge(extra), headers: h
    expect(response).to have_http_status(:created), response.body
    json
  end

  # A delivery order made, given to a rider and picked up through the endpoints the till and the rider app use: it
  # ends up dispatched and unpaid, the cash still with the rider.
  def dispatched_delivery!
    api_post "/api/v1/customers", { name: "Hira", phone: "03005556677", addresses: [ { line1: "House 12", area: "Phase 5 DHA", is_default: true } ] }, headers: h
    expect(response).to have_http_status(:created), response.body
    hira = json
    api_post "/api/v1/riders", { name: "Bilal", phone: "03111111111", vehicle: "bike", create_login: true, pin: "4321" }, headers: h
    expect(response).to have_http_status(:created), response.body
    rider = json
    o = order!([ { product_id: m[:burger].id } ], order_type: "delivery", customer_id: hira[:id], address_id: hira[:addresses].first[:id], delivery_charge_minor: 15_000)
    api_post "/api/v1/orders/#{o[:id]}/delivery/assign", { rider_id: rider[:id] }, headers: h
    expect(response.status).to be_between(200, 201), response.body
    rh = auth_headers(within(biz) { Membership.find(rider[:membership_id]) }, app: "rider")
    get "/api/v1/rider/deliveries", headers: rh
    expect(response).to have_http_status(:ok), response.body
    api_post "/api/v1/rider/deliveries/#{json[:data].first[:id]}/status", { status: "picked_up" }, headers: rh
    expect(response).to have_http_status(:ok), response.body
    o
  end

  it "counts the dispatched order in the Unpaid card and the daily UNPAID column, as the other figures of the day do" do
    delivery = dispatched_delivery!
    walk_in = order!([ { product_id: m[:chai].id } ])
    expect(within(biz) { Order.find(delivery[:id]) }).to have_attributes(status: "dispatched", payment_status: "unpaid")
    owed = delivery[:total_minor] + walk_in[:total_minor]
    expect(owed).to eq(73_000 + 9_280)

    get "/api/v1/reports/grand_spec?from=#{day}&to=#{day}", headers: h
    expect(response).to have_http_status(:ok), response.body
    expect(json[:unpaid]).to include(count: 2, amount_minor: owed)

    get "/api/v1/reports/arfapos/grand_detail?from=#{day}&to=#{day}", headers: h
    expect(response).to have_http_status(:ok), response.body
    expect(json[:daily].sum { |d| d[:unpaid_minor] }).to eq(owed)
    expect(json[:order_breakdown][:still_open]).to include(count: 2, amount_minor: owed)

    get "/api/v1/reports/arfapos/cashier_till_extras?from=#{day}&to=#{day}", headers: h
    expect(json).to include(still_unpaid_orders: 2, still_unpaid_minor: owed)
  end

  it "still leaves out what was never owed: a held bill, a paid order and a cancelled one" do
    api_post "/api/v1/orders", { order_type: "walk_in", lines: [ { product_id: m[:chai].id } ] }, headers: h
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/orders/#{json[:id]}/hold", {}, headers: h
    expect(json[:status]).to eq("held")
    paid = order!([ { product_id: m[:chai].id } ])
    api_post "/api/v1/orders/#{paid[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: paid[:total_minor] } ] }, headers: h
    expect(response).to have_http_status(:created), response.body
    # The cancelled one (29 Dec 2026 check: the title named it and the example never made it): placed, then voided.
    cancelled = order!([ { product_id: m[:burger].id }, { product_id: m[:chai].id } ])
    api_post "/api/v1/orders/#{cancelled[:id]}/void", { reason: "walked out" }, headers: h
    expect(response).to have_http_status(:ok), response.body
    expect(json).to include(status: "voided", payment_status: "unpaid", total_minor: 61_480)
    open = order!([ { product_id: m[:burger].id } ])
    g = within(biz) { Reports::Catalogue.grand(branch: branch, from: day, to: day) }
    expect(g[:unpaid]).to include(count: 1, amount_minor: open[:total_minor])
  end
end
