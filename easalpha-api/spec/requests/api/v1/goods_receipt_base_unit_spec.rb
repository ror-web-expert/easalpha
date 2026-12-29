require "rails_helper"

# 29 Dec 2026 review (inventory-screens-9): a goods receipt line and a stock document line say which unit their base
# quantity is in (the item's own base unit), so the screens no longer guess it from the unit the line was written in.
RSpec.describe "Base unit of a goods receipt line", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }

  it "names the item's base unit beside the base quantity, for a dozen line and for an item counted in kg" do
    s = within(biz) do
      Unit.seed_defaults!
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      StockSection.default_for(branch)
      dz, kg, pcs = %w[dz kg pcs].map { |c| Unit.find_by!(code: c) }
      { dz: dz, kg: kg, buns: StockItem.create!(name: "Burger bun", sku: "BUN", base_unit: pcs), rice: StockItem.create!(name: "Rice", sku: "RICE", base_unit: kg) }
    end
    api_post "/api/v1/suppliers", { name: "Egg man" }, headers: headers
    api_post "/api/v1/goods_receipts", { supplier_id: json[:id], lines: [ { stock_item_id: s[:buns].id, unit_id: s[:dz].id, quantity: 2, unit_cost_minor: 24_000 }, { stock_item_id: s[:rice].id, unit_id: s[:kg].id, quantity: 5, unit_cost_minor: 30_000 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    grn = json
    lines = grn[:lines].index_by { |l| l[:item_name] }
    expect(lines["Burger bun"]).to include(quantity: "2.0", unit_code: "dz", base_quantity: "24.0", base_unit_code: "pcs")
    expect(lines["Rice"]).to include(quantity: "5.0", unit_code: "kg", base_quantity: "5.0", base_unit_code: "kg")

    get "/api/v1/goods_receipts/#{grn[:id]}", headers: headers
    expect(json[:lines].map { |l| l[:base_unit_code] }).to contain_exactly("pcs", "kg")
    get "/api/v1/stock_documents/#{grn[:stock_document_id]}", headers: headers
    doc = json[:lines].index_by { |l| l[:item_name] }
    expect(doc["Burger bun"]).to include(base_quantity: "24.0", base_unit_code: "pcs")
    expect(doc["Rice"]).to include(base_quantity: "5.0", base_unit_code: "kg")
  end
end
