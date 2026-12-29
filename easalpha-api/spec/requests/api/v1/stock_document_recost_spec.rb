require "rails_helper"

# 29 Dec 2026 review: a recipe's stored cost was refreshed only by a supplier goods receipt, a prep batch and the
# Recost all button. An Opening Balance, a Goods Receipt or a priced Adjustment written in Stock Actions, the items
# import and any void change an item's average cost too, and Food cost, the margin badge, Product Analysis and the cost
# stamped on a sold line went on reading the old figure.
RSpec.describe "Recipe cost follows stock documents", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }

  # Karahi sells at Rs 1,000 and takes 500 g of chicken. The recipe is saved before the chicken has any cost.
  def seed!
    s = within(biz) do
      Unit.seed_defaults!
      kitchen = StockSection.default_for(branch)
      menu = Menu.create!(name: "Main", is_default: true)
      cat = Category.create!(menu: menu, name: "Mains")
      chicken = StockItem.create!(name: "Chicken", sku: "CHK", base_unit: Unit.find_by!(code: "g"), purchase_unit: Unit.find_by!(code: "kg"))
      { kitchen: kitchen, cat: cat, chicken: chicken, kg: Unit.find_by!(code: "kg"), g: Unit.find_by!(code: "g") }
    end
    api_post "/api/v1/products", { category_id: s[:cat].id, name: "Karahi", base_price_minor: 100_000 }, headers: headers
    expect(response).to have_http_status(:created), response.body
    s[:karahi] = json[:id]
    api_post "/api/v1/recipes", { product_id: s[:karahi], name: "Karahi", lines: [ { stock_item_id: s[:chicken].id, unit_id: s[:g].id, quantity: 500 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(json[:cost_minor]).to eq(0)
    s
  end

  def post_doc!(kind, s, quantity_kg, cost_per_kg, extra = {})
    key = kind == "adjustment" ? :from_section_id : :to_section_id
    api_post "/api/v1/stock_documents", { kind: kind, key => s[:kitchen].id, post: true, lines: [ { stock_item_id: s[:chicken].id, unit_id: s[:kg].id, quantity: quantity_kg, unit_cost_minor: cost_per_kg } ] }.merge(extra), headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  def food_cost = (get("/api/v1/recipes/food_cost", headers: headers) && json[:data].first.slice(:cost_minor, :percent, :over_target))
  def avg(item) = within(biz) { item.reload.avg_cost_minor_per_base }

  it "recosts after an opening balance, a goods receipt document, a priced adjustment and a void" do
    s = seed!
    post_doc!("opening_balance", s, 10, 80_000) # Rs 800 a kg
    expect(avg(s[:chicken])).to eq(80)
    expect(food_cost).to eq(cost_minor: 40_000, percent: 40.0, over_target: true)
    get "/api/v1/products/#{s[:karahi]}/analysis", headers: headers
    block = json[:variants].first
    expect(block[:ingredient_cost_minor]).to eq(40_000)
    expect(block[:lines].sum { |l| l[:cost_minor] }).to eq(40_000)

    receipt = post_doc!("receive", s, 10, 120_000) # Rs 1,200 a kg: the average becomes Rs 1,000
    expect(avg(s[:chicken])).to eq(100)
    expect(food_cost).to eq(cost_minor: 50_000, percent: 50.0, over_target: true)

    post_doc!("adjustment", s, 20, 60_000, reason: "Found in the freezer") # 20 kg at Rs 600: the average becomes Rs 800
    expect(avg(s[:chicken])).to eq(80)
    expect(food_cost[:cost_minor]).to eq(40_000)

    api_post "/api/v1/stock_documents/#{receipt[:id]}/cancel", { reason: "Typed twice" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    # Without the receipt: 10 kg at Rs 800 and 20 kg at Rs 600.
    expect(avg(s[:chicken]).round(4)).to eq((BigDecimal("20000") / 30_000 * 100).round(4))
    expect(food_cost[:cost_minor]).to eq(within(biz) { Recipe.first.lines.sum(&:cost_minor) })
    expect(food_cost[:cost_minor]).to eq(33_333)
  end

  it "stamps a sale with the cost of the day, not the cost from before the stock arrived" do
    s = seed!
    post_doc!("opening_balance", s, 10, 80_000)
    api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: s[:karahi], quantity: 1 } ], place: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
    order = json
    api_post "/api/v1/orders/#{order[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: order[:total_minor], tendered_minor: order[:total_minor] } ] }, headers: headers
    expect(response.status).to be_between(200, 201), response.body
    within(biz) do
      expect(OrderItem.find_by!(order_id: order[:id]).recipe_cost_minor_snapshot).to eq(40_000)
      expect(StockLedgerEntry.where(ref_table: "orders", ref_id: order[:id]).sum(:value_minor)).to eq(-40_000)
    end
  end

  it "recosts when a supplier's goods receipt is cancelled, and after the items import posts opening stock" do
    s = seed!
    supplier = within(biz) { Supplier.create!(name: "Metro") }
    api_post "/api/v1/goods_receipts", { supplier_id: supplier.id, section_id: s[:kitchen].id, lines: [ { stock_item_id: s[:chicken].id, unit_id: s[:kg].id, quantity: 10, unit_cost_minor: 80_000 } ] }, headers: headers
    expect(food_cost[:cost_minor]).to eq(40_000)
    api_post "/api/v1/goods_receipts", { supplier_id: supplier.id, section_id: s[:kitchen].id, lines: [ { stock_item_id: s[:chicken].id, unit_id: s[:kg].id, quantity: 10, unit_cost_minor: 800_000 } ] }, headers: headers
    wrong = json
    expect(food_cost[:cost_minor]).to eq(220_000)
    api_post "/api/v1/goods_receipts/#{wrong[:id]}/cancel", { reason: "Rs 8,000 typed for Rs 800" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(avg(s[:chicken])).to eq(80)
    expect(food_cost[:cost_minor]).to eq(40_000)

    # A second ingredient arrives through the import with its first cost.
    within(biz) { Recipe.first.lines.create!(stock_item: StockItem.create!(name: "Tomato", sku: "TOM", base_unit: s[:g]), unit: s[:g], quantity: 100) }
    api_post "/api/v1/recipes/recost", {}, headers: headers
    expect(food_cost[:cost_minor]).to eq(40_000)
    api_post "/api/v1/stock_items/import", { csv: "name,sku,unit,opening_qty,cost\nTomato,TOM,g,5000,0.2\n" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(food_cost[:cost_minor]).to eq(42_000)
  end
end
