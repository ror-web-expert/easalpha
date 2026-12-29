require "rails_helper"

# Review of 29 Dec 2026 (recipes-costing-server-6): the order's Cost Analysis worked each ingredient's cost out again
# as quantity times the unit cost cut down to a whole paisa, so an onion at 9.5 paisa a gram was costed at 9 and the
# tab's COGS and profit disagreed with the stock ledger and with the line costs in the same answer. The ledger row
# already holds the value.
RSpec.describe "Order cost analysis", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:branch) { within(biz) { Branch.first } }
  let!(:m) { build_menu!(biz) }
  let(:headers) { auth_headers(owner) }
  let(:day) { today_for(biz) }
  let!(:onion) do
    within(biz) do
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      Unit.seed_defaults!
      kitchen = StockSection.default_for(branch)
      item = StockItem.create!(name: "Onion", base_unit: Unit.find_by!(code: "g"))
      # Bought at Rs 90 a kilo, then at Rs 100: the average is 9.5 paisa a gram.
      [ 9, 10 ].each do |cost|
        Stock::Posting.post!(Stock::Posting.create!({ kind: "receive", to_section_id: kitchen.id }, lines: [ { stock_item_id: item.id, quantity: 10_000, unit_cost_minor: cost } ], actor: owner, branch: branch), actor: owner, posting_date: day - 5)
      end
      item
    end
  end

  it "costs each ingredient at the value the stock ledger holds" do
    api_post "/api/v1/recipes", { product_id: m[:burger].id, name: "Burger", lines: [ { stock_item_id: onion.id, quantity: 150 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: m[:burger].id, quantity: 2 } ], place: true }, headers: headers
    expect(response).to have_http_status(:created), response.body
    o = json
    api_post "/api/v1/orders/#{o[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: o[:total_minor], tendered_minor: o[:total_minor] } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    expect(within(biz) { StockLedgerEntry.where(ref_table: "orders", ref_id: o[:id]).pluck(:quantity, :value_minor).map { |q, v| [ q.to_i, v ] } }).to eq([ [ -300, -2_850 ] ])

    get "/api/v1/orders/#{o[:id]}/cost_analysis", headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json[:ingredients].map { |i| [ i[:item], i[:cost_minor] ] }).to eq([ [ "Onion", 2_850 ] ]) # 300 g at 9.5 paisa, not at 9
    expect(json[:cogs_minor]).to eq(2_850)
    expect(json[:items].sum { |i| i[:cost_minor] }).to eq(2_850)
    expect(json[:profit_minor]).to eq(json[:revenue_minor] - 2_850 - json[:labour_minor])
  end
end
