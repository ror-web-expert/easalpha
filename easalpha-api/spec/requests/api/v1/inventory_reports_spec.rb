require "rails_helper"

# ARFAPOS Inventory Reports (docs/ARFAPOS-ADMIN-SPEC-2026-12-23.md): daily sheet, ledger, consumption, waste,
# valuation, prep batches and the deduction summary, each with its cards computed on the server.
RSpec.describe "Inventory reports", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let(:m) { build_menu!(biz) }
  let(:today) { today_for(biz).to_s }

  # Chicken 20 kg at Rs 500/kg (50 minor per g), buns 100 at Rs 25, oil 10 l at Rs 400/l, boxes 100 at Rs 15, all in Kitchen.
  def seed_stock!
    within(biz) do
      Unit.seed_defaults!
      kitchen = StockSection.default_for(branch)
      store = StockSection.ensure_system!(branch).last
      g, kg, ml, l, pcs = %w[g kg ml l pcs].map { |c| Unit.find_by!(code: c) }
      chicken = StockItem.create!(name: "Chicken", sku: "CHK", category: "Meat", base_unit: g, purchase_unit: kg)
      buns = StockItem.create!(name: "Bun", sku: "BUN", category: "Bakery", base_unit: pcs)
      oil = StockItem.create!(name: "Oil", sku: "OIL", base_unit: ml, purchase_unit: l)
      box = StockItem.create!(name: "Box", sku: "BOX", base_unit: pcs, is_packaging: true)
      marinade = StockItem.create!(name: "Marinated chicken", sku: "MAR", base_unit: g)
      doc = Stock::Posting.create!({ kind: "receive", to_section_id: kitchen.id }, lines: [
        { stock_item_id: chicken.id, unit_id: kg.id, quantity: 20, unit_cost_minor: 50_000 }, { stock_item_id: buns.id, quantity: 100, unit_cost_minor: 2_500 },
        { stock_item_id: oil.id, unit_id: l.id, quantity: 10, unit_cost_minor: 40_000 }, { stock_item_id: box.id, quantity: 100, unit_cost_minor: 1_500 }
      ], actor: owner, branch: branch)
      Stock::Posting.post!(doc, actor: owner)
      { kitchen: kitchen, store: store, g: g, kg: kg, ml: ml, l: l, pcs: pcs, chicken: chicken, buns: buns, oil: oil, box: box, marinade: marinade }
    end
  end

  def pay!(order)
    api_post "/api/v1/orders/#{order[:id]}/payments", { payments: [ { method_code: "cash", amount_minor: order[:total_minor], tendered_minor: order[:total_minor] } ] }, headers: headers
    expect(response).to have_http_status(:ok).or have_http_status(:created)
  end

  it "answers the daily sheet, ledger, consumption, waste, valuation and deduction summary with server-side cards" do
    s = seed_stock!
    api_post "/api/v1/recipes", { product_id: m[:burger].id, name: "Zinger Burger", lines: [ { stock_item_id: s[:chicken].id, unit_id: s[:g].id, quantity: 150 }, { stock_item_id: s[:buns].id, quantity: 1 } ] }, headers: headers
    api_post "/api/v1/packaging_rules", { order_type: "takeaway", stock_item_id: s[:box].id, quantity: 1 }, headers: headers
    api_post "/api/v1/orders", { order_type: "takeaway", lines: [ { product_id: m[:burger].id, quantity: 2 } ], place: true }, headers: headers
    expect(response).to have_http_status(:created)
    pay!(json)
    api_post "/api/v1/stock_documents", { kind: "transfer", from_section_id: s[:kitchen].id, to_section_id: s[:store].id, post: true, lines: [ { stock_item_id: s[:buns].id, quantity: 10 } ] }, headers: headers
    expect(response).to have_http_status(:created)
    transfer = json
    api_post "/api/v1/stock_documents", { kind: "waste", from_section_id: s[:kitchen].id, reason: "Spoiled", post: true, lines: [ { stock_item_id: s[:buns].id, quantity: 4 } ] }, headers: headers
    expect(response).to have_http_status(:created)

    # Daily sheet: buns opened at 0, received 100, sold 2, transferred out 10, wasted 4, closing 84 and on hand 84; sale cost 2 x Rs 25.
    get "/api/v1/inventory_reports/daily_sheet", params: { section_id: s[:kitchen].id, business_day: today }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    bun = json[:rows].find { |r| r[:item][:sku] == "BUN" }
    expect(bun.values_at(:opening, :received, :transfer_in, :transfer_out, :waste, :sale, :closing, :now).map(&:to_f)).to eq([ 0, 100, 0, -10, -4, -2, 84, 84 ])
    expect(bun[:sale_cost_minor]).to eq(5_000)
    expect(json[:cards][:items]).to eq(4)
    expect(json[:cards][:moved]).to eq(4)
    expect(json[:cards][:sale_cost_minor]).to eq(15_000 + 5_000 + 1_500)
    expect(json[:cards][:waste_value_minor]).to eq(10_000)
    expect(json[:cards][:below_zero]).to eq(0)

    # Ledger: the chips filter by kind group, the document number finds its two transfer rows, and transfers once hides the in side.
    get "/api/v1/inventory_reports/ledger_totals", params: { from: today, to: today }, headers: headers
    expect(json[:movements]).to eq(4 + 3 + 2 + 1) # receive lines, sale deductions, transfer out and in, waste
    expect(json[:sales_value_minor]).to eq(21_500)
    get "/api/v1/inventory_reports/ledger", params: { from: today, to: today, document_no: transfer[:number] }, headers: headers
    expect(json[:data].size).to eq(7) # numbers run per kind: GRN-1, TRF-1 and WST-1 all match a bare 1
    get "/api/v1/inventory_reports/ledger", params: { from: today, to: today, document_no: transfer[:label] }, headers: headers
    expect(json[:data].map { |e| e[:kind] }).to contain_exactly("transfer_out", "transfer_in")
    expect(json[:data].map { |e| e[:document_label] }.uniq).to eq([ transfer[:label] ])
    expect(json[:data].first[:who_name]).to eq(owner.user.name)
    get "/api/v1/inventory_reports/ledger", params: { from: today, to: today, group: "transfers", transfers_once: "true" }, headers: headers
    expect(json[:data].map { |e| e[:kind] }).to eq([ "transfer_out" ])
    get "/api/v1/inventory_reports/ledger", params: { from: today, to: today, group: "sales" }, headers: headers
    expect(json[:data].size).to eq(3)
    expect(json[:data].map { |e| e[:dish] }.compact.uniq).to eq([ "Zinger Burger" ])
    expect(json[:data].map { |e| e[:document_label] }.uniq.size).to eq(1)

    # Consumption: one order, Rs 215 of cost, by ingredient, dish, section and day.
    get "/api/v1/inventory_reports/consumption", params: { from: today, to: today }, headers: headers
    expect(json[:cards]).to eq({ cost_minor: 21_500, orders: 1, per_order_minor: 21_500 })
    expect(json[:by_ingredient].map { |r| r[:item][:sku] }).to eq(%w[CHK BUN BOX])
    expect(json[:by_ingredient].first.values_at(:used, :orders, :cost_minor)).to eq([ "300.0", 1, 15_000 ])
    expect(json[:by_ingredient].sum { |r| r[:share] }).to be_within(0.2).of(100)
    expect(json[:by_dish].map { |r| r.values_at(:dish, :orders, :cost_minor) }).to eq([ [ "Zinger Burger", 1, 20_000 ], [ "Packaging", 1, 1_500 ] ])
    expect(json[:by_section].first.values_at(:section_name, :cost_minor)).to eq([ "Kitchen", 21_500 ])
    expect(json[:by_day].map { |r| r.values_at(:day, :orders, :cost_minor) }).to eq([ [ today, 1, 21_500 ] ])
    get "/api/v1/inventory_reports/consumption", params: { from: today, to: today, section_id: s[:store].id }, headers: headers
    expect(json[:cards][:cost_minor]).to eq(0)

    # Waste: Rs 100 wasted; nothing adjusted; the Waste-only kind shows the same, adjustments-only nothing.
    get "/api/v1/inventory_reports/waste", params: { from: today, to: today }, headers: headers
    expect(json[:cards]).to eq({ waste_value_minor: 10_000, adjusted_down_minor: 0, adjusted_up_minor: 0, entries: 1 })
    expect(json[:by_reason].first.values_at(:key, :entries)).to eq([ "Spoiled", 1 ])
    expect(json[:by_item].first[:key]).to eq("Bun")
    expect(json[:entries].first[:document_label]).to start_with("WST-")
    get "/api/v1/inventory_reports/waste", params: { from: today, to: today, kind: "adjustments" }, headers: headers
    expect(json[:cards][:entries]).to eq(0)

    # Valuation as of today: chicken 19.7 kg, buns 84 + 10, oil 10 l, boxes 99 at the average cost; nothing short, nothing without a cost.
    get "/api/v1/inventory_reports/valuation", params: { as_of: today }, headers: headers
    expect(json[:cards][:stock_value_minor]).to eq(19_700 * 50 + 94 * 2_500 + 10_000 * 40 + 99 * 1_500)
    expect(json[:cards][:items_in_stock]).to eq(4)
    expect(json[:cards][:short_value_minor]).to eq(0)
    expect(json[:cards][:no_cost_items]).to eq(0)
    store_row = json[:by_section].find { |r| r[:section][:id] == s[:store].id }
    expect(store_row.values_at(:items, :value_minor)).to eq([ 1, 25_000 ])
    expect(json[:by_section].sum { |r| r[:share] }).to be_within(0.2).of(100)
    expect(json[:by_category].map { |r| r[:category] }).to include("Meat", "Bakery", "Uncategorised")
    get "/api/v1/inventory_reports/valuation", params: { as_of: (Date.parse(today) - 1).to_s }, headers: headers
    expect(json[:cards][:stock_value_minor]).to eq(0)

    # Deduction summary: the one paid order deducted, so nothing needs a look.
    get "/api/v1/inventory_reports/deduction_summary", params: { from: today, to: today }, headers: headers
    expect(json.values_at(:orders, :completed, :needing_look)).to eq([ 1, 1, 0 ])
  end

  it "reports prep batches against the recipe's yield per batch" do
    s = seed_stock!
    api_post "/api/v1/recipes", { output_stock_item_id: s[:marinade].id, name: "Marinated chicken", yield_qty: 2, yield_unit_id: s[:kg].id,
                                  lines: [ { stock_item_id: s[:chicken].id, unit_id: s[:kg].id, quantity: 2 } ] }, headers: headers
    expect(response).to have_http_status(:created)
    sub = json
    api_post "/api/v1/production_batches", { recipe_id: sub[:id], quantity: 2 }, headers: headers
    expect(response).to have_http_status(:created)
    api_post "/api/v1/production_batches", { recipe_id: sub[:id], quantity: 3 }, headers: headers
    expect(response).to have_http_status(:created)

    get "/api/v1/inventory_reports/prep_batches", params: { from: today, to: today }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json[:cards]).to eq({ batches: 2, recipes: 1, cost_minor: 250_000, over: 1, under: 0 })
    r = json[:by_recipe].first
    expect(r.values_at(:recipe, :batches, :made_qty, :expected_qty, :variance, :variance_percent, :unit)).to eq([ "Marinated chicken", 2, "5.0", "4.0", "1.0", 25.0, "kg" ])
    expect(json[:batches].map { |b| b.values_at(:made_qty, :expected_qty, :variance) }).to eq([ [ "3.0", "2.0", "1.0" ], [ "2.0", "2.0", "0.0" ] ])
    expect(json[:batches].first[:document]).to start_with("PRD-")
    expect(json[:batches].first[:by]).to eq(owner.user.name)
    get "/api/v1/inventory_reports/prep_batches", params: { from: today, to: today, recipe_id: SecureRandom.uuid }, headers: headers
    expect(json[:cards][:batches]).to eq(0)
  end

  it "runs the stock forecast with the spec's lookback, days ahead and budget" do
    s = seed_stock!
    api_post "/api/v1/recipes", { product_id: m[:burger].id, name: "Zinger Burger", lines: [ { stock_item_id: s[:buns].id, quantity: 1 } ] }, headers: headers
    api_post "/api/v1/orders", { order_type: "dine_in", lines: [ { product_id: m[:burger].id, quantity: 10 } ], place: true }, headers: headers
    pay!(json)
    api_post "/api/v1/inventory_reports/ai_stock_forecast", { lookback_days: 7, forecast_days: 14, budget_minor: 1 }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json[:payload].values_at(:lookback_days, :forecast_days, :budget_minor)).to eq([ 7, 14, 1 ])
    expect(json[:payload][:summary][:items]).to eq(1)
    expect(json[:to_date]).to eq((Date.parse(today) + 14).to_s)
    get "/api/v1/reports/ai_stock_forecast", headers: headers
    expect(json[:id]).to be_present
    expect(json[:payload][:forecast_days]).to eq(14)
  end

  it "refuses a rider, who has no stock or reports permission" do
    get "/api/v1/inventory_reports/prep_batches", headers: auth_headers(add_member!(biz, "rider"))
    expect(response).to have_http_status(:forbidden)
  end
end
