require "rails_helper"

# Review of 5 Dec 2026: stock is held in each item's base unit, which need not be the smallest of its kind (Demo
# Chicken is counted in kg). Receipts, returns, average cost, value and the supplier balance must convert alike.
RSpec.describe "Unit conversion", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:units) { within(biz) { Unit.seed_defaults!; Unit.all.index_by(&:code) } }
  let(:chicken) { within(biz) { StockItem.create!(name: "Chicken", sku: "CHK", base_unit: units["kg"]) } }
  let(:supplier) { api_post("/api/v1/suppliers", { name: "Meat shop" }, headers: headers); json[:id] }

  def receive(lines)
    api_post "/api/v1/goods_receipts", { supplier_id: supplier, lines: lines }, headers: headers
    expect(response).to have_http_status(:created), response.body
    json
  end

  it "receives a kg item in kg and in g at the same price per kg, and values it once" do
    receive([ { stock_item_id: chicken.id, unit_id: units["kg"].id, quantity: 2, unit_cost_minor: 70_000 } ])  # 2 kg at Rs 700/kg
    receive([ { stock_item_id: chicken.id, unit_id: units["g"].id, quantity: 500, unit_cost_minor: 70 } ])     # 500 g at 70 paisa/g
    c = chicken.reload
    expect(c.total_quantity).to eq(2.5)                       # kg
    expect(c.avg_cost_minor_per_base).to eq(70_000)           # Rs 700 per kg
    expect(c.total_value_minor).to eq(175_000)                # Rs 1,750
    get "/api/v1/suppliers/#{supplier}", headers: headers
    expect(json[:balance_minor].abs).to eq(175_000)           # Rs 1,400 + Rs 350 owed
  end

  it "prices a return in g from a receipt in kg per g, not per kg" do
    receive([ { stock_item_id: chicken.id, unit_id: units["kg"].id, quantity: 2, unit_cost_minor: 70_000 } ])
    grn = within(biz) { GoodsReceipt.last }
    api_post "/api/v1/purchase_returns", { supplier_id: supplier, goods_receipt_id: grn.id, reason: "Spoilt", lines: [ { stock_item_id: chicken.id, unit_id: units["g"].id, quantity: 500 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    line = within(biz) { PurchaseReturnLine.last }
    expect(line.unit_cost_minor).to eq(70)                    # 70 paisa per g, Rs 350 for 500 g
    expect(chicken.reload.total_quantity).to eq(1.5)
  end

  it "converts the cost of a custom pair the same way as the quantity (1 Pet12 = 12 pcs)" do
    pet = within(biz) { Unit.create!(code: "pet12", name: "Pet12", kind: "count", factor_to_base: 1).tap { |u| UnitConversion.set!(from: u, to: units["pcs"], factor: 12) } }
    bottles = within(biz) { StockItem.create!(name: "Cola", sku: "COLA", base_unit: units["pcs"]) }
    receive([ { stock_item_id: bottles.id, unit_id: pet.id, quantity: 1, unit_cost_minor: 120_000 } ])
    expect(bottles.reload.total_quantity).to eq(12)
    expect(bottles.avg_cost_minor_per_base).to eq(10_000)     # Rs 100 a bottle, not Rs 1,200
  end

  it "refuses to change the base unit once stock has moved, and allows it before" do
    api_patch "/api/v1/stock_items/#{chicken.id}", { base_unit_id: units["g"].id }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    api_patch "/api/v1/stock_items/#{chicken.id}", { base_unit_id: units["kg"].id }, headers: headers
    receive([ { stock_item_id: chicken.id, unit_id: units["kg"].id, quantity: 1, unit_cost_minor: 70_000 } ])
    api_patch "/api/v1/stock_items/#{chicken.id}", { base_unit_id: units["g"].id }, headers: headers
    expect(response).to have_http_status(:conflict)
    expect(json.dig(:error, :code)).to eq("stock_item.base_unit_locked")
    expect(chicken.reload.base_unit.code).to eq("kg")
  end

  it "keeps the standard units' sizes fixed and moves a custom unit's stored pair with its size" do
    api_patch "/api/v1/units/#{units['kg'].id}", { factor_to_base: 100 }, headers: headers
    expect(response).to have_http_status(:conflict)
    bag = within(biz) { Unit.create!(code: "bag", name: "Bag", kind: "weight", factor_to_base: 25_000) }
    within(biz) { UnitConversion.seed_defaults! }
    api_patch "/api/v1/units/#{bag.id}", { factor_to_base: 50_000 }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(within(biz) { bag.reload.convert(1, to: units["g"]) }).to eq(50_000)
  end
end
