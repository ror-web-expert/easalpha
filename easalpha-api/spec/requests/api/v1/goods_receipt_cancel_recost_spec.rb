require "rails_helper"

# 29 Dec 2026 review (purchasing-server-4): cancelling a goods receipt puts the item's average cost back, and the
# recipes that use the item are costed again, as they are when a receipt is posted.
RSpec.describe "Recipe cost after a goods receipt is cancelled", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }

  it "puts the recipe cost and food cost back with the average" do
    buns = within(biz) do
      Unit.seed_defaults!
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      StockSection.default_for(branch)
      StockItem.create!(name: "Bun", sku: "BUN", base_unit: Unit.find_by!(code: "pcs"))
    end
    m = build_menu!(biz)
    api_post "/api/v1/suppliers", { name: "Metro" }, headers: headers
    sup = json[:id]
    api_post "/api/v1/goods_receipts", { supplier_id: sup, lines: [ { stock_item_id: buns.id, quantity: 100, unit_cost_minor: 2_000 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/recipes", { product_id: m[:burger].id, name: "Zinger Burger", yield_qty: 1, lines: [ { stock_item_id: buns.id, quantity: 1 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    recipe = json[:id]
    expect(json[:cost_minor]).to eq(2_000)

    # 100 buns entered at Rs 2,000 each by mistake: the average becomes Rs 1,010 and the recipe follows it.
    api_post "/api/v1/goods_receipts", { supplier_id: sup, lines: [ { stock_item_id: buns.id, quantity: 100, unit_cost_minor: 200_000 } ] }, headers: headers
    wrong = json[:id]
    get "/api/v1/recipes/#{recipe}", headers: headers
    expect(json[:cost_minor]).to eq(101_000)

    api_post "/api/v1/goods_receipts/#{wrong}/cancel", { reason: "Wrong price" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(within(biz) { buns.reload.avg_cost_minor_per_base }).to eq(2_000)
    get "/api/v1/recipes/#{recipe}", headers: headers
    expect(json[:cost_minor]).to eq(2_000)
    get "/api/v1/recipes/food_cost", headers: headers
    expect(json[:data].first[:cost_minor]).to eq(2_000)
  end
end
