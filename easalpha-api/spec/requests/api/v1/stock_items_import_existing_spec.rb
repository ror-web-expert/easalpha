require "rails_helper"

# 29 Dec 2026 review of the items import (Stock::Import). Four defects: it changed the base unit of an item that
# already had stock (the edit screen refuses that), also by defaulting a file with no unit column to pcs; it reset the
# minimum and reorder levels to 0 when the file had no such column; it booked opening stock as an adjustment, which the
# journal reads as a negative waste expense, so the profit and loss showed the opening stock as profit; and the same
# file imported again added the opening quantity a second time.
RSpec.describe "Stock items import: items that already exist, and opening stock", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let(:today) { today_for(biz) }

  def seed!
    within(biz) do
      Unit.seed_defaults!
      kitchen = StockSection.default_for(branch)
      g = Unit.find_by!(code: "g")
      chicken = StockItem.create!(name: "Chicken", sku: "CHK", category: "Meat", base_unit: g, minimum_qty: 1_000, reorder_qty: 3_000)
      Stock::Posting.post!(Stock::Posting.create!({ kind: "opening_balance", to_section_id: kitchen.id }, lines: [ { stock_item_id: chicken.id, quantity: 5_000, unit_cost_minor: 60 } ], actor: owner, branch: branch), actor: owner)
      { kitchen: kitchen, chicken: chicken, g: g }
    end
  end

  def preview(csv) = (api_post("/api/v1/stock_items/import/preview", { csv: csv }, headers: headers) && json)
  def import(csv) = (api_post("/api/v1/stock_items/import", { csv: csv }, headers: headers) && json)
  def gl(code) = within(biz) { Finance::Statements.balances(as_of: today)[GlAccount.find_by!(code: code).id].to_i }
  def chicken_now(s) = within(biz) { s[:chicken].reload.then { |i| [ i.base_unit.code, i.minimum_qty.to_i, i.reorder_qty.to_i, i.total_quantity.to_i, i.avg_cost_minor_per_base.to_i ] } }

  it "refuses the row that names another unit for an item with stock, in the preview and in the import" do
    s = seed!
    csv = "name,unit,minimum\nChicken,kg,5\nSalt,kg,2\n"
    p = preview(csv)
    expect(p[:valid_count]).to eq(1)
    expect(p[:error_rows].map { |r| [ r[:line], r[:name] ] }).to eq([ [ 2, "Chicken" ] ])
    expect(p[:error_rows].first[:error]).to include("counted in g", "kg")
    r = import(csv)
    expect(response).to have_http_status(:ok), response.body
    expect(r).to include(created: 1, updated: 0, skipped: 1)
    expect(chicken_now(s)).to eq([ "g", 1_000, 3_000, 5_000, 60 ])
  end

  it "leaves the unit, the minimum and the reorder level alone when the file has no such column or an empty cell" do
    s = seed!
    p = preview("name,category\nChicken,Poultry\n")
    expect(p[:valid_count]).to eq(1)
    expect(p[:rows].first).to include(unit: "g", error: nil)
    expect(import("name,category\nChicken,Poultry\n")).to include(updated: 1, skipped: 0)
    expect(chicken_now(s)).to eq([ "g", 1_000, 3_000, 5_000, 60 ])
    within(biz) { expect(s[:chicken].reload.category).to eq("Poultry") }

    expect(import("name,unit,minimum,reorder\nChicken,g,,4000\n")).to include(updated: 1)
    expect(chicken_now(s)).to eq([ "g", 1_000, 4_000, 5_000, 60 ])
    expect(import("name,unit,minimum,reorder\nChicken,g,0,\n")).to include(updated: 1)
    expect(chicken_now(s)).to eq([ "g", 0, 4_000, 5_000, 60 ])
  end

  it "still changes the unit of an item nothing has used yet, and makes a new item in pcs when the file names no unit" do
    within(biz) { Unit.seed_defaults!; StockItem.create!(name: "Napkin", sku: "NAP", base_unit: Unit.find_by!(code: "g")) }
    expect(import("name,sku,unit\nNapkin,NAP,pcs\nStraw,STR,\n")).to include(created: 1, updated: 1, skipped: 0)
    within(biz) { expect(StockItem.where(sku: %w[NAP STR]).order(:sku).map { |i| [ i.sku, i.base_unit.code, i.minimum_qty.to_i ] }).to eq([ [ "NAP", "pcs", 0 ], [ "STR", "pcs", 0 ] ]) }
  end

  it "books opening stock to the owner's capital as an Opening Balance document, not as profit" do
    within(biz) { Unit.seed_defaults! }
    r = import("name,unit,opening_qty,cost\nRice,g,100000,0.6\n")
    expect(response).to have_http_status(:ok), response.body
    expect(r[:opening_documents]).to eq([ "OPB-000001" ])
    within(biz) do
      doc = StockDocument.find_by!(kind: "opening_balance")
      expect([ doc.status, doc.to_section_id, doc.reason ]).to eq([ "posted", StockSection.default_for(branch).id, "Opening stock import" ])
      expect(StockItem.find_by!(name: "Rice").then { |i| [ i.total_quantity.to_i, i.avg_cost_minor_per_base.to_i ] }).to eq([ 100_000, 60 ])
    end
    # Each on its normal side: Inventory debited, Owner's Capital credited, nothing through Waste and Spoilage.
    expect([ gl("1200"), gl("3010"), gl("5200") ]).to eq([ 6_000_000, 6_000_000, 0 ])
    get "/api/v1/stock/waste?from=#{today}&to=#{today}&group_by=item", headers: headers
    expect(json.to_s).not_to include("Rice")
  end

  it "refuses a negative opening quantity" do
    within(biz) { Unit.seed_defaults! }
    p = preview("name,unit,opening_qty\nRice,g,-5\n")
    expect(p[:valid_count]).to eq(0)
    expect(p[:error_rows].first[:error]).to include("negative")
    expect(import("name,unit,opening_qty\nRice,g,-5\n")).to include(created: 0, skipped: 1, opening_documents: [])
  end

  it "posts an opening quantity once: the same file again, or an item already moving in that section, keeps its stock and says so" do
    s = seed!
    csv = "name,sku,unit,opening_qty,cost\nBurger bun,BUN,pcs,100,20\nChicken,CHK,g,2000,0.7\n"
    p = preview(csv)
    expect(p[:valid_count]).to eq(2)
    # The note names an Opening Balance: a count or an adjustment would book the stock against Waste and Spoilage.
    expect(p[:rows].map { |r| r[:note] }).to match([ nil, a_string_including("already has stock movements in Kitchen").and(a_string_including("Opening Balance in Stock Actions")) ])
    expect(p[:rows].last[:note]).not_to match(/Stock Count|Adjustment/)
    first = import(csv)
    expect(first).to include(created: 1, updated: 1, opening_documents: [ "OPB-000002" ], opening_skipped: 1)
    expect(chicken_now(s)).to eq([ "g", 1_000, 3_000, 5_000, 60 ])
    bun = within(biz) { StockItem.find_by!(sku: "BUN") }
    within(biz) { expect(bun.total_quantity).to eq(100) }

    again = import(csv)
    expect(again).to include(created: 0, updated: 2, opening_documents: [], opening_skipped: 2)
    within(biz) do
      expect(bun.total_quantity).to eq(100)
      expect(StockDocument.where(kind: %w[opening_balance adjustment]).count).to eq(2)
    end

    # A section that starts being tracked later takes its own opening quantity.
    third = import("name,sku,unit,opening_qty,cost,section\nBurger bun,BUN,pcs,40,20,Bakery\n")
    expect(third).to include(updated: 1, opening_documents: [ "OPB-000003" ], opening_skipped: 0)
    within(biz) { expect(bun.total_quantity).to eq(140) }
  end

  # The checker of this fix: "already moved" counted the rows of a voided document and their reversals, so once the
  # import's own Opening Balance was voided (here to correct a cost) no later import could post the quantity, and the
  # advice was a count or an adjustment, which book to Waste and Spoilage.
  it "posts the opening quantity again after the import's own Opening Balance was voided" do
    within(biz) { Unit.seed_defaults! }
    expect(import("name,unit,opening_qty,cost\nRice,g,100000,0.6\n")).to include(created: 1, opening_documents: [ "OPB-000001" ])
    doc = within(biz) { StockDocument.find_by!(kind: "opening_balance") }
    api_post "/api/v1/stock_documents/#{doc.id}/cancel", { reason: "wrong cost, will import again" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect([ gl("1200"), gl("3010") ]).to eq([ 0, 0 ])

    fixed = "name,unit,opening_qty,cost\nRice,g,100000,0.06\n"
    expect(preview(fixed)[:rows].first).to include(error: nil, note: nil)
    expect(import(fixed)).to include(created: 0, updated: 1, opening_documents: [ "OPB-000002" ], opening_skipped: 0)
    within(biz) { expect(StockItem.find_by!(name: "Rice").then { |i| [ i.total_quantity.to_i, i.avg_cost_minor_per_base.to_i ] }).to eq([ 100_000, 6 ]) }
    expect([ gl("1200"), gl("3010"), gl("5200") ]).to eq([ 600_000, 600_000, 0 ])
    # Now the stock stands: the same file once more leaves it alone.
    expect(import(fixed)).to include(opening_documents: [], opening_skipped: 1)
    within(biz) { expect(StockItem.find_by!(name: "Rice").total_quantity.to_i).to eq(100_000) }
  end

  it "leaves out the opening quantity of an item that was only sold so far, and points to an Opening Balance" do
    s = seed!
    bun = within(biz) do
      b = StockItem.create!(name: "Bun", sku: "BUN", base_unit: Unit.find_by!(code: "pcs"))
      Stock::Ledger.apply!(section: s[:kitchen], item: b, kind: "sale", quantity: -3, business_day: today)
      b
    end
    csv = "name,sku,unit,opening_qty,cost\nBun,BUN,pcs,100,20\n"
    expect(preview(csv)[:rows].first[:note]).to include("already has stock movements in Kitchen", "Opening Balance in Stock Actions")
    expect(import(csv)).to include(updated: 1, opening_documents: [], opening_skipped: 1)
    within(biz) { expect(bun.total_quantity.to_i).to eq(-3) }
  end
end
