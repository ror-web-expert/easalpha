require "rails_helper"

# Review of 29 Dec 2026 (orders-payments-server-3): the till sends order_type with every save, and every save that
# carried it read the menu price of every line again. A price raised in the menu changed a line the kitchen already
# had, and a fully paid order that was reopened and saved owed the difference. docs/FLOWS.md 2.4: each line stores a
# snapshot of its price; later menu changes never change old orders. Only a change of the order's type reprices.
RSpec.describe "A line keeps the price it was sold at", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) }
  let(:headers) { auth_headers(owner) }
  let(:cashier) { add_member!(biz, "cashier", pin: "1111") }
  let(:device) { within(biz) { Device.create!(branch: Branch.first, name: "Till", kind: "till", paired_at: Time.current, code: "T9") } }
  let(:pos) { auth_headers(cashier, app: "pos", device: device) }

  before { within(biz) { PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists? } }

  def place!(type = "dine_in")
    api_post "/api/v1/orders", { order_type: type, lines: [ { product_id: m[:burger].id, quantity: 2 } ], place: true }, headers: pos
    expect(response).to have_http_status(:created), response.body
    json
  end

  def raise_price!(to = 60_000)
    api_patch "/api/v1/products/#{m[:burger].id}", { base_price_minor: to }, headers: headers
    expect(response).to have_http_status(:ok), response.body
  end

  def units(order) = order[:items].reject { |i| i[:status] == "cancelled" }.map { |i| [ i[:name], i[:unit_price_minor] ] }

  it "leaves a sent line at its price when the menu price changes and the till saves the order with the same type" do
    o = place!
    expect(o).to include(total_minor: 104_400)
    raise_price!
    burger = o[:items].first
    api_patch "/api/v1/orders/#{o[:id]}", { order_type: "dine_in", lines: [ { id: burger[:id], product_id: m[:burger].id, quantity: 2 }, { product_id: m[:chai].id, quantity: 1 } ] }, headers: pos
    expect(response).to have_http_status(:ok), response.body
    expect(units(json)).to eq([ [ "Zinger Burger", 45_000 ], [ "Chai", 8_000 ] ])
    expect(json).to include(total_minor: 113_680)
    # A burger added now is a new line at the new price; the old line stays as sold.
    lines = json[:items].map { |i| { id: i[:id], product_id: i[:product_id], quantity: 1 } } + [ { product_id: m[:burger].id, quantity: 1, notes: "no onion" } ]
    lines.first[:quantity] = 2
    api_patch "/api/v1/orders/#{o[:id]}", { order_type: "dine_in", lines: lines }, headers: pos
    expect(response).to have_http_status(:ok), response.body
    expect(units(json)).to eq([ [ "Zinger Burger", 45_000 ], [ "Chai", 8_000 ], [ "Zinger Burger", 60_000 ] ])
  end

  it "keeps a paid order paid when it is reopened and saved after a price change" do
    o = place!("takeaway")
    api_post "/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: 104_400, tendered_minor: 104_400 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    raise_price!
    api_post "/api/v1/orders/#{o[:id]}/reopen", {}, headers: headers
    expect(response).to have_http_status(:ok), response.body
    burger = json[:items].first
    api_patch "/api/v1/orders/#{o[:id]}", { order_type: "takeaway", lines: [ { id: burger[:id], product_id: m[:burger].id, quantity: 2 } ] }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json).to include(total_minor: 104_400, paid_minor: 104_400, due_minor: 0, payment_status: "paid")
    expect(units(json)).to eq([ [ "Zinger Burger", 45_000 ] ])
  end

  # Part 3 of the same finding: the product's own discount was read from the product on every recalculation, so
  # removing it repriced a bill already printed. The line keeps the discount it was made with (two columns on the line).
  it "keeps the product's own discount on a line when the product's discount is changed or removed afterwards" do
    api_patch "/api/v1/products/#{m[:burger].id}", { discount_type: "percent", discount_value: 20 }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    o = place!("takeaway")
    expect(o).to include(total_minor: 83_520) # 2 x 450 less 20%, plus 16% tax
    api_patch "/api/v1/products/#{m[:burger].id}", { discount_value: 0 }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    # Paying the printed bill settles it: the payment recalculates the order and the line still has its 20%.
    api_post "/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: 83_520, tendered_minor: 83_520 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    get "/api/v1/orders/#{o[:id]}", headers: headers
    expect(json).to include(total_minor: 83_520, paid_minor: 83_520, due_minor: 0, payment_status: "paid")
    # A burger rung up now has no discount.
    expect(place!("takeaway")).to include(total_minor: 104_400)
  end

  it "gives a line with no kept discount (made before the columns existed, product since deleted or not) today's product discount" do
    o = place!("takeaway")
    within(biz) { OrderItem.where(order_id: o[:id]).update_all(product_discount_type: nil, product_discount_value: nil) }
    api_patch "/api/v1/products/#{m[:burger].id}", { discount_type: "amount", discount_value: 50 }, headers: headers
    burger = o[:items].first
    api_patch "/api/v1/orders/#{o[:id]}", { order_type: "takeaway", lines: [ { id: burger[:id], product_id: m[:burger].id, quantity: 2 } ] }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json).to include(total_minor: 92_800) # 2 x (450 - 50) plus 16%
  end

  it "still reprices the lines when the order's type really changes" do
    o = place!
    burger = o[:items].first
    api_patch "/api/v1/orders/#{o[:id]}", { order_type: "delivery", lines: [ { id: burger[:id], product_id: m[:burger].id, quantity: 2 } ] }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(units(json)).to eq([ [ "Zinger Burger", 50_000 ] ]) # the delivery price
  end
end
