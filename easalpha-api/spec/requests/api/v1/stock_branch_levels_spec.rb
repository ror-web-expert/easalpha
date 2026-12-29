require "rails_helper"

# 29 Dec 2026 review (inventory-screens-3, stock-server-8): a stock item is shared by every branch, its stock is not.
# Stock in Hand, the Items list, the item page and Demand read every branch's levels of an item, so at one branch the
# page added the other branch's stock to its own: the total contradicted the section cards beside it, the "By section"
# column held a section the page could not name, and an item low at this branch was not flagged. They read the stock
# of the branch being viewed, as the section cards, the Valuation report and the dashboard already do.
RSpec.describe "Stock of the branch being viewed", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.order(:created_at).first } }
  let(:other) do
    api_post "/api/v1/branches", { name: "Second" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    within(biz) { Branch.find(json[:id]) }
  end
  let(:far) { headers.merge("X-Branch-Id" => other.id) }

  def sections(h)
    get "/api/v1/stock_sections", headers: h
    expect(response).to have_http_status(:ok), response.body
    json[:data]
  end

  def receive!(section_id, item, quantity, h, date: nil)
    api_post "/api/v1/stock_documents", { kind: "receive", to_section_id: section_id, post: true, posting_date: date, lines: [ { stock_item_id: item[:id], quantity: quantity, unit_cost_minor: 2_000 } ] }.compact, headers: h
    expect(response).to have_http_status(:created), response.body
  end

  # Burger bun: minimum 20, Rs 20 each. This branch holds 10 in its Kitchen, the other branch 90 in its own.
  let!(:set) do
    pcs = within(biz) { Unit.seed_defaults!; Unit.find_by!(code: "pcs") }
    api_post "/api/v1/stock_items", { name: "Burger bun", base_unit_id: pcs.id, minimum_qty: 20 }, headers: headers
    expect(response).to have_http_status(:created), response.body
    bun = json
    kitchen = sections(headers).find { |s| s[:name] == "Kitchen" }
    far_kitchen = sections(far).find { |s| s[:name] == "Kitchen" }
    receive!(kitchen[:id], bun, 10, headers)
    receive!(far_kitchen[:id], bun, 90, far)
    { bun: bun, kitchen: kitchen, far_kitchen: far_kitchen }
  end

  it "Stock in Hand totals, flags and lists only this branch's sections, and agrees with its section cards and the dashboard" do
    get "/api/v1/stock/levels", headers: headers
    expect(response).to have_http_status(:ok), response.body
    row = json[:rows].find { |r| r[:item][:id] == set[:bun][:id] }
    expect(row).to include(quantity: "10.0", value_minor: 20_000, below_minimum: true)
    expect(row[:sections]).to eq([ { section_id: set[:kitchen][:id], quantity: "10.0", value_minor: 20_000 } ])
    expect(json).to include(total_value_minor: 20_000, below_minimum_count: 1)
    total = json[:total_value_minor]

    get "/api/v1/stock/valuation", headers: headers
    expect(json[:data].sum { |r| r[:value_minor] }).to eq(total)
    get "/api/v1/reports/dashboard", headers: headers
    expect(json[:stock]).to include(below_minimum_items: 1, value_minor: total)

    get "/api/v1/stock/levels?low=true", headers: headers
    expect(json[:rows].map { |r| r[:item][:name] }).to eq([ "Burger bun" ])

    # The other branch sees its own 90, and nothing low.
    get "/api/v1/stock/levels", headers: far
    row = json[:rows].find { |r| r[:item][:id] == set[:bun][:id] }
    expect(row).to include(quantity: "90.0", value_minor: 180_000, below_minimum: false)
    expect(row[:sections].map { |s| s[:section_id] }).to eq([ set[:far_kitchen][:id] ])
    expect(json).to include(total_value_minor: 180_000, below_minimum_count: 0)
  end

  it "Stock in Hand as of an earlier day rebuilds only this branch's ledger rows" do
    day = today_for(biz)
    get "/api/v1/stock/levels?as_of=#{day}", headers: headers
    expect(response).to have_http_status(:ok), response.body
    row = json[:rows].find { |r| r[:item][:id] == set[:bun][:id] }
    expect(row).to include(quantity: "10.0", below_minimum: true)
    expect(row[:sections].map { |s| s[:section_id] }).to eq([ set[:kitchen][:id] ])
    expect(json[:total_value_minor]).to eq(20_000)
  end

  it "the Items list and the item page carry this branch's quantity, value and levels" do
    get "/api/v1/stock_items", headers: headers
    expect(response).to have_http_status(:ok), response.body
    item = json[:data].find { |i| i[:id] == set[:bun][:id] }
    expect(item).to include(quantity: "10.0", value_minor: 20_000)
    expect(item[:levels].map { |l| l[:section_id] }).to eq([ set[:kitchen][:id] ])

    get "/api/v1/stock_items?low=true", headers: headers
    expect(json[:data].map { |i| i[:name] }).to eq([ "Burger bun" ])
    get "/api/v1/stock_items?low=true", headers: far
    expect(json[:data]).to eq([])

    get "/api/v1/stock_items/#{set[:bun][:id]}", headers: headers
    expect(json).to include(quantity: "10.0", value_minor: 20_000)
    expect(json[:levels].map { |l| l[:section_id] }).to eq([ set[:kitchen][:id] ])
    get "/api/v1/stock_items/#{set[:bun][:id]}", headers: far
    expect(json).to include(quantity: "90.0", value_minor: 180_000)

    api_patch "/api/v1/stock_items/#{set[:bun][:id]}", { minimum_qty: 25 }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json).to include(quantity: "10.0", minimum_qty: "25.0")
  end

  it "Demand lists the item this branch is short of, with or without a section chosen" do
    get "/api/v1/stock/demand", headers: headers
    expect(response).to have_http_status(:ok), response.body
    row = json[:rows].find { |r| r[:item][:id] == set[:bun][:id] }
    expect(row).to include(bucket: "low", on_hand: "10.0", total_on_hand: "10.0", transfer_qty: "0.0", buy_qty: "30.0")
    expect(json[:counts]).to include(low: 1)

    # With a section chosen, "another section" is another section of this branch: none of them holds a bun.
    get "/api/v1/stock/demand?section_id=#{set[:kitchen][:id]}", headers: headers
    row = json[:rows].find { |r| r[:item][:id] == set[:bun][:id] }
    expect(row).to include(bucket: "low", on_hand: "10.0", total_on_hand: "10.0", transfer_qty: "0.0", buy_qty: "30.0")

    get "/api/v1/stock/demand", headers: far
    expect(json[:rows].map { |r| r[:item][:name] }).not_to include("Burger bun")
  end

  # 29 Dec 2026 check (stock-server-8): a purchase order belongs to one branch and is received into that branch's
  # stock. Demand took every branch's open orders off what to buy, so 100 buns ordered by the other branch left this
  # branch, 10 against a minimum of 20, with Buy 0.
  it "Demand counts only this branch's purchase orders as on order" do
    api_post "/api/v1/suppliers", { name: "Dawn Bread" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    supplier = json[:id]
    order = { supplier_id: supplier, send: true, lines: [ { stock_item_id: set[:bun][:id], quantity: 100, unit_cost_minor: 2_000 } ] }
    api_post "/api/v1/purchase_orders", order, headers: far
    expect(response).to have_http_status(:created), response.body
    expect(json).to include(status: "sent", branch_id: other.id)

    get "/api/v1/stock/demand", headers: headers
    row = json[:rows].find { |r| r[:item][:id] == set[:bun][:id] }
    expect(row).to include(bucket: "low", on_hand: "10.0", on_order: "0.0", buy_qty: "30.0", est_cost_minor: 60_000)
    expect(json[:buy_cost_minor]).to eq(60_000)

    # This branch's own order still comes off what to buy: 12 of the 30 are on their way.
    api_post "/api/v1/purchase_orders", order.merge(lines: [ order[:lines].first.merge(quantity: 12) ]), headers: headers
    expect(response).to have_http_status(:created), response.body
    get "/api/v1/stock/demand", headers: headers
    row = json[:rows].find { |r| r[:item][:id] == set[:bun][:id] }
    expect(row).to include(on_order: "12.0", buy_qty: "18.0")
  end

  # 29 Dec 2026 check (inventory-screens-3): the item page showed On hand 10 for this branch above a ledger that also
  # held the other branch's "Receive, Kitchen, +90", with nothing to tell the two Kitchens apart. The item's ledger
  # reads the branch being viewed, as its On hand and section table do; all_branches=true asks for the rest.
  it "the item page's ledger holds this branch's rows, which add up to its On hand" do
    get "/api/v1/stock_items/#{set[:bun][:id]}/ledger", headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json[:data].map { |e| [ e[:section_id], e[:quantity], e[:after_qty] ] }).to eq([ [ set[:kitchen][:id], "10.0", "10.0" ] ])
    get "/api/v1/stock_items/#{set[:bun][:id]}", headers: headers
    expect(json[:quantity]).to eq("10.0")

    get "/api/v1/stock_items/#{set[:bun][:id]}/ledger", headers: far
    expect(json[:data].map { |e| [ e[:section_id], e[:quantity] ] }).to eq([ [ set[:far_kitchen][:id], "90.0" ] ])

    # A section of this branch still filters; every branch's rows are there when asked for.
    get "/api/v1/stock_items/#{set[:bun][:id]}/ledger?section_id=#{set[:kitchen][:id]}", headers: headers
    expect(json[:data].map { |e| e[:quantity] }).to eq([ "10.0" ])
    get "/api/v1/stock_items/#{set[:bun][:id]}/ledger?all_branches=true", headers: headers
    expect(json[:data].map { |e| e[:quantity] }).to contain_exactly("10.0", "90.0")
    get "/api/v1/stock_items/#{set[:bun][:id]}/ledger?all_branches=true&section_id=#{set[:far_kitchen][:id]}", headers: headers
    expect(json[:data].map { |e| e[:quantity] }).to eq([ "90.0" ])
  end
end
