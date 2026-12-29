require "rails_helper"

# 29 Dec 2026 review (inventory-screens-8): "Low only" on the Items list was applied to each page after it was cut.
# With 62 items, of which the 2 low ones are older than the newest 50, the first page came back empty beside
# "Items count 62" and a Load more button. The filter belongs in the query, so the page and the count are the low items.
RSpec.describe "Items list, Low only", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.order(:created_at).first } }

  it "pages and counts the low items, not the low ones among the newest fifty" do
    within(biz) do
      Unit.seed_defaults!
      pcs = Unit.find_by!(code: "pcs")
      kitchen = StockSection.default_for(branch)
      # Oldest first: the two low items, then an item above its minimum, then sixty without a minimum.
      bun = StockItem.create!(name: "Burger bun", base_unit: pcs, minimum_qty: 20, created_at: 3.hours.ago)
      StockItem.create!(name: "Chicken", base_unit: pcs, minimum_qty: 5, created_at: 3.hours.ago + 1.second) # never received: nothing on hand
      oil = StockItem.create!(name: "Oil", base_unit: pcs, minimum_qty: 2, created_at: 3.hours.ago + 2.seconds)
      { bun => 10, oil => 2 }.each do |item, quantity|
        Stock::Posting.post!(Stock::Posting.create!({ kind: "receive", to_section_id: kitchen.id }, lines: [ { stock_item_id: item.id, quantity: quantity, unit_cost_minor: 1_000 } ], actor: owner, branch: branch), actor: owner)
      end
      60.times { |n| StockItem.create!(name: format("Filler %02d", n), base_unit: pcs, created_at: 2.hours.ago + n.seconds) }
    end

    get "/api/v1/stock_items?low=true", headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json[:data].map { |i| i[:name] }).to contain_exactly("Burger bun", "Chicken")
    expect(json).to include(total: 2, next_cursor: nil)

    # Exactly at the minimum is not low, and without the filter the list is whole.
    get "/api/v1/stock_items", headers: headers
    expect(json).to include(total: 63)
    expect(json[:data].size).to eq(50)
    expect(json[:next_cursor]).to be_present

    # The filter keeps working with the others beside it.
    get "/api/v1/stock_items?low=true&q=bun", headers: headers
    expect(json[:data].map { |i| i[:name] }).to eq([ "Burger bun" ])
    expect(json[:total]).to eq(1)
  end
end
