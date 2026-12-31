require "rails_helper"

# EASALPHA_POS_SPEC 1.10: every action on a sent order writes a history event, with who did it and the old and new total.
RSpec.describe "The history of an order", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:headers) { auth_headers(owner) }

  def order!(place: true)
    api_post "/api/v1/orders", { order_type: "dine_in", place: place, lines: [ { product_id: m[:chai].id, quantity: 2 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end
  def story(id)
    get "/api/v1/orders/#{id}", headers: headers
    json[:story][:events]
  end

  it "records a discount given and taken off, with the totals" do
    o = order!
    api_post "/api/v1/orders/#{o[:id]}/discounts", { kind: "percent", value: 10, reason: "Item discount", order_item_id: o[:items][0][:id] }, headers: headers
    expect(response).to be_successful, response.body
    after = json[:total_minor]
    delete "/api/v1/orders/#{o[:id]}/discounts/#{json[:discounts][0][:id]}", headers: headers
    given, taken = story(o[:id]).select { |e| e[:type] == "discount" }
    expect(given).to include(amount_before: o[:total_minor], amount_after: after, note: "10% discount: Item discount", user: owner.user.name)
    expect(taken).to include(amount_before: after, amount_after: o[:total_minor], note: "Discount removed")
  end

  it "records a change of type, a payment and what was printed" do
    o = order!
    api_patch "/api/v1/orders/#{o[:id]}", { order_type: "takeaway" }, headers: headers
    api_post "/api/v1/orders/#{o[:id]}/receipt/printed", { paper: "token" }, headers: headers
    expect(response).to have_http_status(:no_content)
    api_post "/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: json_total(o[:id]) } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    events = story(o[:id])
    expect(events.map { |e| e[:type] }).to include("punched", "type_changed", "printed", "payment", "completed")
    expect(events.find { |e| e[:type] == "type_changed" }[:note]).to eq("Dine in → Takeaway")
    expect(events.find { |e| e[:type] == "printed" }[:note]).to eq("Kitchen token printed")
    expect(events.find { |e| e[:type] == "payment" }[:note]).to match(/\ACash Rs [\d,]+(\.\d+)?\z/)
  end
  def json_total(id)
    get "/api/v1/orders/#{id}", headers: headers
    json[:total_minor]
  end

  it "keeps a draft's discount out of the history" do
    o = order!(place: false)
    api_post "/api/v1/orders/#{o[:id]}/discounts", { kind: "percent", value: 10, reason: "x" }, headers: headers
    expect(story(o[:id])).to eq([])
  end
end
