require "rails_helper"

# Review of 29 Dec 2026 (orders-payments-server-6): the cashier's tax choice re-priced the lines the order had at that
# moment only. A line added afterwards took its product's own rate, so an order saying No Tax charged 16 percent on the
# chai added to it, and one on a reduced card rate charged the default rate. docs/FLOWS.md 2.8: the choice re-prices
# every line while the order is editable.
RSpec.describe "The tax choice holds for lines added after it", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let!(:m) { build_menu!(biz) } # Zinger Burger Rs 450 and Chai Rs 80, 16% on top
  let(:headers) { auth_headers(owner) }
  let(:card_rate) { within(biz) { TaxRate.create!(name: "Card 5%", rate: 5, inclusive: false, authority: "pra") } }

  def burger_order
    api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: m[:burger].id, quantity: 1 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def add!(order, *lines)
    kept = order[:items].reject { |i| i[:status] == "cancelled" }.map { |i| { id: i[:id], product_id: i[:product_id], deal_id: i[:deal_id], quantity: i[:quantity] }.compact }
    api_patch "/api/v1/orders/#{order[:id]}", { order_type: "takeaway", lines: kept + lines }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    json
  end

  def taxes(order) = order[:items].map { |i| [ i[:name], i[:tax_rate], i[:line_tax_minor] ] }

  it "charges no tax on a line added to an order set to No Tax" do
    o = burger_order
    api_post "/api/v1/orders/#{o[:id]}/tax_choice", { none: true }, headers: headers
    expect(json).to include(tax_minor: 0, total_minor: 45_000, tax_choice: "none")
    o = add!(json, { product_id: m[:chai].id, quantity: 1 }, { deal_id: m[:deal].id, quantity: 1 }, { open_item: { name: "Special", price_minor: 10_000 } })
    expect(taxes(o)).to eq([ [ "Zinger Burger", 0.0, 0 ], [ "Chai", 0.0, 0 ], [ "Lunch Box", 0.0, 0 ], [ "Special", 0.0, 0 ] ])
    expect(o).to include(tax_minor: 0, total_minor: 113_000, tax_choice: "none")
  end

  it "charges the chosen rate on a line added to an order set to that rate" do
    o = burger_order
    api_post "/api/v1/orders/#{o[:id]}/tax_choice", { tax_rate_id: card_rate.id }, headers: headers
    expect(json).to include(tax_minor: 2_250, total_minor: 47_250, tax_choice: "rate")
    o = add!(json, { product_id: m[:chai].id, quantity: 1 })
    expect(taxes(o)).to eq([ [ "Zinger Burger", 5.0, 2_250 ], [ "Chai", 5.0, 400 ] ])
    expect(o).to include(tax_minor: 2_650, total_minor: 55_650, tax_choice: "rate", tax_rate_id: card_rate.id)
    # Tax switched off since: a new line carries none, as on any order.
    Setting.write!(biz, { "tax.enabled" => false })
    o = add!(o, { product_id: m[:chai].id, quantity: 1, notes: "second" })
    expect(taxes(o).last).to eq([ "Chai", 0.0, 0 ])
  end

  it "leaves an order with no choice on each product's own rate" do
    o = add!(burger_order, { product_id: m[:chai].id, quantity: 1 })
    expect(taxes(o)).to eq([ [ "Zinger Burger", 16.0, 7_200 ], [ "Chai", 16.0, 1_280 ] ])
    expect(o[:tax_choice]).to be_nil
  end
end
