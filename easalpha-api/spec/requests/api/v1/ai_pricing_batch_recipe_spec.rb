require "rails_helper"

# 29 Dec 2026 review (recipes-analysis-screens-3): AI Pricing Analysis set the price of one serving against the cost
# of the whole recipe batch (recipes.cost_minor), so a product whose recipe makes more than one serving was reported
# as selling at a loss. Every other screen costs a serving with Recipe#unit_cost_minor (the batch over its yield).
RSpec.describe "AI Pricing Analysis on a batch recipe", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }

  # Chicken Rs 720 a kg and rice Rs 400 a kg in the Kitchen; one pot of biryani (3 kg chicken, 2.5 kg rice) gives 12 plates.
  def biryani!
    within(biz) do
      Unit.seed_defaults!
      kg = Unit.find_by!(code: "kg")
      g = Unit.find_by!(code: "g")
      chicken = StockItem.create!(name: "Chicken", sku: "CHK", base_unit: g, purchase_unit: kg)
      rice = StockItem.create!(name: "Rice", sku: "RICE", base_unit: g, purchase_unit: kg)
      doc = Stock::Posting.create!({ kind: "receive", to_section_id: StockSection.default_for(branch).id }, lines: [
        { stock_item_id: chicken.id, unit_id: kg.id, quantity: 50, unit_cost_minor: 72_000 }, { stock_item_id: rice.id, unit_id: kg.id, quantity: 50, unit_cost_minor: 40_000 }
      ], actor: owner, branch: branch)
      Stock::Posting.post!(doc, actor: owner)
      menu = Menu.create!(name: "Main", is_default: true)
      product = Product.create!(category: Category.create!(menu: menu, name: "Rice"), name: "Biryani", base_price_minor: 95_000)
      { product: product, chicken: chicken, rice: rice, kg: kg }
    end
  end

  def sell!(product, quantity)
    api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: product.id, quantity: quantity } ], place: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
    order = json
    api_post "/api/v1/orders/#{order[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: order[:total_minor], tendered_minor: order[:total_minor] } ] }, headers: headers
    expect(response).to have_http_status(:ok).or have_http_status(:created)
  end

  it "costs one plate, not the pot, so a plate sold at Rs 950 that costs Rs 263 is not flagged as a loss" do
    s = biryani!
    api_post "/api/v1/recipes", { product_id: s[:product].id, name: "Biryani pot", yield_qty: 12,
                                  lines: [ { stock_item_id: s[:chicken].id, unit_id: s[:kg].id, quantity: 3 }, { stock_item_id: s[:rice].id, unit_id: s[:kg].id, quantity: 2.5 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(json).to include(cost_minor: 316_000, unit_cost_minor: 26_333) # the pot Rs 3,160, a plate Rs 263.33
    sell!(s[:product], 3)

    get "/api/v1/reports/ai_pricing", params: { refresh: "true" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    payload = json[:payload]
    expect(payload[:summary]).to include(items_reviewed: 1, review_cost: 0)
    # A healthy margin on the only item sold is no suggestion at all: nothing is flagged.
    expect(payload[:rows].map { |r| [ r[:name], r[:suggestion], r[:reason] ] }).to eq([])

    # The same figures Product Analysis shows for the plate.
    row = within(biz) { Ai::Insights.pricing!(branch: branch) }.payload["rows"]
    expect(row).to eq([])
    get "/api/v1/products/#{s[:product].id}/analysis", headers: headers
    expect(json[:variants].first).to include(ingredient_cost_minor: 26_333, margin_percent: 72.3)
  end

  it "reports the cost of one serving on a row it does flag" do
    s = biryani!
    # The same pot, but the plate sells for Rs 300: a thin margin (12.2%) on the only item sold.
    within(biz) { s[:product].update!(base_price_minor: 30_000) }
    api_post "/api/v1/recipes", { product_id: s[:product].id, name: "Biryani pot", yield_qty: 12,
                                  lines: [ { stock_item_id: s[:chicken].id, unit_id: s[:kg].id, quantity: 3 }, { stock_item_id: s[:rice].id, unit_id: s[:kg].id, quantity: 2.5 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    sell!(s[:product], 3)

    get "/api/v1/reports/ai_pricing", params: { refresh: "true" }, headers: headers
    row = json[:payload][:rows].first
    expect(row).to include(name: "Biryani", price_minor: 30_000, cost_minor: 26_333, margin_percent: 12.2, suggestion: "raise_price")
    expect(json[:payload][:summary]).to include(review_cost: 0, underpriced: 1)
  end
end
