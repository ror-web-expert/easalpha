require "rails_helper"

# 29 Dec 2026 review (recipes-analysis-screens-1, recipes-costing-server-2): food cost, Product Analysis and the
# catalogue's margin badge took the tax out of the price with the product's own rate alone. A sale resolves the rate
# with TaxRate.for_sale: none while Charge tax is off, the product's own rate while it is active, else the default
# rate. Each example sells the product too, so the screens are held against what the till really charges.
RSpec.describe "Food cost on the price a sale really keeps", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }

  # Chicken received at `cost_per_kg`; the recipe uses 500 g of it for one serving.
  def karahi!(price_minor:, cost_per_kg:, tax_rate: nil)
    within(biz) do
      Unit.seed_defaults!
      g, kg = %w[g kg].map { |c| Unit.find_by!(code: c) }
      chicken = StockItem.create!(name: "Chicken", sku: "CHK", base_unit: g, purchase_unit: kg)
      doc = Stock::Posting.create!({ kind: "receive", to_section_id: StockSection.default_for(branch).id },
                                   lines: [ { stock_item_id: chicken.id, unit_id: kg.id, quantity: 10, unit_cost_minor: cost_per_kg } ], actor: owner, branch: branch)
      Stock::Posting.post!(doc, actor: owner)
      menu = Menu.create!(name: "Main", is_default: true)
      product = Product.create!(category: Category.create!(menu: menu, name: "Mains"), name: "Karahi", base_price_minor: price_minor, tax_rate: tax_rate)
      { product: product, chicken: chicken, g: g }
    end
  end

  def recipe!(s)
    api_post "/api/v1/recipes", { product_id: s[:product].id, name: "Karahi", yield_qty: 1, lines: [ { stock_item_id: s[:chicken].id, unit_id: s[:g].id, quantity: 500 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  # What the till charges for one: the order's total less the tax inside it is what the shop keeps.
  def kept_from_a_sale(product)
    api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: product.id, quantity: 1 } ], place: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json[:total_minor] - json[:tax_minor]
  end

  def food_cost_page
    get "/api/v1/recipes/food_cost", headers: headers
    expect(response).to have_http_status(:ok), response.body
    json
  end

  def analysis(product)
    get "/api/v1/products/#{product.id}/analysis", headers: headers
    expect(response).to have_http_status(:ok), response.body
    json[:variants].first
  end

  def badge(product)
    get "/api/v1/products", headers: headers
    json[:data].find { |p| p[:id] == product.id }[:cost]
  end

  it "takes the default inclusive rate out of a product left on Default" do
    within(biz) { TaxRate.create!(name: "GST 16% incl", rate: 16, inclusive: true, authority: "pra", is_default: true) }
    s = karahi!(price_minor: 116_000, cost_per_kg: 80_000) # Rs 1,160 with Rs 160 tax inside it; the recipe costs Rs 400
    saved = recipe!(s)
    expect(kept_from_a_sale(s[:product])).to eq(100_000)

    expect(saved[:food_cost]).to include(cost_minor: 40_000, price_ex_tax_minor: 100_000, percent: 40.0, over_target: true)
    page = food_cost_page
    expect(page[:over_target]).to eq(1)
    expect(page[:data].first).to include(price_ex_tax_minor: 100_000, percent: 40.0, over_target: true)
    block = analysis(s[:product])
    expect(block).to include(price_minor: 116_000, price_ex_tax_minor: 100_000, profit_minor: 60_000, margin_percent: 60.0, food_cost_percent: 40.0, over_target: true)
    expect(block[:order_types].map { |o| o[:price_ex_tax_minor] }.uniq).to eq([ 100_000 ])
    expect(badge(s[:product])).to include(cost_minor: 40_000, margin_percent: 60.0, food_cost_percent: 40.0, over_target: true)
  end

  it "takes no tax out while Charge tax is switched off, though the product has an inclusive rate of its own" do
    rate = within(biz) { TaxRate.create!(name: "GST 16% incl", rate: 16, inclusive: true, authority: "pra", is_default: true) }
    s = karahi!(price_minor: 100_000, cost_per_kg: 68_000, tax_rate: rate) # the recipe costs Rs 340
    recipe!(s)
    api_patch "/api/v1/settings", { values: { "tax.enabled" => false } }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(kept_from_a_sale(s[:product])).to eq(100_000)

    page = food_cost_page
    expect(page[:over_target]).to eq(0)
    expect(page[:data].first).to include(price_ex_tax_minor: 100_000, percent: 34.0, over_target: false)
    get "/api/v1/recipes/#{page[:data].first[:recipe_id]}", headers: headers
    expect(json[:food_cost]).to include(price_ex_tax_minor: 100_000, percent: 34.0, over_target: false)
    expect(analysis(s[:product])).to include(price_ex_tax_minor: 100_000, profit_minor: 66_000, margin_percent: 66.0, food_cost_percent: 34.0, over_target: false)
    expect(badge(s[:product])).to include(margin_percent: 66.0, food_cost_percent: 34.0, over_target: false)
  end

  it "falls back to the default rate when the product's own rate is no longer active, as the till does" do
    own = within(biz) do
      TaxRate.create!(name: "GST 16% incl", rate: 16, inclusive: true, authority: "pra", is_default: true)
      TaxRate.create!(name: "Old 5% on top", rate: 5, inclusive: false, authority: "pra", active: false)
    end
    s = karahi!(price_minor: 116_000, cost_per_kg: 80_000, tax_rate: own)
    recipe!(s)
    expect(kept_from_a_sale(s[:product])).to eq(100_000)

    expect(food_cost_page[:data].first).to include(price_ex_tax_minor: 100_000, percent: 40.0, over_target: true)
    expect(analysis(s[:product])).to include(price_ex_tax_minor: 100_000, profit_minor: 60_000, margin_percent: 60.0)
  end

  it "keeps the product's own active rate ahead of the default rate" do
    own = within(biz) do
      TaxRate.create!(name: "PRA 16% on top", rate: 16, inclusive: false, authority: "pra", is_default: true)
      TaxRate.create!(name: "Card 5% incl", rate: 5, inclusive: true, authority: "pra")
    end
    s = karahi!(price_minor: 105_000, cost_per_kg: 80_000, tax_rate: own) # Rs 1,050 with Rs 50 tax inside it
    recipe!(s)
    expect(kept_from_a_sale(s[:product])).to eq(100_000)

    expect(food_cost_page[:data].first).to include(price_ex_tax_minor: 100_000, percent: 40.0)
    expect(analysis(s[:product])).to include(price_ex_tax_minor: 100_000, profit_minor: 60_000)
  end

  it "prices each size of a product on Default before the default inclusive rate" do
    within(biz) { TaxRate.create!(name: "GST 16% incl", rate: 16, inclusive: true, authority: "pra", is_default: true) }
    s = karahi!(price_minor: 116_000, cost_per_kg: 80_000)
    full = within(biz) { s[:product].variants.create!(name: "Full", price_minor: 232_000) }
    api_post "/api/v1/recipes", { product_id: s[:product].id, variant_id: full.id, name: "Karahi full", yield_qty: 1, lines: [ { stock_item_id: s[:chicken].id, unit_id: s[:g].id, quantity: 1000 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(json[:food_cost]).to include(cost_minor: 80_000, price_ex_tax_minor: 200_000, percent: 40.0, over_target: true)
    get "/api/v1/recipes", headers: headers
    expect(json[:data].first[:food_cost]).to include(price_ex_tax_minor: 200_000, percent: 40.0)
  end
end
