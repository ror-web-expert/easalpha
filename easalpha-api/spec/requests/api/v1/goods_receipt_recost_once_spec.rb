require "rails_helper"

# 29 Dec 2026 check: a supplier's goods receipt and its cancel costed every recipe twice in one request, once in
# Stock::Posting (which every priced stock document passes through) and once more in Purchasing::Receipts. The second
# pass found nothing to write: a receipt changes an item's average only through its stock document. One pass is kept,
# the one in Stock::Posting, and the recipes still follow the receipt and its cancel.
RSpec.describe "A goods receipt costs the recipes once", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let!(:m) { build_menu!(biz) }
  let!(:buns) do
    within(biz) do
      Unit.seed_defaults!
      StockSection.default_for(branch)
      StockItem.create!(name: "Bun", sku: "BUN", base_unit: Unit.find_by!(code: "pcs"))
    end
  end
  let!(:supplier) do
    api_post "/api/v1/suppliers", { name: "Metro" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json[:id]
  end
  let!(:recipe) do
    api_post "/api/v1/recipes", { product_id: m[:burger].id, name: "Zinger Burger", yield_qty: 1, lines: [ { stock_item_id: buns.id, quantity: 2 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(json[:cost_minor]).to eq(0) # nothing received yet
    json[:id]
  end

  def stored_cost = within(biz) { Recipe.find(recipe).cost_minor }

  def food_cost
    get "/api/v1/recipes/food_cost", headers: headers
    json[:data].first[:cost_minor]
  end

  it "a receipt, and then its cancel, each run one pass and the recipe follows both" do
    expect(Recipes::Costing).to receive(:recompute_all!).once.and_call_original
    api_post "/api/v1/goods_receipts", { supplier_id: supplier, lines: [ { stock_item_id: buns.id, quantity: 100, unit_cost_minor: 2_000 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    RSpec::Mocks.space.proxy_for(Recipes::Costing).verify
    expect(stored_cost).to eq(4_000) # 2 buns at Rs 20
    expect(food_cost).to eq(4_000)

    # A second receipt at a wrong price: 100 at Rs 20 and 100 at Rs 2,000 average Rs 1,010.
    RSpec::Mocks.space.proxy_for(Recipes::Costing).reset
    expect(Recipes::Costing).to receive(:recompute_all!).once.and_call_original
    api_post "/api/v1/goods_receipts", { supplier_id: supplier, lines: [ { stock_item_id: buns.id, quantity: 100, unit_cost_minor: 200_000 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    wrong = json[:id]
    RSpec::Mocks.space.proxy_for(Recipes::Costing).verify
    expect(stored_cost).to eq(202_000)

    RSpec::Mocks.space.proxy_for(Recipes::Costing).reset
    expect(Recipes::Costing).to receive(:recompute_all!).once.and_call_original
    api_post "/api/v1/goods_receipts/#{wrong}/cancel", { reason: "Wrong price" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    RSpec::Mocks.space.proxy_for(Recipes::Costing).verify
    expect(within(biz) { buns.reload.avg_cost_minor_per_base }).to eq(2_000)
    expect(stored_cost).to eq(4_000)
    expect(food_cost).to eq(4_000)
  end

  it "a receipt against a purchase order runs one pass too" do
    api_post "/api/v1/purchase_orders", { supplier_id: supplier, send: true, lines: [ { stock_item_id: buns.id, quantity: 50, unit_cost_minor: 3_000 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(Recipes::Costing).to receive(:recompute_all!).once.and_call_original
    api_post "/api/v1/purchase_orders/#{json[:id]}/receive", {}, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(json[:purchase_order][:status]).to eq("received")
    expect(stored_cost).to eq(6_000) # 2 buns at Rs 30
  end
end
