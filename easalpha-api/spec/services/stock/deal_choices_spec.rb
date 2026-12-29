require "rails_helper"

# The client's report of 29 Dec 2026: "Incorrect ingredient deductions in combo deals with optional products". A deal
# item in a choice group is an option (burger with a drink: cola or chai). The server skipped options unless the
# client sent the customer's choice, and no screen ever sent one, so a deal took its fixed items only: the drink left
# no stock, took no cup and never reached the kitchen. Now every order names one option per group.
RSpec.describe "A deal with options", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let!(:m) { build_menu!(biz, with_tax: false) }
  # Deal: 1 burger (1 bun; a box on takeaway) and a drink, cola (1 can; a cup on takeaway) or chai (1 tea bag). Juice
  # is a third drink with no recipe.
  let!(:stock) do
    within(biz) do
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      Unit.seed_defaults!
      pcs = Unit.find_by!(code: "pcs")
      kitchen = StockSection.default_for(branch)
      items = { bun: [ "Bun", 2_000 ], tea: [ "Tea bag", 500 ], can: [ "Cola can", 6_000 ], box: [ "Box", 1_500 ], cup: [ "Cup", 300 ] }.transform_values do |name, cost|
        StockItem.create!(name: name, base_unit: pcs, is_packaging: %w[Box Cup].include?(name)).tap do |i|
          Stock::Posting.post!(Stock::Posting.create!({ kind: "receive", to_section_id: kitchen.id }, lines: [ { stock_item_id: i.id, quantity: 100, unit_cost_minor: cost } ], actor: owner, branch: branch), actor: owner)
        end
      end
      cola = Product.create!(category: m[:chai].category, name: "Cola", base_price_minor: 12_000)
      juice = Product.create!(category: m[:chai].category, name: "Juice", base_price_minor: 15_000)
      OrderTypeConsumable.create!(product: m[:burger], order_type: "takeaway", stock_item: items[:box], quantity: 1, unit: pcs)
      OrderTypeConsumable.create!(product: cola, order_type: "takeaway", stock_item: items[:cup], quantity: 1, unit: pcs)
      deal = Deal.create!(name: "Burger meal", price_minor: 55_000)
      deal.deal_items.create!(product: m[:burger], quantity: 1)
      deal.deal_items.create!(product: cola, quantity: 1, choice_group: "Drink")
      deal.deal_items.create!(product: m[:chai], quantity: 1, choice_group: "Drink")
      deal.deal_items.create!(product: juice, quantity: 1, choice_group: "Drink")
      items.merge(deal: deal, cola: cola, juice: juice)
    end
  end

  before do
    { m[:burger] => stock[:bun], m[:chai] => stock[:tea], stock[:cola] => stock[:can] }.each do |product, item|
      api_post "/api/v1/recipes", { product_id: product.id, name: product.name, lines: [ { stock_item_id: item.id, quantity: 1 } ] }, headers: headers
      expect(response).to have_http_status(:created), response.body
    end
  end

  def order!(lines, order_type: "takeaway")
    api_post "/api/v1/orders", { order_type: order_type, lines: lines, place: true }, headers: headers
    json
  end

  def paid!(lines, order_type: "takeaway")
    o = order!(lines, order_type: order_type)
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: o[:total_minor], tendered_minor: o[:total_minor] } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json[:order]
  end

  def levels = within(biz) { %i[bun can tea box cup].to_h { |k| [ k, StockLevel.where(stock_item_id: stock[k].id).sum(:quantity).to_i ] } }
  def deal_line(choices, quantity: 1) = { deal_id: stock[:deal].id, quantity: quantity, deal_choices: choices }

  it "takes the stock and the packaging of the option the customer chose, for every deal sold, and nothing of the others" do
    order = paid!([ deal_line([ { product_id: stock[:cola].id } ], quantity: 3) ])
    expect(levels).to eq(bun: 97, can: 97, tea: 100, box: 97, cup: 97)
    parts = order[:items].first[:deal_components]
    expect(parts.map { |c| [ c[:name], c[:choice_group] ] }).to eq([ [ "Zinger Burger", nil ], [ "Cola", "Drink" ] ])
    # 3 x (bun Rs 20 + can Rs 60)
    expect(order[:items].first[:recipe_cost_minor_snapshot]).to eq(24_000)

    paid!([ deal_line([ { product_id: m[:chai].id } ]) ])
    expect(levels).to eq(bun: 96, can: 97, tea: 99, box: 96, cup: 97)
  end

  it "refuses a deal sent without its choice, with two of one group, or with a product the deal does not offer" do
    order!([ { deal_id: stock[:deal].id, quantity: 1 } ])
    expect(response).to have_http_status(:unprocessable_content)
    expect(json[:error]).to include(code: "deal.choice_missing", message: "Burger meal: choose one Drink")

    order!([ deal_line([ { product_id: stock[:cola].id }, { product_id: m[:chai].id } ]) ])
    expect(response).to have_http_status(:unprocessable_content)
    expect(json[:error]).to include(code: "deal.choice_invalid", message: "Burger meal: choose only one Drink")

    order!([ deal_line([ { product_id: m[:burger].id } ]) ])
    expect(response).to have_http_status(:unprocessable_content)
    expect(json[:error][:code]).to eq("deal.choice_invalid")
    expect(levels).to eq(bun: 100, can: 100, tea: 100, box: 100, cup: 100)
  end

  it "leaves a deal with no options as it was: nothing to choose, nothing asked" do
    order = paid!([ { deal_id: m[:deal].id, quantity: 1 } ]) # Lunch Box: a burger and a chai, both fixed
    expect(order[:status]).to eq("paid")
    expect(levels).to include(bun: 99, tea: 99)
  end

  it "says in Deduction Health when the chosen option has no recipe, instead of reading ok" do
    paid!([ deal_line([ { product_id: stock[:juice].id } ]) ])
    expect(levels).to include(bun: 99, can: 100, tea: 100)
    get "/api/v1/stock/deduction_audits", headers: headers
    expect(json[:data].first).to include(status: "partial")
    expect(json[:data].first[:detail][:missing]).to eq([ "Burger meal: Juice" ])
  end

  it "names the chosen option on the customer's receipt, under the deal" do
    order = paid!([ deal_line([ { product_id: stock[:cola].id } ]) ])
    get "/api/v1/orders/#{order[:id]}/receipt", headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json[:lines].first.slice(:name, :modifiers)).to eq(name: "Burger meal", modifiers: [ { name: "Cola", price_minor: 0 } ])
  end

  it "tells the till and the QR page each option by name" do
    get "/api/v1/deals/#{stock[:deal].id}", headers: headers
    expect(json[:items].map { |i| [ i[:choice_group], i[:name] ] }).to eq([ [ nil, nil ], [ "Drink", "Cola" ], [ "Drink", "Chai" ], [ "Drink", "Juice" ] ])
  end
end
