require "rails_helper"

# 29 Dec 2026 review (purchasing-server-6): the Operations report's "Supplier Outstanding Balances" table summed
# every goods receipt of the period, cancelled ones too, so a receipt posted at a wrong price and cancelled still
# stood under PURCHASES beside a balance that no longer held it. The supplier ledger, the purchases report and the
# purchasing summary all count posted receipts only.
RSpec.describe "Operations report: supplier purchases leave cancelled receipts out", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }
  let(:branch) { within(biz) { Branch.first } }
  let(:today) { today_for(biz) }

  it "shows only the posted receipt, as the purchases report does" do
    pcs = within(biz) do
      Unit.seed_defaults!
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      StockSection.default_for(branch)
      Unit.find_by!(code: "pcs")
    end
    api_post "/api/v1/stock_items", { name: "Bun", sku: "BUN", base_unit_id: pcs.id }, headers: headers
    expect(response).to have_http_status(:created), response.body
    bun = json[:id]
    api_post "/api/v1/suppliers", { name: "Metro" }, headers: headers
    expect(response).to have_http_status(:created), response.body
    metro = json[:id]

    api_post "/api/v1/goods_receipts", { supplier_id: metro, lines: [ { stock_item_id: bun, quantity: 100, unit_cost_minor: 2_000 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/goods_receipts", { supplier_id: metro, lines: [ { stock_item_id: bun, quantity: 100, unit_cost_minor: 200_000 } ] }, headers: headers
    expect(response).to have_http_status(:created), response.body
    api_post "/api/v1/goods_receipts/#{json[:id]}/cancel", { reason: "Wrong price" }, headers: headers
    expect(response).to have_http_status(:ok), response.body
    expect(json[:status]).to eq("cancelled")

    get "/api/v1/reports/arfapos/operations?from=#{today - 1}&to=#{today}", headers: headers
    expect(response).to have_http_status(:ok), response.body
    row = json[:suppliers].find { |s| s[:supplier] == "Metro" }
    expect(row).to include(purchases_minor: 200_000, payments_minor: 0, balance_minor: 200_000)

    get "/api/v1/purchasing/report?from=#{today - 1}&to=#{today}", headers: headers
    expect(json[:total_minor]).to eq(200_000)
  end
end
