require "rails_helper"

# 29 Dec 2026 review (recipes-costing-server-4): a deal line has no product of its own, only the products inside it
# (deal_components). Stock::Deduction looked up the order-type consumables (a box on takeaway) and the recipe cost by
# the line's product, so a deal took its recipes' ingredients but never the box, and its cost snapshot stayed 0.
RSpec.describe "Stock::Deduction for a deal line", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let!(:m) { build_menu!(biz, with_tax: false) }
  # Burger: 1 bun (Rs 20) and, on takeaway, 1 box. Chai: 1 tea bag (Rs 5), no consumable. Deal: 2 burgers and 1 chai.
  let!(:stock) do
    within(biz) do
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      Unit.seed_defaults!
      pcs = Unit.find_by!(code: "pcs")
      kitchen = StockSection.default_for(branch)
      items = { bun: [ "Bun", 2_000 ], tea: [ "Tea bag", 500 ], box: [ "Box", 1_500 ] }.transform_values do |name, cost|
        StockItem.create!(name: name, base_unit: pcs, is_packaging: name == "Box").tap do |i|
          Stock::Posting.post!(Stock::Posting.create!({ kind: "receive", to_section_id: kitchen.id }, lines: [ { stock_item_id: i.id, quantity: 100, unit_cost_minor: cost } ], actor: owner, branch: branch), actor: owner)
        end
      end
      OrderTypeConsumable.create!(product: m[:burger], order_type: "takeaway", stock_item: items[:box], quantity: 1, unit: pcs)
      deal = Deal.create!(name: "Burger deal", price_minor: 90_000)
      deal.deal_items.create!(product: m[:burger], quantity: 2)
      deal.deal_items.create!(product: m[:chai], quantity: 1)
      items.merge(deal: deal)
    end
  end

  before do
    { m[:burger] => stock[:bun], m[:chai] => stock[:tea] }.each do |product, item|
      api_post "/api/v1/recipes", { product_id: product.id, name: product.name, lines: [ { stock_item_id: item.id, quantity: 1 } ] }, headers: headers
      expect(response).to have_http_status(:created), response.body
    end
  end

  def paid!(order_type, lines)
    api_post "/api/v1/orders", { order_type: order_type, lines: lines, place: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
    o = json
    api_post "/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: o[:total_minor], tendered_minor: o[:total_minor] } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json[:order]
  end

  def level(key) = within(biz) { StockLevel.where(stock_item_id: stock[key].id).sum(:quantity).to_i }
  def rows(order) = within(biz) { StockLedgerEntry.where(ref_table: "orders", ref_id: order[:id], reversed_by_entry_id: nil, reverses_entry_id: nil).map { |e| [ e.kind, e.stock_item.name, e.quantity.to_i ] }.sort }

  it "takes the consumables of the products inside the deal, as the same products sold on their own do" do
    alone = paid!("takeaway", [ { product_id: m[:burger].id, quantity: 2 } ])
    expect(rows(alone)).to eq([ [ "packaging", "Box", -2 ], [ "sale", "Bun", -2 ] ])

    deal = paid!("takeaway", [ { deal_id: stock[:deal].id, quantity: 1 } ])
    expect(rows(deal)).to eq([ [ "packaging", "Box", -2 ], [ "sale", "Bun", -2 ], [ "sale", "Tea bag", -1 ] ])
    expect([ level(:bun), level(:box), level(:tea) ]).to eq([ 96, 96, 99 ])
  end

  it "stamps the deal line with the recipe cost of its parts, so the order's Cost Analysis has a cost for it" do
    deal = paid!("takeaway", [ { deal_id: stock[:deal].id, quantity: 3 } ])
    # 3 deals of 2 burgers (Rs 20 a bun) and 1 chai (Rs 5 a tea bag): 3 x (2 x 2,000 + 500) paisa.
    expect(deal[:items].first[:recipe_cost_minor_snapshot]).to eq(13_500)
    get "/api/v1/orders/#{deal[:id]}/cost_analysis", headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json[:items].first).to include(name: "Burger deal", cost_minor: 13_500)
  end

  it "takes no consumable on an order type that has none, and follows a reopened deal's quantity" do
    dine_in = paid!("walk_in", [ { deal_id: stock[:deal].id, quantity: 1 } ])
    expect(rows(dine_in)).to eq([ [ "sale", "Bun", -2 ], [ "sale", "Tea bag", -1 ] ])

    deal = paid!("takeaway", [ { deal_id: stock[:deal].id, quantity: 1 } ])
    api_post "/api/v1/orders/#{deal[:id]}/reopen", {}, headers: headers
    expect(response).to have_http_status(:ok), response.body
    api_patch "/api/v1/orders/#{deal[:id]}", { lines: [ { id: deal[:items].first[:id], deal_id: stock[:deal].id, quantity: 2 } ] }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(rows(deal)).to eq([ [ "packaging", "Box", -4 ], [ "sale", "Bun", -4 ], [ "sale", "Tea bag", -2 ] ])
    expect(json[:items].first[:recipe_cost_minor_snapshot]).to eq(9_000)

    # Paid again and then refunded in full: the boxes come back with the buns.
    edited = json
    api_post "/api/v1/orders/#{deal[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: edited[:due_minor], tendered_minor: edited[:due_minor] } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(rows(deal)).to eq([ [ "packaging", "Box", -4 ], [ "sale", "Bun", -4 ], [ "sale", "Tea bag", -2 ] ])
    api_post "/api/v1/orders/#{deal[:id]}/refunds", { amount_minor: edited[:total_minor], method_code: "cash", reason: "wrong order", restock: true }, headers: headers # the cashier says it was cancelled before it was made, so the stock comes back (a plain refund keeps it out as waste, 30 Dec 2026)
    expect(response).to have_http_status(:created), response.body
    expect(rows(deal)).to eq([])
    expect([ level(:bun), level(:box), level(:tea) ]).to eq([ 98, 100, 99 ])
  end
end
