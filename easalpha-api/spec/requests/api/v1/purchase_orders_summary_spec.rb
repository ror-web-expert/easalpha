require "rails_helper"

RSpec.describe "Purchase order tiles", type: :request do
  let!(:owner) { signup_business }
  let(:biz) { owner.business }
  let(:headers) { auth_headers(owner) }

  it "leaves cancelled orders out of Paid as it does out of Total value, and reports what was paid on them apart" do
    pcs = within(biz) do
      Unit.seed_defaults!
      PaymentMethod.seed_defaults!(biz) unless PaymentMethod.exists?
      Unit.find_by!(code: "pcs")
    end
    bun = within(biz) { StockItem.create!(name: "Bun", sku: "BUN", base_unit: pcs) }
    api_post "/api/v1/suppliers", { name: "Metro" }, headers: headers
    sup = json
    ids = [ 100, 50 ].map do |qty|
      api_post "/api/v1/purchase_orders", { supplier_id: sup[:id], lines: [ { stock_item_id: bun.id, quantity: qty, unit_cost_minor: 2_000 } ], send: true }, headers: headers
      json[:id]
    end
    ids.each do |id|
      api_post "/api/v1/purchase_orders/#{id}/pay", { amount_minor: 30_000, method_code: "cash" }, headers: headers
      expect(response).to have_http_status(:created)
    end
    within(biz) { PurchaseOrder.find(ids.last).update_columns(status: "cancelled") }

    get "/api/v1/purchase_orders/summary", headers: headers
    expect(json).to include(total: 2, cancelled: 1, total_value_minor: 200_000, paid_minor: 30_000, cancelled_paid_minor: 30_000)
  end
end
